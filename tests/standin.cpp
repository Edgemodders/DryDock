// A stand-in for the game: a 32-bit Direct3D 11 program that loads DryDock.asi the way the game would.
// Usage: standin.exe <DryDock.asi> <output folder> <seconds with host> [srgb] [msaa] [input] [loader]
#define NOMINMAX
#include <windows.h>
#include <windowsx.h>
#include <d3d11.h>
#include <mmsystem.h>
#include <wrl/client.h>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
using Microsoft::WRL::ComPtr;
static int bad = 0;
static void Check(const char* what, bool ok) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); bad += !ok; fflush(stdout); }
static ComPtr<IDXGISwapChain> chain; static ComPtr<ID3D11Device> dev; static ComPtr<ID3D11DeviceContext> ctx; static std::wstring out;

static std::vector<uint8_t> Picture(UINT& w, UINT& h) {
    ComPtr<ID3D11Texture2D> back, flat, cpu; chain->GetBuffer(0, IID_PPV_ARGS(&back));
    D3D11_TEXTURE2D_DESC d; back->GetDesc(&d); w = d.Width; h = d.Height;
    auto s = d; s.SampleDesc = {1, 0}; s.BindFlags = 0; s.MiscFlags = 0; s.Usage = D3D11_USAGE_DEFAULT; dev->CreateTexture2D(&s, nullptr, &flat);
    if (d.SampleDesc.Count > 1) ctx->ResolveSubresource(flat.Get(), 0, back.Get(), 0, d.Format); else ctx->CopyResource(flat.Get(), back.Get());
    s.Usage = D3D11_USAGE_STAGING; s.CPUAccessFlags = D3D11_CPU_ACCESS_READ; dev->CreateTexture2D(&s, nullptr, &cpu); ctx->CopyResource(cpu.Get(), flat.Get());
    D3D11_MAPPED_SUBRESOURCE m; std::vector<uint8_t> px(w * h * 4);
    if (SUCCEEDED(ctx->Map(cpu.Get(), 0, D3D11_MAP_READ, 0, &m))) { for (UINT y = 0; y < h; y++) memcpy(&px[y * w * 4], (uint8_t*)m.pData + y * m.RowPitch, w * 4); ctx->Unmap(cpu.Get(), 0); }
    return px;
}
static std::vector<uint8_t> Save(const wchar_t* name) {
    UINT w, h; auto px = Picture(w, h); auto bgr = px; for (size_t i = 0; i < bgr.size(); i += 4) { std::swap(bgr[i], bgr[i + 2]); bgr[i + 3] = 255; }
    BITMAPFILEHEADER f{0x4D42, 54 + (DWORD)bgr.size(), 0, 0, 54}; BITMAPINFOHEADER b{40, (LONG)w, -(LONG)h, 1, 32};
    if (FILE* o = _wfopen((out + name).c_str(), L"wb")) { fwrite(&f, 14, 1, o); fwrite(&b, 40, 1, o); fwrite(bgr.data(), bgr.size(), 1, o); fclose(o); }
    return px;
}
static size_t Different(const std::vector<uint8_t>& a, const std::vector<uint8_t>& b) { size_t n = 0; for (size_t i = 0; i < a.size() && i < b.size(); i += 4) n += memcmp(&a[i], &b[i], 3) != 0; return n; }

// What reaches the "game" from its window
static std::vector<std::pair<UINT, WPARAM>> got;
static LRESULT CALLBACK GameProc(HWND h, UINT m, WPARAM w, LPARAM l) {
    if ((m >= WM_KEYFIRST && m <= WM_KEYLAST) || (m >= WM_MOUSEFIRST && m <= WM_MOUSELAST)) got.push_back({m, w});
    return DefWindowProcW(h, m, w, l);
}
static bool Got(UINT m, WPARAM w) { for (auto& g : got) if (g.first == m && g.second == w) return true; return false; }
static void Frame();
static void InputTest(HWND wnd, const std::vector<uint8_t>& empty);

static void Frame() { // what a game leaves behind: its own target, viewport, topology and blend factor
    MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&m);
    ComPtr<ID3D11Texture2D> back; chain->GetBuffer(0, IID_PPV_ARGS(&back)); ComPtr<ID3D11RenderTargetView> rtv; dev->CreateRenderTargetView(back.Get(), nullptr, &rtv);
    const float c[4]{0.02f, 0.03f, 0.05f, 1}; ctx->ClearRenderTargetView(rtv.Get(), c);
    chain->Present(0, 0); Sleep(16);
}
static void InputTest(HWND wnd, const std::vector<uint8_t>& empty) {
    // Messages go only to our own hidden window: the real mouse and keyboard are never touched
    RECT c; GetClientRect(wnd, &c);
    auto frames = [](int n) { while (n--) Frame(); };
    auto mouse = [&](UINT m, WPARAM w, float x, float y) { // places are in reference pixels
        POINT p{LONG(x * c.right / 1920 + .5f), LONG(y * c.bottom / 1080 + .5f)}; if (m == WM_MOUSEWHEEL) ClientToScreen(wnd, &p);
        PostMessageW(wnd, m, w, MAKELPARAM(p.x, p.y)); };
    auto click = [&](float x, float y) { mouse(WM_MOUSEMOVE, 0, x, y); mouse(WM_LBUTTONDOWN, MK_LBUTTON, x, y); mouse(WM_LBUTTONUP, 0, x, y); frames(15); };
    auto key = [&](WPARAM k, wchar_t ch) { PostMessageW(wnd, WM_KEYDOWN, k, 1); if (ch) PostMessageW(wnd, WM_CHAR, ch, 1); PostMessageW(wnd, WM_KEYUP, k, 0xC0000001); };
    auto toggle = [&] { PostMessageW(wnd, WM_SYSKEYDOWN, VK_F10, 1); PostMessageW(wnd, WM_SYSKEYDOWN, VK_F10, 0x40000001); PostMessageW(wnd, WM_SYSKEYUP, VK_F10, 0xC0000001); frames(40); }; // held for a moment: one press

    got.clear(); key('Q', 'q'); PostMessageW(wnd, WM_KEYDOWN, 'W', 1); mouse(WM_LBUTTONDOWN, MK_LBUTTON, 800, 700); mouse(WM_LBUTTONUP, 0, 800, 700); frames(5);
    Check("before F10: the game gets keys and clicks", Got(WM_KEYDOWN, 'Q') && Got(WM_CHAR, 'q') && Got(WM_KEYDOWN, 'W') && Got(WM_LBUTTONDOWN, MK_LBUTTON));
    got.clear(); toggle();
    POINT a{}, b{}; GetCursorPos(&a);
    { auto closed = Picture(*new UINT, *new UINT); click(110, 1044); frames(30); auto open = Save(L"6a-launcher.bmp"); click(110, 1044); frames(30); auto again = Picture(*new UINT, *new UINT);
      Check("the launcher button opens the launcher, and closes it", Different(closed, open) > 150000 && Different(closed, again) < 30000); }
    click(800, 675); key('H', L'h'); key('I', L'i'); key('E', L'\u00e9'); key('E', L'\u20ac'); key(VK_BACK, 8); key('Z', L'z'); key(VK_RETURN, 13); frames(20);
    click(990, 675); mouse(WM_MOUSEMOVE, 0, 800, 740); mouse(WM_MOUSEWHEEL, MAKEWPARAM(0, (WORD)-120), 800, 740); frames(60);
    click(1180, 880); click(1000, 800); // the window below, by its free corner, then where the two overlap
    click(720, 760); Save(L"6-input.bmp");
    mouse(WM_MOUSEMOVE, 0, 800, 618); mouse(WM_LBUTTONDOWN, MK_LBUTTON, 800, 618); frames(15); mouse(WM_MOUSEMOVE, MK_LBUTTON, 850, 640); frames(5); mouse(WM_MOUSEMOVE, MK_LBUTTON, 700, 568); frames(15); mouse(WM_LBUTTONUP, 0, 700, 568); frames(20);
    auto whole = Save(L"7-moved.bmp"); GetCursorPos(&b);
    { auto twice = [&] { for (int i = 0; i < 2; i++) { mouse(WM_LBUTTONDOWN, MK_LBUTTON, 700, 568); mouse(WM_LBUTTONUP, 0, 700, 568); } frames(45); };
      auto differs = [](const std::vector<uint8_t>& p, const std::vector<uint8_t>& q) { const size_t w = size_t(sqrt(p.size() / 4 * 16.0 / 9) + .5); size_t n = 0; for (size_t i = 0; i < p.size(); i += 4) n += i / 4 % w < w * 7 / 10 && memcmp(&p[i], &q[i], 3) != 0; return n; }; // not Ship status at the right: its bar always moves
      twice(); auto rolled = Save(L"7b-rolled-up.bmp"); twice(); auto again = Save(L"7c-down-again.bmp"); const size_t dot = whole.size() / (1920 * 1080 * 4);
      Check("a double-click on a title bar rolls the window up to it, and the next one down", differs(whole, rolled) / dot > 40000 && differs(rolled, empty) > 1000 && differs(whole, again) / dot < 1000); }
    Check("while the windows have the input: the game gets nothing", got.empty());
    Check("the game sees the mouse standing still", a.x == b.x && a.y == b.y);
    PostMessageW(wnd, WM_KEYUP, 'W', 0xC0000001); frames(5);
    Check("a key held since before F10 is let go in the game", got.size() == 1 && Got(WM_KEYUP, 'W'));
    click(900, 750); // nothing to hit here but the page: keeps the focus on it
    toggle(); auto off = Picture(*new UINT, *new UINT); Save(L"8-closed.bmp"); got.clear(); key('Q', 'q'); frames(5);
    Check("F10 again: the windows are gone", Different(off, empty) == 0);
    Check("F10 again: the game gets keys", Got(WM_KEYDOWN, 'Q') && Got(WM_KEYUP, 'Q'));
    toggle(); auto on = Save(L"9-open-again.bmp"); Check("F10 once more: the windows are back", Different(on, empty) > 60000);
    click(600 + 400 - 52, 568); // the pin in the title bar of the moved window
    toggle(); auto pinned = Save(L"10-pinned.bmp"); const size_t n = Different(pinned, empty) / (pinned.size() / (1920 * 1080 * 4)); // as on a 1080p screen
    Check("a pinned window stays", n > 60000 && n < 140000);
    toggle(); // leave the input with the windows: the host stops next
    wchar_t path[MAX_PATH]{}; DWORD pid = 0, size = MAX_PATH; GetWindowThreadProcessId(GetForegroundWindow(), &pid);
    if (HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid)) { QueryFullProcessImageNameW(p, 0, path, &size); CloseHandle(p); }
    Check("the host did not take Windows' focus", !wcsstr(path, L"\\electron.exe"));
}
int wmain(int argc, wchar_t** argv) {
    if (argc < 4) return 2;
    out = std::wstring(argv[2]) + L"\\"; const int seconds = _wtoi(argv[3]); bool srgb = false, msaa = false, input = false, uhd = false;
    for (int i = 4; i < argc; i++) { srgb |= !wcscmp(argv[i], L"srgb"); msaa |= !wcscmp(argv[i], L"msaa"); input |= !wcscmp(argv[i], L"input"); uhd |= !wcscmp(argv[i], L"4k"); }
    timeBeginPeriod(1); // like the game, this program needs winmm.dll, so an ASI loader with that name is loaded too
    if (!wcscmp(argv[argc - 1], L"loader")) Check("the ASI loader has loaded DryDock.asi by itself", GetModuleHandleW(L"DryDock.asi") != nullptr);
    if (!wcscmp(argv[argc - 1], L"loader")) Check("another .asi beside the game is left alone", GetModuleHandleW(L"Decoy.asi") == nullptr);
    Check("DryDock.asi loads", LoadLibraryW(argv[1]) != nullptr);
    WNDCLASSW wc{}; wc.lpfnWndProc = GameProc; wc.lpszClassName = L"standin"; RegisterClassW(&wc);
    HWND wnd = CreateWindowW(L"standin", L"standin", WS_OVERLAPPEDWINDOW, 0, 0, 1920, 1080, nullptr, nullptr, nullptr, nullptr); // never shown
    DXGI_SWAP_CHAIN_DESC d{}; d.BufferDesc = {uhd ? 3840u : 1920u, uhd ? 2160u : 1080u, {60, 1}, srgb ? DXGI_FORMAT_R8G8B8A8_UNORM_SRGB : DXGI_FORMAT_R8G8B8A8_UNORM};
    d.SampleDesc = {msaa ? 4u : 1u, 0}; d.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT; d.BufferCount = 1; d.OutputWindow = wnd; d.Windowed = TRUE;
    d.SwapEffect = msaa ? DXGI_SWAP_EFFECT_DISCARD : DXGI_SWAP_EFFECT_SEQUENTIAL;
    D3D_FEATURE_LEVEL want = D3D_FEATURE_LEVEL_11_0;
    const HRESULT hr = D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, &want, 1, D3D11_SDK_VERSION, &d, &chain, &dev, nullptr, &ctx);
    Check("device created", SUCCEEDED(hr)); if (FAILED(hr)) return 1;

    for (int i = 0; i < 20; i++) Frame();
    auto plate = Save(L"1-no-host.bmp"); std::vector<uint8_t> empty(plate.size()); for (size_t i = 0; i < empty.size(); i += 4) memcpy(&empty[i], &plate[plate.size() - 4], 4);
    Check("without a host: a steel plate is drawn", Different(plate, empty) > 30000);

    { // our drawing must leave the game's settings exactly as they were
        ComPtr<ID3D11Texture2D> back; chain->GetBuffer(0, IID_PPV_ARGS(&back)); ComPtr<ID3D11RenderTargetView> rtv, rtv2; dev->CreateRenderTargetView(back.Get(), nullptr, &rtv);
        D3D11_BLEND_DESC bd{}; bd.RenderTarget[0].RenderTargetWriteMask = 7; ComPtr<ID3D11BlendState> bs, bs2; dev->CreateBlendState(&bd, &bs);
        const float bf[4]{.1f, .2f, .3f, .4f}; float bf2[4]{}; UINT mask = 0; D3D11_VIEWPORT vp{3, 4, 555, 333, 0, 1}, vp2{}; UINT n = 1; D3D11_PRIMITIVE_TOPOLOGY tp;
        ctx->OMSetRenderTargets(1, rtv.GetAddressOf(), nullptr); ctx->OMSetBlendState(bs.Get(), bf, 0x1234); ctx->RSSetViewports(1, &vp); ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_LINELIST);
        chain->Present(0, 0);
        ctx->OMGetRenderTargets(1, &rtv2, nullptr); ctx->OMGetBlendState(&bs2, bf2, &mask); ctx->RSGetViewports(&n, &vp2); ctx->IAGetPrimitiveTopology(&tp);
        Check("the game's settings are untouched", rtv == rtv2 && bs == bs2 && !memcmp(bf, bf2, 16) && mask == 0x1234 && !memcmp(&vp, &vp2, sizeof(vp)) && tp == D3D11_PRIMITIVE_TOPOLOGY_LINELIST);
        ctx->ClearState();
    }
    if (seconds > 0) {
        printf("READY\n"); fflush(stdout);
        const ULONGLONG end = GetTickCount64() + seconds * 1000ull; while (GetTickCount64() < end) Frame();
        auto a = Save(L"2-host.bmp"); for (int i = 0; i < 60; i++) Frame(); auto b = Save(L"3-host-later.bmp");
        Check("with a host: a page is drawn", Different(a, empty) > 60000 && Different(a, plate) > 60000);
        Check("the page is live (it changes)", Different(a, b) > 20);
        if (input) InputTest(wnd, empty);
    }
    if (!msaa) {
        ctx->ClearState(); ctx->Flush();
        Check("the game can change resolution", SUCCEEDED(chain->ResizeBuffers(1, 1280, 720, DXGI_FORMAT_UNKNOWN, 0)));
        for (int i = 0; i < 120; i++) Frame(); Save(L"4-720p.bmp");
    }
    if (seconds > 0) { printf("HOST-MAY-STOP\n"); fflush(stdout); for (int i = 0; i < 100; i++) Frame(); auto c = Save(L"5-host-gone.bmp"); Check("host gone: still running", !c.empty());
        if (input) { got.clear(); const ULONGLONG from = GetTickCount64(); while (!Got(WM_KEYDOWN, 'Q') && GetTickCount64() - from < 5000) { PostMessageW(wnd, WM_KEYDOWN, 'Q', 1); Frame(); }
            printf("keys back %llu ms after the check began\n", GetTickCount64() - from); Check("host gone: the game has its keys back", Got(WM_KEYDOWN, 'Q')); } }
    printf("%s\n", bad ? "FAILED" : "ALL PASSED"); fflush(stdout); return bad;
}
