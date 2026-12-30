// The windows the host has open, and their newest pictures.
#include "drydock.hpp"
#include "json.hpp"
#include <algorithm>
#include <atomic>
#include <cstring>
#include <map>
#include <mutex>

namespace drydock {
namespace {
constexpr uint32_t kMaxSize = 4096;
constexpr size_t kMaxWindows = 32;

struct Window {
    std::string anchor = "top-left";
    float x = 0, y = 0, width = 0, height = 0;
    bool hidden = false, pinned = false, hud = false; // hud: drawn, but the mouse goes through it
    uint32_t order = 0; // higher is on top
    SharedFrame shared;
    bool has_shared = false;
    std::vector<uint8_t> pixels; // BGRA, whole window
    uint32_t pixel_width = 0, pixel_height = 0;
    bool new_pixels = false;
};

std::mutex g_mutex;
std::map<uint32_t, Window> g_windows;
uint32_t g_order = 0;
std::atomic_bool g_screen_request{false};

void DropShared(Window& w) {
    if (!w.has_shared) return;
    CloseHandle(w.shared.handle);
    AckFrame(w.shared.id);
    w.has_shared = false;
}

View Place(uint32_t id, const Window& w, float sw) {
    constexpr float sh = 1080;
    View v{id, w.x, w.y, w.width, w.height};
    if (w.anchor.find("right") != std::string::npos) v.x = sw - w.width - w.x;
    if (w.anchor.find("bottom") != std::string::npos) v.y = sh - w.height - w.y;
    if (w.anchor == "center" || w.anchor == "top" || w.anchor == "bottom") v.x = (sw - w.width) / 2 + w.x;
    if (w.anchor == "center" || w.anchor == "left" || w.anchor == "right") v.y = (sh - w.height) / 2 + w.y;
    return v;
}
} // namespace

void AckFrame(uint32_t id) { SendJson("{\"event\":\"frame-done\",\"frame\":" + std::to_string(id) + "}"); }
bool TakeScreenRequest() { return g_screen_request.exchange(false); }

void OnHostJson(const std::string& j) {
    const std::string cmd = json::String(j, "cmd");
    if (cmd == "host") { g_screen_request = true; TellSaves(); TellAlien(); TellXray(); return; }
    if (cmd == "scores") { HoldScores(); return; }
    if (cmd == "saves") { HoldSaves(json::Bool(j, "hold")); return; }
    if (cmd == "alien") { AlienOrder(j); return; }
    if (cmd == "xray") { XrayOrder(j); return; }
    if (cmd == "cursor") { SetCursorShape(json::String(j, "type")); return; }
    const auto id = (uint32_t)json::Number(j, "window");
    std::scoped_lock _{g_mutex};
    if (cmd == "window.open") {
        if (!g_windows.count(id) && g_windows.size() >= kMaxWindows) { Log("windows: too many, ignored one"); return; }
        Window& w = g_windows[id];
        if (!w.order || json::Bool(j, "raise")) w.order = ++g_order;
        w.anchor = json::String(j, "anchor");
        w.x = (float)json::Number(j, "x"); w.y = (float)json::Number(j, "y");
        w.width = (float)json::Number(j, "width"); w.height = (float)json::Number(j, "height");
        w.hidden = json::Bool(j, "hidden"); w.pinned = json::Bool(j, "pinned"); w.hud = json::Bool(j, "hud");
    } else if (cmd == "window.close") {
        if (auto it = g_windows.find(id); it != g_windows.end()) { DropShared(it->second); g_windows.erase(it); }
    }
}

void SubmitShared(uint32_t window, const SharedFrame& frame) {
    std::scoped_lock _{g_mutex};
    auto it = g_windows.find(window);
    if (it == g_windows.end()) { CloseHandle(frame.handle); AckFrame(frame.id); return; }
    DropShared(it->second); // an older picture nobody drew yet
    it->second.shared = frame;
    it->second.has_shared = true;
}

bool SubmitRect(const uint8_t* data, size_t size) {
    uint32_t h[7]; // window, full width, full height, x, y, width, height
    if (size < sizeof(h)) return false;
    std::memcpy(h, data, sizeof(h));
    const auto [id, fw, fh, x, y, w, hh] = h;
    if (!fw || !fh || fw > kMaxSize || fh > kMaxSize || !w || !hh || w > fw || hh > fh || x > fw - w || y > fh - hh
        || (uint64_t)size != sizeof(h) + (uint64_t)w * hh * 4) return false;
    std::scoped_lock _{g_mutex};
    auto it = g_windows.find(id);
    if (it == g_windows.end()) return true;
    Window& win = it->second;
    if (win.pixel_width != fw || win.pixel_height != fh) {
        win.pixels.assign((size_t)fw * fh * 4, 0);
        win.pixel_width = fw; win.pixel_height = fh;
    }
    const uint8_t* src = data + sizeof(h);
    for (uint32_t row = 0; row < hh; row++) std::memcpy(&win.pixels[((size_t)(y + row) * fw + x) * 4], src + (size_t)row * w * 4, (size_t)w * 4);
    win.new_pixels = true;
    return true;
}

void ForgetWindows() {
    std::scoped_lock _{g_mutex};
    for (auto& [id, w] : g_windows) if (w.has_shared) CloseHandle(w.shared.handle);
    g_windows.clear();
}

std::vector<View> VisibleWindows(float sw, bool all) {
    std::vector<std::pair<uint32_t, View>> found;
    std::scoped_lock _{g_mutex};
    for (auto& [id, w] : g_windows) {
        if (w.hidden || (!all && !w.pinned)) { DropShared(w); continue; }
        found.emplace_back(w.order, Place(id, w, sw));
    }
    std::sort(found.begin(), found.end(), [](const auto& a, const auto& b) { return a.first < b.first; });
    std::vector<View> out;
    for (auto& f : found) out.push_back(f.second);
    return out;
}

bool WindowExists(uint32_t window) { std::scoped_lock _{g_mutex}; return g_windows.count(window) != 0; }

bool WindowAt(float x, float y, float sw, View& out) {
    std::scoped_lock _{g_mutex};
    uint32_t best = 0;
    for (auto& [id, w] : g_windows) {
        const View v = Place(id, w, sw);
        if (w.hidden || w.hud || w.order <= best || x < v.x || y < v.y || x >= v.x + v.width || y >= v.y + v.height) continue;
        best = w.order; out = v;
    }
    return best != 0;
}

bool FindWindowById(uint32_t window, float sw, View& out) {
    std::scoped_lock _{g_mutex};
    auto it = g_windows.find(window);
    if (it == g_windows.end()) return false;
    out = Place(window, it->second, sw);
    return true;
}

void RaiseWindow(uint32_t window) {
    std::scoped_lock _{g_mutex};
    if (auto it = g_windows.find(window); it != g_windows.end() && it->second.order != g_order) it->second.order = ++g_order;
}

bool TakeShared(uint32_t window, SharedFrame& out) {
    std::scoped_lock _{g_mutex};
    auto it = g_windows.find(window);
    if (it == g_windows.end() || !it->second.has_shared) return false;
    out = it->second.shared;
    it->second.has_shared = false;
    return true;
}

void TakePixels(uint32_t window, PixelsFn fn, void* context) {
    std::scoped_lock _{g_mutex};
    auto it = g_windows.find(window);
    if (it == g_windows.end() || !it->second.new_pixels) return;
    it->second.new_pixels = false;
    fn(context, it->second.pixels.data(), it->second.pixel_width, it->second.pixel_height);
}
} // namespace drydock
