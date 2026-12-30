// Mouse and keyboard. The toggle key gives them to DryDock's windows; the game then sees no input at all until it is pressed again.
// The game reads input in two ways, window messages and a few Windows calls, so both are covered here.
#include "drydock.hpp"
#include <windowsx.h>
#include <atomic>
#include <bitset>
#include <cmath>
#include <cstdio>
#include <iterator>

namespace drydock {
namespace {
HWND g_window = nullptr;
WNDPROC g_game_proc = nullptr;
UINT g_toggle_message = 0, g_release_message = 0;
std::atomic_bool g_active{false}, g_all{true};
std::atomic<float> g_screen_width{1920};
std::atomic_bool g_saw_key{false};
std::atomic<HCURSOR> g_cursor{nullptr};

// Only used by the window's own thread
uint32_t g_hover = 0, g_focus = 0, g_held = 0; // window under the mouse, with the keyboard, and where a button went down
int g_held_button = 0, g_clicks = 0; DWORD g_click_time = 0; POINT g_click_at{}; int g_click_button = -1;
std::bitset<256> g_game_keys; // keys and buttons the game saw go down: it must also see them come up
bool g_own_cursor = false;
int g_show_steps = 0;

// What the game asked for while the windows had the mouse
std::atomic<LONG> g_frozen_x{0}, g_frozen_y{0};
std::atomic_int g_show_change{0}, g_show_base{0};
std::atomic_bool g_game_clips{false}; RECT g_game_clip{};
bool g_no_legacy_mouse = false, g_no_legacy_keys = false;

decltype(&GetAsyncKeyState) g_get_async = nullptr;
decltype(&GetCursorPos) g_get_cursor = nullptr;
decltype(&SetCursorPos) g_set_cursor = nullptr;
decltype(&ClipCursor) g_clip = nullptr;
decltype(&ShowCursor) g_show = nullptr;
decltype(&GetRawInputData) g_get_raw = nullptr;
decltype(&RegisterRawInputDevices) g_register_raw = nullptr;

SHORT WINAPI GameGetAsyncKeyState(int key) { return g_active ? 0 : g_get_async(key); }
BOOL WINAPI GameGetCursorPos(LPPOINT p) { if (!g_active || !p) return g_get_cursor(p); *p = {g_frozen_x, g_frozen_y}; return TRUE; }
BOOL WINAPI GameSetCursorPos(int x, int y) { if (!g_active) return g_set_cursor(x, y); g_frozen_x = x; g_frozen_y = y; return TRUE; }
BOOL WINAPI GameClipCursor(const RECT* r) { if (r) g_game_clip = *r; g_game_clips = r != nullptr; return g_active && g_own_cursor ? TRUE : g_clip(r); }
int WINAPI GameShowCursor(BOOL show) { return g_active ? g_show_base + (g_show_change += show ? 1 : -1) : g_show(show); }

// While the windows have the input, the game may only learn that something was let go.
UINT WINAPI GameGetRawInputData(HRAWINPUT input, UINT command, LPVOID data, PUINT size, UINT header) {
    const UINT n = g_get_raw(input, command, data, size, header);
    if (!g_active || command != RID_INPUT || !data || n == UINT(-1) || n < sizeof(RAWINPUTHEADER)) return n;
    auto& raw = *static_cast<RAWINPUT*>(data);
    if (raw.header.dwType == RIM_TYPEMOUSE) {
        auto& m = raw.data.mouse;
        m.usFlags = MOUSE_MOVE_RELATIVE; m.lLastX = m.lLastY = 0;
        m.usButtonFlags &= RI_MOUSE_LEFT_BUTTON_UP | RI_MOUSE_RIGHT_BUTTON_UP | RI_MOUSE_MIDDLE_BUTTON_UP | RI_MOUSE_BUTTON_4_UP | RI_MOUSE_BUTTON_5_UP;
        m.usButtonData = 0;
    } else if (raw.header.dwType == RIM_TYPEKEYBOARD && !(raw.data.keyboard.Flags & RI_KEY_BREAK)) {
        auto& k = raw.data.keyboard;
        k.MakeCode = 0; k.VKey = 0; k.Flags = RI_KEY_BREAK; k.Message = WM_KEYUP;
    }
    return n;
}

// A game can switch off ordinary mouse and key messages. The windows need them, so they stay on and are kept from the game instead.
BOOL WINAPI GameRegisterRawInputDevices(PCRAWINPUTDEVICE devices, UINT count, UINT size) {
    if (!devices || size != sizeof(RAWINPUTDEVICE)) return g_register_raw(devices, count, size);
    std::vector<RAWINPUTDEVICE> list(devices, devices + count);
    for (auto& d : list) {
        Log("input: the game listens to raw device %u/%u, flags 0x%lX", d.usUsagePage, d.usUsage, d.dwFlags);
        if (d.usUsagePage != 1 || (d.usUsage != 2 && d.usUsage != 6)) continue;
        const bool off = (d.dwFlags & RIDEV_NOLEGACY) == RIDEV_NOLEGACY;
        (d.usUsage == 2 ? g_no_legacy_mouse : g_no_legacy_keys) = off;
        if (off) d.dwFlags &= ~DWORD(RIDEV_NOLEGACY | (d.usUsage == 2 ? RIDEV_CAPTUREMOUSE : RIDEV_APPKEYS));
    }
    return g_register_raw(list.data(), count, size);
}

void SendShown() { SendJson(std::string("{\"event\":\"shown\",\"input\":") + (g_active ? "true" : "false") + ",\"all\":" + (g_all ? "true" : "false") + "}"); }

void Activate() {
    POINT p{}; ::GetCursorPos(&p);
    g_frozen_x = p.x; g_frozen_y = p.y;
    g_own_cursor = GetForegroundWindow() == GetAncestor(g_window, GA_ROOT); // never touch the mouse of another program
    g_show_change = 0; g_show_steps = 0;
    if (g_own_cursor) {
        int n = ::ShowCursor(TRUE); g_show_base = n - 1; g_show_steps = 1;
        while (n < 0 && g_show_steps < 64) { n = ::ShowCursor(TRUE); g_show_steps++; }
        ::ClipCursor(nullptr);
    }
    g_all = true; g_active = true;
    Log("input: the windows have the mouse and keyboard");
    SendShown();
}

void Release() {
    if (!g_active) return;
    g_active = false; g_all = false;
    g_hover = g_held = 0;
    if (g_own_cursor) {
        for (int i = g_show_steps - g_show_change; i > 0; i--) ::ShowCursor(FALSE);
        for (int i = g_show_change - g_show_steps; i > 0; i--) ::ShowCursor(TRUE);
        if (GetForegroundWindow() == GetAncestor(g_window, GA_ROOT)) {
            ::SetCursorPos(g_frozen_x, g_frozen_y);
            if (g_game_clips) ::ClipCursor(&g_game_clip);
        }
    }
    g_own_cursor = false;
    Log("input: the game has the mouse and keyboard");
    SendShown();
}

void Toggle() {
    if (g_active) Release();
    else if (HostResponds()) Activate();
    else g_all = !g_all;
}

int Mods() { return (GetKeyState(VK_SHIFT) < 0 ? 1 : 0) | (GetKeyState(VK_CONTROL) < 0 ? 2 : 0) | (GetKeyState(VK_MENU) < 0 ? 4 : 0); }

void SendMouse(const char* kind, uint32_t window, float x, float y, float sx, float sy, int button = 0, int value = 0) {
    char text[256];
    snprintf(text, sizeof(text), "{\"event\":\"mouse\",\"kind\":\"%s\",\"window\":%u,\"x\":%.1f,\"y\":%.1f,\"sx\":%.1f,\"sy\":%.1f,\"button\":%d,\"value\":%d,\"mods\":%d}",
             kind, window, x, y, sx, sy, button, value, Mods());
    SendJson(text);
}

void OnMouse(HWND hwnd, UINT message, WPARAM wp, LPARAM lp) {
    POINT p{GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
    const bool wheel = message == WM_MOUSEWHEEL || message == WM_MOUSEHWHEEL;
    if (wheel) ScreenToClient(hwnd, &p);
    RECT client{}; GetClientRect(hwnd, &client);
    if (client.right <= 0 || client.bottom <= 0) return;
    const float width = g_screen_width, sx = p.x * width / client.right, sy = p.y * 1080.0f / client.bottom;

    // Let go outside the game's window: finish it here
    static constexpr WPARAM kMask[]{MK_LBUTTON, MK_MBUTTON, MK_RBUTTON};
    View v{};
    if (g_held && message == WM_MOUSEMOVE && !(wp & kMask[g_held_button])) {
        if (FindWindowById(g_held, width, v)) SendMouse("up", v.id, sx - v.x, sy - v.y, sx, sy, g_held_button, 1);
        g_held = 0;
    }
    const bool found = g_held ? FindWindowById(g_held, width, v) : WindowAt(sx, sy, width, v);
    const uint32_t id = found ? v.id : 0;
    if (g_hover && g_hover != id) SendMouse("leave", g_hover, -1, -1, sx, sy);
    if (g_hover != id) g_cursor = nullptr;
    g_hover = id;

    int button = -1; bool down = false;
    switch (message) {
    case WM_LBUTTONDOWN: case WM_LBUTTONDBLCLK: down = true; [[fallthrough]]; case WM_LBUTTONUP: button = 0; break;
    case WM_MBUTTONDOWN: case WM_MBUTTONDBLCLK: down = true; [[fallthrough]]; case WM_MBUTTONUP: button = 1; break;
    case WM_RBUTTONDOWN: case WM_RBUTTONDBLCLK: down = true; [[fallthrough]]; case WM_RBUTTONUP: button = 2; break;
    }
    if (down && !g_held) {
        g_focus = id;
        const DWORD now = GetMessageTime();
        const bool again = button == g_click_button && now - g_click_time <= GetDoubleClickTime() && std::abs(p.x - g_click_at.x) <= 4 && std::abs(p.y - g_click_at.y) <= 4;
        g_clicks = again ? g_clicks % 3 + 1 : 1; g_click_time = now; g_click_at = p; g_click_button = button;
        if (id) { g_held = id; g_held_button = button; RaiseWindow(id); }
    }
    if (!id) return;
    const float x = sx - v.x, y = sy - v.y;
    if (message == WM_MOUSEMOVE) SendMouse("move", id, x, y, sx, sy, g_held ? g_held_button : -1);
    else if (wheel) SendMouse(message == WM_MOUSEWHEEL ? "wheel" : "wheel-x", id, x, y, sx, sy, 0, GET_WHEEL_DELTA_WPARAM(wp));
    else if (button >= 0) {
        SendMouse(down ? "down" : "up", id, x, y, sx, sy, button, g_clicks);
        if (!down && button == g_held_button) g_held = 0;
    }
}

void OnKey(const char* kind, WPARAM key, LPARAM lp) {
    if (!g_focus) return;
    char text[160];
    snprintf(text, sizeof(text), "{\"event\":\"key\",\"kind\":\"%s\",\"window\":%u,\"code\":%u,\"repeat\":%s,\"mods\":%d}", kind, g_focus, (unsigned)key, lp & (1 << 30) ? "true" : "false", Mods());
    SendJson(text);
}

int MouseKey(UINT message, WPARAM wp) {
    switch (message) {
    case WM_LBUTTONDOWN: case WM_LBUTTONDBLCLK: case WM_LBUTTONUP: return VK_LBUTTON;
    case WM_RBUTTONDOWN: case WM_RBUTTONDBLCLK: case WM_RBUTTONUP: return VK_RBUTTON;
    case WM_MBUTTONDOWN: case WM_MBUTTONDBLCLK: case WM_MBUTTONUP: return VK_MBUTTON;
    case WM_XBUTTONDOWN: case WM_XBUTTONDBLCLK: case WM_XBUTTONUP: return GET_XBUTTON_WPARAM(wp) == XBUTTON1 ? VK_XBUTTON1 : VK_XBUTTON2;
    }
    return 0;
}

LRESULT CALLBACK WindowProc(HWND hwnd, UINT message, WPARAM wp, LPARAM lp) {
    auto game = [&] { return CallWindowProcW(g_game_proc, hwnd, message, wp, lp); };
    if (message == g_toggle_message && message) { Toggle(); return 0; }
    if (message == g_release_message && message) { Release(); return 0; }
    if (message == WM_ACTIVATEAPP && !wp && g_own_cursor) Release();
    if (message == WM_SETCURSOR && g_active && g_own_cursor && LOWORD(lp) == HTCLIENT) {
        const HCURSOR c = g_cursor; ::SetCursor(c ? c : LoadCursorW(nullptr, IDC_ARROW)); return TRUE;
    }
    const bool mouse = message >= WM_MOUSEFIRST && message <= WM_MOUSELAST;
    const bool keys = message >= WM_KEYFIRST && message <= WM_KEYLAST;
    if (!mouse && !keys) return game();

    const bool key_down = message == WM_KEYDOWN || message == WM_SYSKEYDOWN, key_up = message == WM_KEYUP || message == WM_SYSKEYUP;
    if (key_down || key_up) {
        g_saw_key = true;
        if ((int)wp == GetConfig().toggle_key) { if (key_down && !(lp & (1 << 30))) Toggle(); return 0; }
    }
    // Which key or button this is, and whether it goes down or up
    const int code = key_down || key_up ? int(wp & 0xFF) : MouseKey(message, wp);
    const bool up = key_up || message == WM_LBUTTONUP || message == WM_RBUTTONUP || message == WM_MBUTTONUP || message == WM_XBUTTONUP;
    const bool hidden_from_game = mouse ? g_no_legacy_mouse : g_no_legacy_keys;
    if (!g_active) {
        if (hidden_from_game) return wp == VK_F10 && keys ? 0 : DefWindowProcW(hwnd, message, wp, lp);
        if (code) g_game_keys[code] = !up;
        return game();
    }
    if (up && code && g_game_keys[code]) { g_game_keys[code] = false; if (!hidden_from_game) game(); return 0; } // it went down before the windows opened
    if (message == WM_SYSKEYDOWN && wp == VK_F4) return DefWindowProcW(hwnd, message, wp, lp); // Alt+F4 always works
    if (mouse) OnMouse(hwnd, message, wp, lp);
    else if (key_down) OnKey("down", wp, lp);
    else if (key_up) OnKey("up", wp, lp);
    else if (message == WM_CHAR) OnKey("char", wp, lp);
    return 0;
}

template <class F> int Take(const char* name, F replacement, F& before) {
    before = reinterpret_cast<F>(PatchImport("user32.dll", name, reinterpret_cast<void*>(replacement)));
    return before ? 1 : 0;
}
} // namespace

void HookInputCalls() {
    int n = 0;
    n += Take("GetAsyncKeyState", &GameGetAsyncKeyState, g_get_async);
    n += Take("GetCursorPos", &GameGetCursorPos, g_get_cursor);
    n += Take("SetCursorPos", &GameSetCursorPos, g_set_cursor);
    n += Take("ClipCursor", &GameClipCursor, g_clip);
    n += Take("ShowCursor", &GameShowCursor, g_show);
    n += Take("GetRawInputData", &GameGetRawInputData, g_get_raw);
    n += Take("RegisterRawInputDevices", &GameRegisterRawInputDevices, g_register_raw);
    Log("input: watching %d of 7 calls", n);
}

void AttachWindow(HWND window) {
    if (!window || g_window) return;
    g_toggle_message = RegisterWindowMessageW(L"DryDock.Toggle");
    g_release_message = RegisterWindowMessageW(L"DryDock.Release");
    g_window = window;
    g_game_proc = reinterpret_cast<WNDPROC>(GetWindowLongPtrW(window, GWLP_WNDPROC));
    if (!g_game_proc || !SetWindowLongPtrW(window, GWLP_WNDPROC, reinterpret_cast<LONG_PTR>(&WindowProc))) { Log("input: could not listen to the game's window (error %lu)", GetLastError()); g_window = nullptr; return; }
    Log("input: listening to the game's window");
}

void InputFrame(float screen_width, bool announce) {
    g_screen_width = screen_width;
    if (announce) SendShown();
    // A host that froze, or that takes long to close, must not keep the keyboard
    if (g_active && !HostResponds()) PostMessageW(g_window, g_release_message, 0, 0);
    if (g_saw_key) return;
    // In case key messages never reach the window: ask Windows, but only while the game is the active program
    static bool was_down = false;
    DWORD pid = 0; GetWindowThreadProcessId(GetForegroundWindow(), &pid);
    const bool down = pid == GetCurrentProcessId() && (::GetAsyncKeyState(GetConfig().toggle_key) & 0x8000);
    if (down && !was_down && g_window) PostMessageW(g_window, g_toggle_message, 0, 0);
    was_down = down;
}

bool ShowAll() { return g_all; }
bool WindowsHaveInput() { return g_active; }

void SetCursorShape(const std::string& type) {
    static const struct { const char* name; LPCWSTR id; } kShapes[]{
        {"hand", IDC_HAND}, {"text", IDC_IBEAM}, {"crosshair", IDC_CROSS}, {"wait", IDC_WAIT}, {"help", IDC_HELP}, {"move", IDC_SIZEALL}, {"grab", IDC_SIZEALL}, {"grabbing", IDC_SIZEALL},
        {"not-allowed", IDC_NO}, {"e-resize", IDC_SIZEWE}, {"w-resize", IDC_SIZEWE}, {"ew-resize", IDC_SIZEWE}, {"col-resize", IDC_SIZEWE}, {"n-resize", IDC_SIZENS}, {"s-resize", IDC_SIZENS},
        {"ns-resize", IDC_SIZENS}, {"row-resize", IDC_SIZENS}, {"nw-resize", IDC_SIZENWSE}, {"se-resize", IDC_SIZENWSE}, {"nwse-resize", IDC_SIZENWSE}, {"ne-resize", IDC_SIZENESW}, {"sw-resize", IDC_SIZENESW}, {"nesw-resize", IDC_SIZENESW}};
    LPCWSTR id = IDC_ARROW;
    for (const auto& s : kShapes) if (type == s.name) id = s.id;
    g_cursor = LoadCursorW(nullptr, id);
}
} // namespace drydock
