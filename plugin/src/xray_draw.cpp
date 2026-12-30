// Draws the X-ray over the game's finished picture: a dark tint, and in it the Alien's body and bones in green.
//
// First each round piece of its body goes into a mask of our own: one soft shape for all the flesh, in which the pieces melt together, how thick
// it is, and the bones. Then the mask is drawn over the whole screen: the edge of the shape becomes the outline.
#include "drydock.hpp"
#include "xray.hpp"
#include <d3d11.h>
#include <d3dcompiler.h>
#include <wrl/client.h>
#include <cstring>

using Microsoft::WRL::ComPtr;

namespace drydock {
namespace xray {
namespace {
constexpr int kMost = 2000; // pieces in one picture
constexpr float kNear = 0.12f; // metres
constexpr char kShader[] = R"(
cbuffer Screen : register(b0) { float4 size; float4 look; float4 battery; }; // size: of the mask, of the screen. look: much, seconds. battery: sign, charge, how many, 1 none or 2 free
cbuffer Pieces : register(b1) { float4 piece[4000]; };
Texture2D mask : register(t0); SamplerState smooth : register(s0);

struct P { float4 pos : SV_Position; float2 at : TEXCOORD0; nointerpolation float4 a : TEXCOORD1; nointerpolation float4 b : TEXCOORD2; };
float Soft(float r) { return max(r * 0.16, 0.6); } // how far the flesh of two pieces melts together
P piece_vs(uint i : SV_VertexID, uint n : SV_InstanceID) {
    P o; o.a = piece[n * 2]; o.b = piece[n * 2 + 1];
    float2 along = o.b.xy - o.a.xy; float len = length(along); along = len > 0.001 ? along / len : float2(1, 0);
    float r = max(o.a.z, o.b.z), room = r + (o.a.w < 0 ? 2 : Soft(r) * 7 + 2);
    float2 side = float2(-along.y, along.x) * room;
    o.at = ((i & 1) ? o.b.xy + along * room : o.a.xy - along * room) + ((i & 2) ? side : -side);
    o.pos = float4(o.at.x / size.x * 2 - 1, 1 - o.at.y / size.y * 2, 0, 1);
    return o;
}
float4 piece_ps(P i) : SV_Target { // red: the shape. green: how thick. blue: the bones' glow, all three added up. alpha: the brightest bone
    float2 ab = i.b.xy - i.a.xy, p = i.at - i.a.xy;
    float t = saturate(dot(p, ab) / max(dot(ab, ab), 0.0001)), r = lerp(i.a.z, i.b.z, t), from = length(p - ab * t), d = from - r;
    float round_ = sqrt(saturate(1 - from * from / max(r * r, 0.01)));
    if (i.a.w < 0) {
        float cover = saturate(0.5 - d), hollow = r > 2 ? 1 - 0.38 * round_ : 1; // a bone is brightest at its edges
        return float4(0, 0, 0, cover * hollow * (i.a.w < -1.5 ? 0.55 : 1));
    }
    return float4(max(exp(min(-d / Soft(r), 9)) - 0.0009, 0), round_ * i.a.w * 2, 0, 0);
}

struct F { float4 pos : SV_Position; float2 uv : TEXCOORD0; };
F screen_vs(uint i : SV_VertexID) { F o; o.uv = float2(i & 1, i >> 1); o.pos = float4(o.uv.x * 2 - 1, 1 - o.uv.y * 2, 0, 1); return o; }
float Shape(float2 uv) { return log(max(mask.SampleLevel(smooth, uv, 0).r, 1e-5)); } // over 0: inside
float Box(float2 p, float2 middle, float2 half_) { float2 d = abs(p - middle) - half_; return length(max(d, 0)) + min(max(d.x, d.y), 0); }
float Fill(float d) { return saturate(0.5 - d * size.w / 1080); }

float4 screen_ps(F i) : SV_Target {
    float2 px = 1 / size.xy, p = i.uv * float2(size.z / size.w * 1080, 1080); // p: on a screen 1080 high
    float4 m = mask.SampleLevel(smooth, i.uv, 0);
    float shape = log(max(m.r, 1e-5));
    float2 slope = float2(Shape(i.uv + float2(px.x, 0)) - Shape(i.uv - float2(px.x, 0)), Shape(i.uv + float2(0, px.y)) - Shape(i.uv - float2(0, px.y))) / 2;
    float away = shape / max(length(slope), 0.02) * 1080 / size.y; // from the edge, inside is over 0
    float inside = saturate(away + 0.5), edge = saturate(2.0 - abs(away)), halo = exp(-max(-away, 0) / 7) * (1 - inside) * smoothstep(-6, -2.5, shape); // gone before the glow of a piece is cut off
    float bone = m.a, glow = 0;
    [unroll] for (int k = 0; k < 8; k++) { float s, c; sincos(k * 0.7854, s, c); glow += mask.SampleLevel(smooth, i.uv + float2(c, s) * px * 5, 0).a; }
    glow /= 8;

    // The tint: nearly black, a little green, darker to the corners, with fine lines and a slow brighter band
    float2 q = i.uv * 2 - 1; float corner = saturate(dot(q, q) * 0.5);
    float lines_ = 0.5 + 0.5 * cos(p.y * 3.14159 * 2 / 4), band = pow(saturate(1 - abs(frac(i.uv.y - look.y * 0.11) - 0.5) * 9), 2);
    float dark = lerp(0.74, 0.90, corner) + 0.03 * lines_;
    float3 light = float3(0.004, 0.022, 0.010) * (1 - corner * 0.6) + float3(0.002, 0.012, 0.005) * band;

    float thick = 1 - exp(-m.g * 1.5);
    float3 green = float3(0.10, 1.00, 0.32), pale = float3(0.62, 1.00, 0.70);
    light += green * inside * (0.05 + 0.17 * thick) * (0.90 + 0.10 * lines_);
    light += green * (edge * 0.95 + halo * 0.20);
    light += green * glow * 0.22 * inside;
    light = lerp(light, lerp(green, pale, 0.65) * (0.92 + 0.08 * lines_), bone * 0.90);
    dark = lerp(dark, 0.93, inside * 0.6);
    float4 all = float4(light, dark) * look.x;

    // The battery: at the bottom, what is left in it, and a small bar for each spare one
    if (battery.x > 0) {
        float2 c = float2(size.z / size.w * 540, 1012);
        bool none = battery.w == 1, free_ = battery.w == 2;
        float case_ = Box(p, c, float2(35, 12)) - 2, line_ = Fill(abs(case_) - 1), knob = Fill(Box(p, c + float2(40.5, 0), float2(1.5, 4.5)) - 1);
        float left = saturate(battery.y), level = free_ ? 1 : left;
        float inner = Fill(Box(p, c - float2(32 * (1 - level), 0), float2(32 * level, 9))) * step(0.001, level);
        float spare = 0; int many = min((int)battery.z, 9); float2 s0 = c + float2(-(many - 1) * 5.0, 25);
        for (int n = 0; n < many; n++) spare = max(spare, Fill(Box(p, s0 + float2(n * 10.0, 0), float2(3, 5))));
        if (free_) spare = 0;
        float slash = none ? Fill(abs(dot(p - c, normalize(float2(12, 26)))) - 1.4) * step(case_, 5) : 0;
        float blink = none ? 0.45 + 0.55 * step(0.5, frac(look.y * 2.5)) : level < 0.2 && !free_ ? 0.6 + 0.4 * step(0.5, frac(look.y * 2)) : 1;
        float on = saturate(max(max(line_, knob), max(inner * 0.75, max(spare * 0.8, slash)))) * blink * battery.x;
        float plate = saturate(1 - (case_ - 4) / 26) * 0.5 * battery.x;
        float3 color = none ? float3(1.0, 0.25, 0.16) : level < 0.2 && !free_ ? float3(1.0, 0.72, 0.22) : green;
        all = all * (1 - plate * (1 - look.x)) + float4(0, 0, 0, plate * (1 - look.x));
        all = all * (1 - on) + float4(color, 1) * on;
    }
    return all;
}
)";

struct Gpu {
    ComPtr<ID3D11Device> device; bool failed = false;
    ComPtr<ID3D11VertexShader> piece_vs, screen_vs; ComPtr<ID3D11PixelShader> piece_ps, screen_ps;
    ComPtr<ID3D11Buffer> screen, pieces; ComPtr<ID3D11BlendState> add, over; ComPtr<ID3D11RasterizerState> raster; ComPtr<ID3D11DepthStencilState> depth; ComPtr<ID3D11SamplerState> sampler;
    ComPtr<ID3D11Texture2D> mask; ComPtr<ID3D11RenderTargetView> mask_target; ComPtr<ID3D11ShaderResourceView> mask_view; unsigned width = 0, height = 0;
} g;
const char* g_draw_problem = nullptr;
std::vector<Dot> g_dots;

bool Fail(const char* what, HRESULT hr) { Log("xray: %s failed (0x%08lX), so it is off", what, (unsigned long)hr); g.failed = true; g_draw_problem = "The graphics card could not draw it."; return false; }

bool Compile(const char* entry, const char* target, ComPtr<ID3DBlob>& out) {
    ComPtr<ID3DBlob> errors;
    const HRESULT hr = D3DCompile(kShader, sizeof(kShader) - 1, "xray", nullptr, nullptr, entry, target, 0, 0, &out, &errors);
    if (FAILED(hr) && errors) Log("xray: %s: %s", entry, (const char*)errors->GetBufferPointer());
    return SUCCEEDED(hr) || Fail("a shader", hr);
}

bool Setup(ID3D11Device* device) {
    g = {}; g.device = device; g_draw_problem = nullptr;
    ComPtr<ID3DBlob> a, b, c, d; HRESULT hr;
    if (!Compile("piece_vs", "vs_4_0", a) || !Compile("piece_ps", "ps_4_0", b) || !Compile("screen_vs", "vs_4_0", c) || !Compile("screen_ps", "ps_4_0", d)) return false;
    if (FAILED(hr = device->CreateVertexShader(a->GetBufferPointer(), a->GetBufferSize(), nullptr, &g.piece_vs)) || FAILED(hr = device->CreatePixelShader(b->GetBufferPointer(), b->GetBufferSize(), nullptr, &g.piece_ps))
        || FAILED(hr = device->CreateVertexShader(c->GetBufferPointer(), c->GetBufferSize(), nullptr, &g.screen_vs)) || FAILED(hr = device->CreatePixelShader(d->GetBufferPointer(), d->GetBufferSize(), nullptr, &g.screen_ps))) return Fail("the shaders", hr);
    const D3D11_BUFFER_DESC screen{48, D3D11_USAGE_DEFAULT, D3D11_BIND_CONSTANT_BUFFER}, pieces{kMost * 2 * 16, D3D11_USAGE_DYNAMIC, D3D11_BIND_CONSTANT_BUFFER, D3D11_CPU_ACCESS_WRITE};
    D3D11_BLEND_DESC add{}, over{};
    add.RenderTarget[0] = {TRUE, D3D11_BLEND_ONE, D3D11_BLEND_ONE, D3D11_BLEND_OP_ADD, D3D11_BLEND_ONE, D3D11_BLEND_ONE, D3D11_BLEND_OP_MAX, D3D11_COLOR_WRITE_ENABLE_ALL};
    over.RenderTarget[0] = {TRUE, D3D11_BLEND_ONE, D3D11_BLEND_INV_SRC_ALPHA, D3D11_BLEND_OP_ADD, D3D11_BLEND_ONE, D3D11_BLEND_INV_SRC_ALPHA, D3D11_BLEND_OP_ADD, D3D11_COLOR_WRITE_ENABLE_ALL};
    D3D11_RASTERIZER_DESC rd{D3D11_FILL_SOLID, D3D11_CULL_NONE}; rd.DepthClipEnable = TRUE;
    const D3D11_DEPTH_STENCIL_DESC dd{};
    D3D11_SAMPLER_DESC sd{D3D11_FILTER_MIN_MAG_MIP_LINEAR, D3D11_TEXTURE_ADDRESS_CLAMP, D3D11_TEXTURE_ADDRESS_CLAMP, D3D11_TEXTURE_ADDRESS_CLAMP}; sd.MaxLOD = D3D11_FLOAT32_MAX;
    if (FAILED(hr = device->CreateBuffer(&screen, nullptr, &g.screen)) || FAILED(hr = device->CreateBuffer(&pieces, nullptr, &g.pieces)) || FAILED(hr = device->CreateBlendState(&add, &g.add)) || FAILED(hr = device->CreateBlendState(&over, &g.over))
        || FAILED(hr = device->CreateRasterizerState(&rd, &g.raster)) || FAILED(hr = device->CreateDepthStencilState(&dd, &g.depth)) || FAILED(hr = device->CreateSamplerState(&sd, &g.sampler))) return Fail("its settings", hr);
    return true;
}

bool Mask(unsigned width, unsigned height) {
    if (g.mask && g.width == width && g.height == height) return true;
    g.mask.Reset(); g.mask_target.Reset(); g.mask_view.Reset();
    const D3D11_TEXTURE2D_DESC d{width, height, 1, 1, DXGI_FORMAT_R16G16B16A16_FLOAT, {1, 0}, D3D11_USAGE_DEFAULT, D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET};
    HRESULT hr;
    if (FAILED(hr = g.device->CreateTexture2D(&d, nullptr, &g.mask)) || FAILED(hr = g.device->CreateRenderTargetView(g.mask.Get(), nullptr, &g.mask_target)) || FAILED(hr = g.device->CreateShaderResourceView(g.mask.Get(), nullptr, &g.mask_view))) return Fail("its mask", hr);
    g.width = width; g.height = height;
    return true;
}
} // namespace

bool OnScreen(const Capsule& c, const Picture& p, float width, float height, Dot out[2]) {
    const float* m = p.view_projection;
    struct { float x, y, w, r; } e[2];
    for (int i = 0; i < 2; i++) {
        const V v = i ? c.b : c.a;
        e[i] = {v.x * m[0] + v.y * m[4] + v.z * m[8] + m[12], v.x * m[1] + v.y * m[5] + v.z * m[9] + m[13], v.x * m[3] + v.y * m[7] + v.z * m[11] + m[15], i ? c.b_radius : c.a_radius};
        if (!std::isfinite(e[i].x + e[i].y + e[i].w)) return false;
    }
    if (e[0].w < kNear && e[1].w < kNear) return false; // behind us
    for (int i = 0; i < 2; i++) if (e[i].w < kNear) { // only its other end is before us: cut it off there
        const auto& o = e[1 - i]; const float t = (kNear - o.w) / (e[i].w - o.w);
        e[i] = {o.x + (e[i].x - o.x) * t, o.y + (e[i].y - o.y) * t, kNear, o.r + (e[i].r - o.r) * t};
    }
    const float least = c.kind == Flesh ? 0.8f : c.kind == Bone ? 0.75f : 0.5f; // far away its bones are still to be seen
    for (int i = 0; i < 2; i++)
        out[i] = {(e[i].x / e[i].w + 1) / 2 * width, (1 - e[i].y / e[i].w) / 2 * height, std::clamp(e[i].r * p.height_scale / e[i].w * height / 2, least, height * 2), c.kind == Flesh ? e[i].r : c.kind == Bone ? -1.0f : -2.0f};
    const float room = std::max(out[0].radius, out[1].radius) * 2.2f + 8;
    return std::max(out[0].x, out[1].x) > -room && std::min(out[0].x, out[1].x) < width + room && std::max(out[0].y, out[1].y) > -room && std::min(out[0].y, out[1].y) < height + room;
}

bool Draw(ID3D11Device* device, ID3D11DeviceContext* context, ID3D11RenderTargetView* target, unsigned width, unsigned height, const Picture& p) {
    if (g.device.Get() != device && !Setup(device)) return false;
    if (g.failed || !width || !height) return false;
    const unsigned mh = std::min(height, 1080u), mw = std::max(1u, unsigned(uint64_t(width) * mh / height));
    if (!Mask(mw, mh)) return false;

    g_dots.clear();
    if (p.much > 0 && p.capsules) for (const auto& c : *p.capsules) {
        Dot d[2];
        if (g_dots.size() < kMost * 2 && OnScreen(c, p, float(mw), float(mh), d)) g_dots.insert(g_dots.end(), d, d + 2);
    }
    const float screen[12]{float(mw), float(mh), float(width), float(height), p.much, p.seconds, 0, 0, p.sign, p.charge, float(p.batteries), p.none ? 1.0f : p.free ? 2.0f : 0.0f};
    context->UpdateSubresource(g.screen.Get(), 0, nullptr, screen, 0, 0);
    if (!g_dots.empty()) {
        D3D11_MAPPED_SUBRESOURCE to{};
        if (FAILED(context->Map(g.pieces.Get(), 0, D3D11_MAP_WRITE_DISCARD, 0, &to))) return false;
        std::memcpy(to.pData, g_dots.data(), g_dots.size() * sizeof(Dot));
        context->Unmap(g.pieces.Get(), 0);
    }

    ID3D11ShaderResourceView* no_view = nullptr; ID3D11Buffer* buffers[]{g.screen.Get(), g.pieces.Get()};
    const float nothing[4]{};
    context->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLESTRIP); context->IASetInputLayout(nullptr);
    context->RSSetState(g.raster.Get()); context->OMSetDepthStencilState(g.depth.Get(), 0);
    context->VSSetConstantBuffers(0, 2, buffers); context->PSSetConstantBuffers(0, 2, buffers); context->PSSetSamplers(0, 1, g.sampler.GetAddressOf());

    context->PSSetShaderResources(0, 1, &no_view);
    const D3D11_VIEWPORT whole_mask{0, 0, float(mw), float(mh), 0, 1}, full{0, 0, float(width), float(height), 0, 1};
    context->OMSetRenderTargets(1, g.mask_target.GetAddressOf(), nullptr);
    context->ClearRenderTargetView(g.mask_target.Get(), nothing);
    if (!g_dots.empty()) {
        context->RSSetViewports(1, &whole_mask); context->OMSetBlendState(g.add.Get(), nullptr, 0xFFFFFFFF);
        context->VSSetShader(g.piece_vs.Get(), nullptr, 0); context->PSSetShader(g.piece_ps.Get(), nullptr, 0);
        context->DrawInstanced(4, UINT(g_dots.size() / 2), 0, 0);
    }

    context->OMSetRenderTargets(1, &target, nullptr);
    context->RSSetViewports(1, &full); context->OMSetBlendState(g.over.Get(), nullptr, 0xFFFFFFFF);
    context->VSSetShader(g.screen_vs.Get(), nullptr, 0); context->PSSetShader(g.screen_ps.Get(), nullptr, 0);
    context->PSSetShaderResources(0, 1, g.mask_view.GetAddressOf());
    context->Draw(4, 0);
    context->PSSetShaderResources(0, 1, &no_view);
    return true;
}

void ForgetDevice() { g = {}; }
const char* DrawProblem() { return g_draw_problem; }
} // namespace xray
} // namespace drydock
