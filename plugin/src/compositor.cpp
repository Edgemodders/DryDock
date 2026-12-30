// Draws DryDock's windows on the game's finished picture, just before it is shown.
// Present is hooked in the swap chain's function table and passes on to whatever was there, so other mods keep working.
#include "drydock.hpp"
#include "xray.hpp"
#include <d3d11_1.h>
#include <d3dcompiler.h>
#include <dxgi1_2.h>
#include <wrl/client.h>
#include <algorithm>
#include <cstring>
#include <map>
#include <mutex>
#include <set>

using Microsoft::WRL::ComPtr;

namespace drydock {
namespace {
constexpr size_t kPresentSlot = 8;
using PresentFn = HRESULT(STDMETHODCALLTYPE*)(IDXGISwapChain*, UINT, UINT);
PresentFn g_present = nullptr;
std::set<void**> g_patched;

constexpr char kShader[] = R"(
cbuffer Quad : register(b0) { float4 rect; float4 info; }; // rect: left, top, right, bottom in clip space. info: mode, seconds, width, height
Texture2D picture : register(t0); SamplerState smooth : register(s0);
struct V { float4 pos : SV_Position; float2 uv : TEXCOORD0; };
V vs(uint i : SV_VertexID) {
    V o; o.uv = float2(i & 1, i >> 1);
    o.pos = float4(lerp(rect.x, rect.z, o.uv.x), lerp(rect.y, rect.w, o.uv.y), 0, 1);
    return o;
}
float4 ps(V i) : SV_Target {
    if (info.x < 0.5) return picture.Sample(smooth, i.uv); // already premultiplied
    // No host yet: a plain steel plate with a hazard strip and a slow scan line
    float2 p = i.uv * info.zw; float2 e = min(p, info.zw - p);
    float3 c = float3(0.075, 0.090, 0.083) + 0.012 * step(0.5, frac(p.y / 4));
    if (p.y < 14) c = frac((p.x + p.y) / 28) < 0.5 ? float3(0.76, 0.56, 0.19) : float3(0.08, 0.09, 0.08);
    float scan = frac(info.y * 0.25) * info.w;
    c += float3(0.18, 0.36, 0.24) * saturate(1 - abs(p.y - scan) / 3);
    if (min(e.x, e.y) < 2) c = float3(0.36, 0.42, 0.39);
    return float4(c * 0.92, 0.92);
}
)";

struct GpuWindow {
    ComPtr<ID3D11Texture2D> texture;
    ComPtr<ID3D11ShaderResourceView> view;
    UINT width = 0, height = 0; DXGI_FORMAT format{};
};
struct Copying { ComPtr<ID3D11Query> query; ComPtr<ID3D11Texture2D> source; uint32_t frame; };

std::mutex g_mutex;
struct Gpu {
    ComPtr<ID3D11Device> device;
    ComPtr<ID3D11Device1> device1;
    ComPtr<ID3D11DeviceContext> context;
    ComPtr<ID3D11DeviceContext1> context1;
    ComPtr<ID3DDeviceContextState> state; // ours, so the game's own settings are never touched
    ComPtr<ID3D11VertexShader> vs;
    ComPtr<ID3D11PixelShader> ps;
    ComPtr<ID3D11Buffer> constants;
    ComPtr<ID3D11BlendState> blend;
    ComPtr<ID3D11RasterizerState> raster;
    ComPtr<ID3D11DepthStencilState> depth;
    ComPtr<ID3D11SamplerState> sampler;
    std::map<uint32_t, GpuWindow> windows;
    std::vector<Copying> copying;
    UINT width = 0, height = 0;
    bool failed = false;
} g;

bool g_said_first = false, g_shared_ok = true;
LARGE_INTEGER g_freq{}, g_start{}, g_stats_at{};
int g_frames = 0; double g_cost = 0, g_worst = 0;

double Seconds(LARGE_INTEGER a, LARGE_INTEGER b) { return double(b.QuadPart - a.QuadPart) / g_freq.QuadPart; }

bool Fail(const char* what, HRESULT hr) { Log("overlay: %s failed (0x%08lX), overlay off", what, (unsigned long)hr); g.failed = true; return false; }

bool Compile(const char* entry, const char* target, ComPtr<ID3DBlob>& out) {
    ComPtr<ID3DBlob> errors;
    const HRESULT hr = D3DCompile(kShader, sizeof(kShader) - 1, "drydock", nullptr, nullptr, entry, target, 0, 0, &out, &errors);
    if (FAILED(hr) && errors) Log("overlay: shader: %s", (const char*)errors->GetBufferPointer());
    return SUCCEEDED(hr) || Fail("shader", hr);
}

bool Setup(ID3D11Device* device) {
    g = Gpu{};
    g.device = device;
    device->GetImmediateContext(&g.context);
    HRESULT hr;
    if (FAILED(hr = g.device.As(&g.device1)) || FAILED(hr = g.context.As(&g.context1))) return Fail("Direct3D 11.1", hr);
    const D3D_FEATURE_LEVEL level = device->GetFeatureLevel();
    const UINT flags = device->GetCreationFlags() & D3D11_CREATE_DEVICE_SINGLETHREADED ? D3D11_1_CREATE_DEVICE_CONTEXT_STATE_SINGLETHREADED : 0;
    if (FAILED(hr = g.device1->CreateDeviceContextState(flags, &level, 1, D3D11_SDK_VERSION, __uuidof(ID3D11Device), nullptr, &g.state))) return Fail("context state", hr);

    ComPtr<ID3DBlob> vs, ps;
    if (!Compile("vs", "vs_4_0", vs) || !Compile("ps", "ps_4_0", ps)) return false;
    if (FAILED(hr = device->CreateVertexShader(vs->GetBufferPointer(), vs->GetBufferSize(), nullptr, &g.vs))
        || FAILED(hr = device->CreatePixelShader(ps->GetBufferPointer(), ps->GetBufferSize(), nullptr, &g.ps))) return Fail("shaders", hr);
    D3D11_BUFFER_DESC cb{32, D3D11_USAGE_DEFAULT, D3D11_BIND_CONSTANT_BUFFER};
    D3D11_BLEND_DESC bd{};
    bd.RenderTarget[0] = {TRUE, D3D11_BLEND_ONE, D3D11_BLEND_INV_SRC_ALPHA, D3D11_BLEND_OP_ADD, D3D11_BLEND_ONE, D3D11_BLEND_INV_SRC_ALPHA, D3D11_BLEND_OP_ADD, D3D11_COLOR_WRITE_ENABLE_ALL};
    D3D11_RASTERIZER_DESC rd{D3D11_FILL_SOLID, D3D11_CULL_NONE}; rd.DepthClipEnable = TRUE;
    D3D11_DEPTH_STENCIL_DESC dd{};
    D3D11_SAMPLER_DESC sd{D3D11_FILTER_MIN_MAG_MIP_LINEAR, D3D11_TEXTURE_ADDRESS_CLAMP, D3D11_TEXTURE_ADDRESS_CLAMP, D3D11_TEXTURE_ADDRESS_CLAMP};
    sd.MaxLOD = D3D11_FLOAT32_MAX;
    if (FAILED(hr = device->CreateBuffer(&cb, nullptr, &g.constants)) || FAILED(hr = device->CreateBlendState(&bd, &g.blend))
        || FAILED(hr = device->CreateRasterizerState(&rd, &g.raster)) || FAILED(hr = device->CreateDepthStencilState(&dd, &g.depth))
        || FAILED(hr = device->CreateSamplerState(&sd, &g.sampler))) return Fail("states", hr);
    return true;
}

bool Ensure(GpuWindow& w, UINT width, UINT height, DXGI_FORMAT format) {
    if (w.texture && w.width == width && w.height == height && w.format == format) return true;
    w = {};
    D3D11_TEXTURE2D_DESC d{width, height, 1, 1, format, {1, 0}, D3D11_USAGE_DEFAULT, D3D11_BIND_SHADER_RESOURCE};
    if (FAILED(g.device->CreateTexture2D(&d, nullptr, &w.texture)) || FAILED(g.device->CreateShaderResourceView(w.texture.Get(), nullptr, &w.view))) { w = {}; return false; }
    w.width = width; w.height = height; w.format = format;
    return true;
}

// Copies the host's picture to our own texture, on the graphics card.
void CopyShared(GpuWindow& w, const SharedFrame& f) {
    ComPtr<ID3D11Texture2D> source;
    HRESULT hr = g.device1->OpenSharedResource1(f.handle, IID_PPV_ARGS(&source));
    CloseHandle(f.handle);
    if (SUCCEEDED(hr)) {
        D3D11_TEXTURE2D_DESC d; source->GetDesc(&d);
        const bool known = d.Format == DXGI_FORMAT_B8G8R8A8_UNORM || d.Format == DXGI_FORMAT_R8G8B8A8_UNORM;
        if (!known || d.SampleDesc.Count != 1 || !Ensure(w, d.Width, d.Height, d.Format)) hr = E_FAIL;
    }
    if (FAILED(hr)) {
        AckFrame(f.id);
        if (g_shared_ok) { g_shared_ok = false; Log("overlay: GPU pictures do not work here (0x%08lX), using plain ones", (unsigned long)hr); SendJson("{\"event\":\"shared-failed\"}"); }
        return;
    }
    ComPtr<IDXGIKeyedMutex> lock;
    if (SUCCEEDED(source.As(&lock)) && lock->AcquireSync(0, 10) != S_OK) { AckFrame(f.id); return; }
    g.context->CopySubresourceRegion(w.texture.Get(), 0, 0, 0, 0, source.Get(), 0, nullptr);
    if (lock) lock->ReleaseSync(0);
    // The host may reuse its texture only once the copy is really finished.
    Copying c{nullptr, source, f.id};
    const D3D11_QUERY_DESC q{D3D11_QUERY_EVENT, 0};
    if (FAILED(g.device->CreateQuery(&q, &c.query))) { AckFrame(f.id); return; }
    g.context->End(c.query.Get());
    g.copying.push_back(std::move(c));
}

void CopyPixels(void* context, const uint8_t* bgra, uint32_t width, uint32_t height) {
    auto& w = *static_cast<GpuWindow*>(context);
    if (Ensure(w, width, height, DXGI_FORMAT_B8G8R8A8_UNORM)) g.context->UpdateSubresource(w.texture.Get(), 0, nullptr, bgra, width * 4, 0);
}

void Draw(float x, float y, float width, float height, float screen_width, ID3D11ShaderResourceView* picture, float seconds) {
    const float c[8]{x / screen_width * 2 - 1, 1 - y / 1080 * 2, (x + width) / screen_width * 2 - 1, 1 - (y + height) / 1080 * 2,
                     picture ? 0.0f : 1.0f, seconds, width, height};
    g.context->UpdateSubresource(g.constants.Get(), 0, nullptr, c, 0, 0);
    g.context->PSSetShaderResources(0, 1, &picture);
    g.context->Draw(4, 0);
}

void Render(IDXGISwapChain* chain) {
    ComPtr<ID3D11Device> device;
    if (FAILED(chain->GetDevice(IID_PPV_ARGS(&device)))) return;
    if (device != g.device) { g_shared_ok = true; if (!Setup(device.Get())) return; }
    if (g.failed) return;

    for (size_t i = 0; i < g.copying.size();) {
        if (g.context->GetData(g.copying[i].query.Get(), nullptr, 0, D3D11_ASYNC_GETDATA_DONOTFLUSH) == S_OK) { AckFrame(g.copying[i].frame); g.copying.erase(g.copying.begin() + i); }
        else i++;
    }

    ComPtr<ID3D11Texture2D> back;
    if (FAILED(chain->GetBuffer(0, IID_PPV_ARGS(&back)))) return;
    D3D11_TEXTURE2D_DESC bb; back->GetDesc(&bb);
    const float screen_width = 1080.0f * bb.Width / bb.Height;
    const bool new_host = TakeScreenRequest();
    if (new_host || bb.Width != g.width || bb.Height != g.height) {
        g.width = bb.Width; g.height = bb.Height;
        char text[200];
        snprintf(text, sizeof(text), "{\"event\":\"screen\",\"width\":%d,\"height\":1080,\"backBufferWidth\":%u,\"backBufferHeight\":%u}", int(screen_width + 0.5f), bb.Width, bb.Height);
        SendJson(text);
    }

    InputFrame(screen_width, new_host);
    const bool all = ShowAll();
    const auto views = VisibleWindows(screen_width, all);
    const bool host = HostConnected();
    static xray::Picture seen_through;
    const bool xray_on = XrayFrame(seen_through), placeholder = views.empty() && !host && all && GetConfig().placeholder;
    if (views.empty() && !placeholder && !xray_on) return;

    ComPtr<ID3D11RenderTargetView> target;
    D3D11_RENDER_TARGET_VIEW_DESC rd{};
    rd.ViewDimension = bb.SampleDesc.Count > 1 ? D3D11_RTV_DIMENSION_TEXTURE2DMS : D3D11_RTV_DIMENSION_TEXTURE2D;
    rd.Format = bb.Format; // blend like a web page does: without the sRGB conversion
    if (bb.Format == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB || bb.Format == DXGI_FORMAT_R8G8B8A8_TYPELESS) rd.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    if (bb.Format == DXGI_FORMAT_B8G8R8A8_UNORM_SRGB || bb.Format == DXGI_FORMAT_B8G8R8A8_TYPELESS) rd.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
    HRESULT hr = g.device->CreateRenderTargetView(back.Get(), &rd, &target);
    if (FAILED(hr)) hr = g.device->CreateRenderTargetView(back.Get(), nullptr, &target);
    if (FAILED(hr)) { Fail("render target", hr); return; }

    if (!g_said_first) { g_said_first = true; Log("overlay: drawing on a %u x %u picture, format %d, %u samples", bb.Width, bb.Height, (int)bb.Format, bb.SampleDesc.Count); }

    ComPtr<ID3DDeviceContextState> games;
    g.context1->SwapDeviceContextState(g.state.Get(), &games);
    if (xray_on) xray::Draw(g.device.Get(), g.context.Get(), target.Get(), bb.Width, bb.Height, seen_through); // under the windows
    const D3D11_VIEWPORT vp{0, 0, (float)bb.Width, (float)bb.Height, 0, 1};
    g.context->RSSetViewports(1, &vp);
    g.context->RSSetState(g.raster.Get());
    g.context->OMSetRenderTargets(1, target.GetAddressOf(), nullptr);
    g.context->OMSetBlendState(g.blend.Get(), nullptr, 0xFFFFFFFF);
    g.context->OMSetDepthStencilState(g.depth.Get(), 0);
    g.context->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLESTRIP);
    g.context->IASetInputLayout(nullptr);
    g.context->VSSetShader(g.vs.Get(), nullptr, 0);
    g.context->PSSetShader(g.ps.Get(), nullptr, 0);
    g.context->VSSetConstantBuffers(0, 1, g.constants.GetAddressOf());
    g.context->PSSetConstantBuffers(0, 1, g.constants.GetAddressOf());
    g.context->PSSetSamplers(0, 1, g.sampler.GetAddressOf());

    LARGE_INTEGER now; QueryPerformanceCounter(&now);
    const float seconds = (float)Seconds(g_start, now);
    for (const View& v : views) {
        GpuWindow& w = g.windows[v.id];
        SharedFrame f;
        if (TakeShared(v.id, f)) CopyShared(w, f);
        TakePixels(v.id, CopyPixels, &w);
        if (w.view) Draw(v.x, v.y, v.width, v.height, screen_width, w.view.Get(), seconds);
    }
    if (placeholder) Draw(40, 40, 420, 120, screen_width, nullptr, seconds);
    for (auto it = g.windows.begin(); it != g.windows.end();) // windows that were closed
        it = WindowExists(it->first) ? std::next(it) : g.windows.erase(it);

    // Let go of the game's picture, then give the game its settings back.
    ID3D11RenderTargetView* none = nullptr; ID3D11ShaderResourceView* no_view = nullptr;
    g.context->OMSetRenderTargets(1, &none, nullptr);
    g.context->PSSetShaderResources(0, 1, &no_view);
    ComPtr<ID3DDeviceContextState> ours;
    g.context1->SwapDeviceContextState(games.Get(), &ours);
}

HRESULT STDMETHODCALLTYPE HookedPresent(IDXGISwapChain* chain, UINT interval, UINT flags) {
    if (!(flags & DXGI_PRESENT_TEST)) {
        std::scoped_lock _{g_mutex};
        LARGE_INTEGER a, b; QueryPerformanceCounter(&a);
        Doing("drawing");
        Render(chain);
        Doing("reading the game");
        GameFrame();
        Doing(nullptr);
        QueryPerformanceCounter(&b);
        const double ms = Seconds(a, b) * 1000;
        g_frames++; g_cost += ms; g_worst = std::max(g_worst, ms);
        if (const double t = Seconds(g_stats_at, b); t >= 1) {
            char text[160];
            snprintf(text, sizeof(text), "{\"event\":\"stats\",\"fps\":%.1f,\"cpuMs\":%.3f,\"cpuMsMax\":%.3f}", g_frames / t, g_cost / g_frames, g_worst);
            SendJson(text);
            g_stats_at = b; g_frames = 0; g_cost = g_worst = 0;
        }
    }
    return g_present(chain, interval, flags);
}
} // namespace

void HookSwapChain(void* swap_chain) {
    if (!swap_chain) return;
    std::scoped_lock _{g_mutex};
    void** table = *reinterpret_cast<void***>(swap_chain);
    if (g_patched.count(table)) return; // every swap chain of one kind shares its table
    if (g_present && table[kPresentSlot] != (void*)g_present) { Log("overlay: a second kind of swap chain, left alone"); return; }
    if (!g_freq.QuadPart) { QueryPerformanceFrequency(&g_freq); QueryPerformanceCounter(&g_start); g_stats_at = g_start; }
    DWORD old;
    if (!VirtualProtect(&table[kPresentSlot], sizeof(void*), PAGE_READWRITE, &old)) { Log("overlay: could not hook Present (error %lu)", GetLastError()); return; }
    g_present = reinterpret_cast<PresentFn>(table[kPresentSlot]);
    table[kPresentSlot] = reinterpret_cast<void*>(&HookedPresent);
    VirtualProtect(&table[kPresentSlot], sizeof(void*), old, &old);
    g_patched.insert(table);
    Log("overlay: Present hooked");
}
} // namespace drydock
