// The X-ray: while a button is held, a dark tint lies over the screen, and the Alien's outline and bones show in it, through walls, as long as it
// is in the level and not in a vent. It runs on the batteries of the player's flashlight. Off until the host turns it on. Steam release only, so far.
//
// Where a character's bones and class, and the camera, are comes from OpenCAGE's RuntimeUtils (MIT, Copyright (c) 2020 Matt Filer,
// https://github.com/MattFiler/OpenCAGE); where the player's things are, and what stops an animation out of sight, was read in the game's own code
// for DryDock (tools/look/README.md). The code is DryDock's. See THIRD-PARTY-NOTICES.md.
//
// What it does to the game: it reads bones and the camera. While it shows, the Alien's animation also runs out of sight (the game saves itself that
// work). For a battery it calls the game's own function that takes one thing out of the player's pockets, on the thread of the level's scripts.
// When it comes on, an Alien that is near hears it: see AlienHears.
#include "drydock.hpp"
#include "detour.hpp"
#include "game_read.hpp"
#include "json.hpp"
#include "xray.hpp"
#include <xinput.h>
#include <atomic>
#include <cstdio>
#include <iterator>
#include <mutex>

namespace drydock {
namespace {
using namespace xray;
struct Place { const char* what; uint32_t at; const char* code; }; // Steam. If something else is at any of them, we leave the game alone
constexpr Place kPlace[] = {
    {"whether it is animated", 0x292600, "55 8B EC 83 E4 F0 83 EC 44 53 56 8B F1 8B 86 30 07 00 00 8B 48 64 80 79 1C 00"},
    {"find a thing", 0x3A19C0, "53 56 8B 71 04 57 85 F6 74 20 8B 5C 24 10 8B FF 8B 3E 8B 47 08 53 50 E8"},
    {"how many of it", 0x37F360, "33 C0 56 8B 74 24 08 83 C1 70 8D 50 11 8D 49 00 39 71 F8 75 02 03 01"},
    {"take one of it", 0x38DEA0, "53 56 8B F1 57 8B 7C 24 10 33 DB 33 C0 8D 4E 68 39 39 74 11 40 83 C1 14 83 F8 22 72 F3"},
};
constexpr uint32_t kRuns = 0x292600, kFind = 0x3A19C0, kHowMany = 0x37F360, kTake = 0x38DEA0;
constexpr uint32_t kCamera = 0x13583A0 + 0xE660, kThings = 0x40, kPockets = 0x44; // the last two in the game's globals: every kind of thing, and what the player has
constexpr uint32_t kAnimation = 0x3F0, kPlaceNow = 0x400, kPoses = 0x620, kLastPose = 7, kInVent = 0x2B4, kBackstage = 0x2DA; // in a character
constexpr int kMostBones = 200, kMostAliens = 4;

uint8_t* g_base = nullptr; const game::Build* g_build = nullptr;
void* g_runs_before = nullptr;
std::atomic<const char*> g_problem{"The game has not started yet."}; // why it cannot be used, or null
std::atomic_bool g_watches{false}, g_news{false}; // watches: the bones are wanted
std::atomic_int g_batteries{-1}, g_given{0}, g_refused{0}; std::atomic_bool g_ask{false}, g_enabled{false};

struct Body { const void* who = nullptr; DWORD at = 0; int count = 0; bool known = false; int16_t parents[kMostBones]; float bones[kMostBones][8], place[16]; }; // one bone: its place, one unused, its turn. All in the character's own space
std::mutex g_mutex; // guards the rest
Body g_bodies[kMostAliens];
Settings g_settings; int g_listen = 0; DWORD g_listen_until = 0; bool g_down[256]; int g_pad_down = 0, g_heard_key = 0, g_heard_pad = 0; // listen: 1 for a key, 2 for a button of the controller
double g_show_until = 0; // a look at it without the button, in real seconds

template <class R, class... A> R Call(uint32_t at, void* self, A... a) { return reinterpret_cast<R(__fastcall*)(void*, void*, A...)>(g_base + at)(self, nullptr, a...); }
using game::detail::Ptr;
double Seconds() { static const auto f = [] { LARGE_INTEGER x; QueryPerformanceFrequency(&x); return double(x.QuadPart); }(); LARGE_INTEGER n; QueryPerformanceCounter(&n); return n.QuadPart / f; }

// Copies what the game has worked out for this character's bones. No objects in here: a pointer may lead nowhere.
bool ReadBody(const uint8_t* c, Body& b) {
    using game::detail::At;
    __try {
        if (At<uint8_t>(c, kInVent) || At<uint8_t>(c, kBackstage)) return false;
        const auto* pose = Ptr(c, kPoses + 4 * kLastPose); const auto* rig = Ptr(pose, 0); if (!rig) return false;
        const int count = At<int>(rig, 0x1C); const auto* parents = reinterpret_cast<const int16_t*>(Ptr(rig, 0x0C));
        if (count < 2 || count > kMostBones || !parents || At<int>(rig, 0x10) < count) return false;
        const bool whole = At<uint8_t>(pose, 0x28) != 0; // else only each bone from its parent is known
        const auto* bones = Ptr(pose, whole ? 0x10 : 0x04);
        if (!bones || At<int>(pose, whole ? 0x14 : 0x08) < count || (!whole && !At<uint8_t>(pose, 0x29))) return false;
        for (int i = 0; i < count; i++) { std::memcpy(b.bones[i], bones + i * 48, 32); b.parents[i] = parents[i]; if (parents[i] >= i) return false; }
        std::memcpy(b.place, c + kPlaceNow, 64);
        if (!whole) for (int i = 0; i < count; i++) if (const int p = b.parents[i]; p >= 0) {
            auto *own = b.bones[i], *up = b.bones[p]; const Q turn{up[4], up[5], up[6], up[7]};
            const V at = V{up[0], up[1], up[2]} + Turn(turn, {own[0], own[1], own[2]}); const Q q = turn * Q{own[4], own[5], own[6], own[7]};
            own[0] = at.x; own[1] = at.y; own[2] = at.z; own[4] = q.x; own[5] = q.y; own[6] = q.z; own[7] = q.w;
        }
        b.count = count; b.known = count == kAlienBones;
        for (int i = 0; b.known && i < count; i++) b.known = b.parents[i] == kAlienParents[i];
        return true;
    } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}

void Pieces(const Body& b, std::vector<Capsule>& out) { // of one Alien, in the world
    const auto* m = b.place;
    const auto world = [&](int bone, const float* at) {
        const auto* o = b.bones[bone]; const V p = V{o[0], o[1], o[2]} + Turn({o[4], o[5], o[6], o[7]}, {at[0], at[1], at[2]});
        return V{p.x * m[0] + p.y * m[4] + p.z * m[8] + m[12], p.x * m[1] + p.y * m[5] + p.z * m[9] + m[13], p.x * m[2] + p.y * m[6] + p.z * m[10] + m[14]};
    };
    if (b.known) { for (const auto& p : kAlienParts) out.push_back({world(p.from, p.from_at), world(p.to, p.to_at), p.from_radius, p.to_radius, p.kind}); return; }
    const float none[3]{}; // another skeleton: a line from each bone to its parent
    for (int i = 1; i < b.count; i++) if (b.parents[i] > 0) {
        const V from = world(b.parents[i], none), to = world(i, none);
        out.push_back({from, to, 0.07f, 0.06f, Flesh}); out.push_back({from, to, 0.016f, 0.016f, Bone});
    }
}

bool ReadCamera(float (&all)[16], float& scale) {
    using game::detail::At;
    float view[16], projection[16];
    __try {
        const auto* camera = Ptr(Ptr(g_base, kCamera), 8); if (!camera) return false;
        std::memcpy(view, camera, 64); std::memcpy(projection, camera + 64, 64);
    } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
    for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) { float sum = 0; for (int k = 0; k < 4; k++) sum += view[r * 4 + k] * projection[k * 4 + c]; if (!std::isfinite(sum)) return false; all[r * 4 + c] = sum; }
    scale = std::sqrt(all[1] * all[1] + all[5] * all[5] + all[9] * all[9]);
    return scale > 0.1f && scale < 100;
}

// ---- The controller. The game loads its own XInput; any other program's would do as well
using GetPad = DWORD(WINAPI*)(DWORD, XINPUT_STATE*);
int RealPad() { // the buttons held on all controllers, with the two triggers as 0x10000 and 0x20000
    static const GetPad get = [] {
        for (const auto* name : {L"XINPUT1_3.dll", L"xinput1_4.dll", L"xinput9_1_0.dll"}) if (HMODULE m = GetModuleHandleW(name)) if (auto f = GetProcAddress(m, "XInputGetState")) return reinterpret_cast<GetPad>(f);
        for (const auto* name : {L"xinput1_4.dll", L"xinput9_1_0.dll"}) if (HMODULE m = LoadLibraryExW(name, nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32)) if (auto f = GetProcAddress(m, "XInputGetState")) return reinterpret_cast<GetPad>(f);
        return GetPad(nullptr);
    }();
    static DWORD again[4]{}; const DWORD now = GetTickCount(); int buttons = 0;
    if (get) for (DWORD i = 0; i < 4; i++) {
        if (int(now - again[i]) < 0) continue; // asking for one that is not there is slow
        XINPUT_STATE s{};
        if (get(i, &s) != ERROR_SUCCESS) { again[i] = now + 2000 + i * 100; continue; }
        buttons |= s.Gamepad.wButtons | (s.Gamepad.bLeftTrigger > 100 ? 0x10000 : 0) | (s.Gamepad.bRightTrigger > 100 ? 0x20000 : 0);
    }
    return buttons;
}
// Behind pointers, so that the test can press them
bool RealFront() { DWORD pid = 0; GetWindowThreadProcessId(GetForegroundWindow(), &pid); return pid == GetCurrentProcessId(); }
bool RealDown(int key) { return key > 0 && key < 256 && (::GetAsyncKeyState(key) & 0x8000); }
bool (*GameInFront)() = RealFront; bool (*Down)(int) = RealDown; int (*Pad)() = RealPad;
// Left and right of Shift, Ctrl and Alt come with the plain ones; the left mouse button is what the player clicks with, and Esc gives up
bool MayBeKey(int key) { return key > VK_RBUTTON && key != VK_CANCEL && key != VK_ESCAPE && (key < VK_LSHIFT || key > VK_RMENU) && key != GetConfig().toggle_key && key < 0xFF; }

void Listen(int pad) { // the player is choosing: which key or button goes down next?
    if (!g_listen) return;
    if (int(GetTickCount() - g_listen_until) >= 0 || Down(VK_ESCAPE)) { g_listen = 0; g_news = true; return; }
    if (g_listen == 2) { if (const int fresh = pad & ~g_pad_down) { g_heard_pad = fresh & -fresh; g_listen = 0; g_news = true; } g_pad_down = pad; return; }
    for (int k = 1; k < 256; k++) {
        const bool down = MayBeKey(k) && Down(k);
        if (down && !g_down[k]) { g_heard_key = k; g_listen = 0; g_news = true; return; }
        g_down[k] = down;
    }
}

// ---- Batteries, on the thread of the level's scripts
struct Counted { int have = -1; bool took = false; };
Counted Batteries(bool take) {
    Counted n;
    __try {
        auto* globals = At<uint8_t*>(g_base, g_build->globals); if (!globals || !At<uint8_t>(g_base, g_build->globals + 4)) return n;
        void *things = At<void*>(globals, kThings), *pockets = At<void*>(globals, kPockets); if (!things || !pockets) return n;
        void* battery = Call<void*>(kFind, things, "torch_battery", 0); if (!battery) return n;
        n.have = Call<int>(kHowMany, pockets, battery);
        if (take && n.have > 0) { Call<bool>(kTake, pockets, battery, 1); const int left = Call<int>(kHowMany, pockets, battery); n.took = left < n.have; n.have = left; }
    } __except (EXCEPTION_EXECUTE_HANDLER) { n = {}; }
    return n;
}

int __fastcall OurRuns(uint8_t* animation, void* edx, int layer, float* weight) { // may the game leave out this part of its animation?
    if (g_watches && weight && game::IsAlien(animation - kAnimation)) { *weight = 1; return 0; }
    return reinterpret_cast<int(__fastcall*)(void*, void*, int, float*)>(g_runs_before)(animation, edx, layer, weight);
}

void Tell(bool on, float charge, bool none, int aliens) { // for the app: when something changed, and five times a second at most
    static DWORD last = 0; static bool was_on = false; static float was = 0; const DWORD now = GetTickCount();
    if (on != was_on || std::fabs(charge - was) > 0.02f) g_news = true;
    if (!HostConnected() || now - last < 200 || !g_news.exchange(false)) return;
    last = now; was_on = on; was = charge;
    const char* problem = g_problem; if (!problem) problem = DrawProblem();
    const auto yes = [](bool b) { return b ? "true" : "false"; };
    int listen, key, pad; { std::scoped_lock _{g_mutex}; listen = g_listen; key = g_heard_key; pad = g_heard_pad; }
    char text[400];
    snprintf(text, sizeof(text), "{\"event\":\"xray\",\"xray\":{\"problem\":\"%s\",\"on\":%s,\"none\":%s,\"charge\":%.2f,\"batteries\":%d,\"aliens\":%d,\"listens\":\"%s\",\"heardKey\":%d,\"heardPad\":%d}}",
             problem ? problem : "", yes(on), yes(none), charge, g_batteries.load(), aliens, listen == 2 ? "pad" : listen ? "key" : "", key, pad);
    SendJson(text);
}
} // namespace

void HookXray(uint8_t* base, const game::Build* build) {
    if (!build) { g_problem = "DryDock does not know this release of the game."; return; }
    if (build != &game::kBuilds[0]) { g_problem = "This works in the Steam release only, so far."; return; }
    if (!AlienHooked()) { g_problem = "The orders for the Alien do not work here, and it needs them."; return; }
    for (auto& p : kPlace) if (!Looks(base + p.at, p.code)) { Log("xray: off: something else is where \"%s\" should be (0x%X)", p.what, p.at); g_problem = "Another mod, or a change to the game, is in the way."; return; }
    g_base = base; g_build = build;
    auto* room = static_cast<uint8_t*>(VirtualAlloc(nullptr, 16, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE));
    const bool ok = room && Detour(base + kRuns, 6, (void*)&OurRuns, room, g_runs_before, 0);
    DWORD old; if (room) VirtualProtect(room, 16, PAGE_EXECUTE_READ, &old);
    if (!ok) { Log("xray: off: the game could not be changed in memory (error %lu)", GetLastError()); g_problem = "The game could not be changed in memory."; return; }
    g_problem = nullptr;
}
void XrayOff(const char* why) { g_problem = why; }

bool XrayWatches() { return g_watches; }
void XrayDrawn(const uint8_t* c) { // an Alien's bones were just worked out. Maybe on several threads at once
    static thread_local Body b;
    const bool there = ReadBody(c, b); const DWORD now = GetTickCount();
    std::scoped_lock _{g_mutex};
    Body* to = nullptr;
    for (auto& o : g_bodies) if (o.who == c) { to = &o; break; }
    if (!there) { if (to) to->who = nullptr; return; }
    if (!to) for (auto& o : g_bodies) if (!o.who || now - o.at > 250) { to = &o; break; }
    if (!to) return;
    b.who = c; b.at = now;
    static bool said = false; if (!said) { said = true; Log(b.known ? "xray: the Alien has the skeleton DryDock knows" : "xray: another skeleton, of %d bones, so it is drawn simply", b.count); }
    *to = b;
}

void XraySettle() {
    if (g_problem || !g_enabled) return;
    static DWORD last = 0; const DWORD now = GetTickCount(); const bool take = g_ask.exchange(false);
    if (!take && now - last < 500) return;
    last = now;
    const Counted n = Batteries(take);
    if (take) { (n.took ? g_given : g_refused)++; Log(n.took ? "xray: took a battery, %d left" : "xray: no battery to take (%d)", n.have); }
    if (g_batteries.exchange(n.have) != n.have || take) g_news = true;
}

// {"cmd":"xray","do":"set", "enabled", "key" (a Windows key code, 0 none), "pad" (XInput's buttons, 0x10000 and 0x20000 the triggers, 0 none), "hold", "seconds" (one battery), "free", "noise" (metres)},
// "listen" with "for" ("key" or "pad"), "stop" (listening), or "show" with "seconds" (a look at it, without the button)
void XrayOrder(const std::string& j) {
    const std::string what = json::String(j, "do");
    g_news = true;
    std::scoped_lock _{g_mutex}; auto& s = g_settings;
    if (what == "set") {
        s.enabled = json::Bool(j, "enabled", s.enabled); s.hold = json::Bool(j, "hold", s.hold); s.free = json::Bool(j, "free", s.free);
        s.key = std::clamp(int(json::Number(j, "key", s.key)), 0, 254); s.pad = int(json::Number(j, "pad", s.pad)) & 0x3FFFF;
        s.seconds = std::clamp(float(json::Number(j, "seconds", s.seconds)), 1.0f, 3600.0f); s.noise = std::clamp(float(json::Number(j, "noise", s.noise)), 0.0f, 100.0f); g_enabled = s.enabled;
    } else if (what == "listen") {
        g_listen = json::String(j, "for") == "pad" ? 2 : 1; g_listen_until = GetTickCount() + 8000; g_heard_key = g_heard_pad = 0; g_pad_down = Pad();
        for (int k = 1; k < 256; k++) g_down[k] = MayBeKey(k) && Down(k);
    } else if (what == "stop") g_listen = 0;
    else if (what == "show") g_show_until = Seconds() + std::clamp(json::Number(j, "seconds", 5), 0.0, 30.0);
}
void TellXray() { g_news = true; }
void ForgetXray() { std::scoped_lock _{g_mutex}; g_settings = {}; g_listen = 0; g_show_until = 0; g_enabled = false; } // the host went away

bool XrayFrame(Picture& p) { // every frame, before the windows are drawn. False: nothing to draw
    static Rules rules; static int given = 0, refused = 0; static std::vector<Capsule> pieces; static bool said = false;
    Settings s; bool show, idle; const double real = Seconds();
    {
        std::scoped_lock _{g_mutex}; s = g_settings; show = real < g_show_until;
        idle = !s.enabled && !g_listen && !show && rules.much <= 0 && rules.sign <= 0;
    }
    if (idle) { g_watches = false; Tell(false, 0, false, 0); return false; }
    {
        std::scoped_lock _{g_mutex};
        const bool front = GameInFront(); const int pad = front && (g_listen == 2 || s.pad) ? Pad() : 0;
        if (g_listen) { if (front) Listen(pad); else if (int(GetTickCount() - g_listen_until) >= 0) { g_listen = 0; g_news = true; } }
        In in; in.real = real;
        if (!g_problem) {
            const auto now = game::Read(g_base, *g_build); in.playing = now.state == 4 && now.player; in.clock = now.time;
            in.pressed = front && !g_listen && ((s.key && !WindowsHaveInput() && Down(s.key)) || (s.pad & pad));
        }
        in.batteries = g_batteries; in.given = given != g_given; in.refused = refused != g_refused; given = g_given; refused = g_refused;
        in.look = show;
        const bool asked = rules.ask; rules.Step(s, in);
        if (rules.ask && !asked) g_ask = true; else if (!rules.ask) g_ask = false;
        g_watches = in.playing && (rules.on || rules.much > 0);
        if (rules.began && !show && s.noise > 0) AlienHears(s.noise);
        if (rules.on && !said) { said = true; HoldScores(); Log("xray: in use"); } // this is no fair game any more

        p.much = rules.much; p.sign = rules.sign; p.none = rules.none; p.free = s.free || show; p.seconds = float(std::fmod(real, 1000)); p.batteries = std::max(0, g_batteries.load());
        p.charge = s.seconds > 0 ? float(std::min(1.0, rules.charge / s.seconds)) : 0;
        pieces.clear(); const DWORD ticks = GetTickCount();
        if (p.much > 0) for (const auto& b : g_bodies) if (b.who && ticks - b.at < 250) Pieces(b, pieces);
    }
    if (p.much > 0 && !ReadCamera(p.view_projection, p.height_scale)) pieces.clear();
    p.capsules = &pieces;
    Tell(rules.on, p.charge, rules.none, int((pieces.size() + std::size(kAlienParts) - 1) / std::size(kAlienParts)));
    return p.much > 0 || p.sign > 0;
}
} // namespace drydock
