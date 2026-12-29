// Orders for the Alien, to try things out: crawl on the floor as it does in vents, stand up again, silent footsteps, and "it senses you".
// Everything here is off until the host asks, and ends when the host goes away. Steam release only, so far.
//
// Where the Alien's attacks, its senses and a character's fields are comes from OpenCAGE's RuntimeUtils (MIT, Copyright (c) 2020 Matt Filer,
// https://github.com/MattFiler/OpenCAGE); how it crouches and where its footsteps are made was read in the game's own code for DryDock
// (tools/look/README.md). The code is DryDock's. See THIRD-PARTY-NOTICES.md.
//
// How it crawls: the Alien's crawl is the crouch of every other character. The game has two functions, crouch and stand, and a step that runs
// for each character in each frame and carries the change out. We are called just before that step, on the game's own thread, and use the
// game's own two functions there. Nothing is written into the game's memory by ourselves, except that an attack that was found is forgotten.
//
// How it holds on to a ceiling or a wall: it does not. For the game it crawls on the floor below. Only where it is drawn changes: the last step
// of its animation in each frame takes a place and a turn, and works out the model and the bones the game asks for (its head) from them. We give
// that step another place, and put the game's own back after it. The game's rays tell us where the ceiling or the wall is.
#include "drydock.hpp"
#include "cling.hpp"
#include "detour.hpp"
#include "game_read.hpp"
#include "json.hpp"
#include <algorithm>
#include <atomic>
#include <mutex>

namespace drydock {
namespace {
enum { Step, Feet, Sound, Search, Ambush, Draw, kHooks };
struct Place { const char* what; uint32_t at; int take, call; const char* code; }; // take 0: only called, never changed
constexpr Place kPlace[] = { // Steam. If something else is at any of them, we leave the game alone
    {"character step", 0x3D2AD0, 6, 0, "56 8B F1 8A 46 0E 57 8B 7C 24 0C 3A 46 1A 74 3D 84 C0 0F 95 C0"},
    {"Alien footsteps", 0x3918E0, 6, 0, "55 8B EC 83 E4 F0 81 EC E4 00 00 00 53 56 8B F1 57 8B BE 84 01 00 00"},
    {"sound events", 0x456580, 6, 0, "55 8B EC 83 EC 48 89 4D F8 8B 09 80 B9 E5 00 00 00 00 56 57"},
    {"Alien attacks", 0x310D10, 8, 4, "56 8B F1 E8 ?? ?? ?? ?? 84 C0 75 0E 33 C0 89 46 08"},
    {"vent ambush", 0x00B8F0, 6, 0, "55 8B EC 83 E4 F0 64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25"},
    {"last animation step", 0x2A5040, 6, 0, "64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25 00 00 00 00 83 EC 30 53 56 8B F1 83 BE 00 03 00 00"},
    {"where it is drawn", 0x2A5095, 0, 0, "6A 07 8B CE E8 ?? ?? ?? ?? 8D 86 D0 00 00 00 50 6A 07 6A 00"},
    {"ray", 0x3F9AD0, 0, 0, "64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25 00 00 00 00 56 8B F1 8B 06 57 C1 E8 1C"},
    {"ray's answer", 0x3EBA70, 0, 0, "8B 01 C1 E8 1C 50 8B 44 24 08 50 51 E8"},
    {"ray's state", 0x3EB960, 0, 0, "8B 01 C1 E8 1C 50 51 E8 ?? ?? ?? ?? 83 C4 08 C3"},
    {"ray's end", 0x3F2510, 0, 0, "56 8B F1 56 E8 ?? ?? ?? ?? 81 0E FF FF FF 00"},
    {"crouch", 0x3CAE20, 0, 0, "56 8B F1 80 BE 2E 3E 00 00 00 B1 01 74 08 88 8E 3A 3E 00 00"},
    {"stand", 0x3CAE90, 0, 0, "56 8B F1 8A 86 34 3E 00 00 C6 86 3A 3E 00 00 00 84 C0 74 06"},
    {"sensed message", 0x0AB520, 0, 0, "8B 54 24 04 8B C1 F3 0F 10 44 24 14 33 C9 89 48 04"},
    {"sensed queue", 0x0E1C20, 0, 0, "6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 64 89 25 00 00 00 00 83 EC 3C 8B 44 24 4C 56"},
};
constexpr uint32_t kCrouch = 0x3CAE20, kStand = 0x3CAE90, kMakeSensed = 0x0AB520, kPostSensed = 0x0E1C20, kDrawCall = 0x2A5099, kRay = 0x3F9AD0, kRayAnswer = 0x3EBA70, kRayState = 0x3EB960, kRayEnd = 0x3F2510;
// In a character
constexpr uint32_t kCrouched = 0x2AF, kEntering = 0x2B3, kInVent = 0x2B4, kBackstage = 0x2DA, kBackstageMove = 0x2DB, kAware = 0x318, kAction = 0x36C, kCanCrouch = 0x3E2E,
    kEntity = 0x54, kPosition = 0x70, kTree = 0x34D8, kSenses = 0x3BA8, kMotion = 0x42A8,
    kAnimation = 0x3F0, kDrawAt = 0x270, kDrawTurn = 0x280; // the last two in its animation part
constexpr int kOnFoot[] = {1, 46, 55, 56, 57, 59, 84, 88}; // the actions in which it may go down: idle, move, turn, stop, search, aware of a threat. Not in an attack or a leap
// The parts of its behaviour tree that need it on its feet: attack, shot at, facing a threat, stunned, breaking out, looking into a hiding place. A suspicion (11) or a search (7, 8) does not
constexpr int kFights[] = {2, 10, 12, 44, 45, 48, 49, 50, 56, 57, 58, 59, 60, 61, 62, 63};

uint8_t* g_base = nullptr; const game::Build* g_build = nullptr;
void *g_before[kHooks], *g_where_before = nullptr;
std::atomic<const char*> g_problem{"The game has not started yet."}; // why there are no orders, or null

enum { AsAlways, WhileCrawling, Never }; // its footsteps
std::atomic_int g_feet{WhileCrawling}, g_sense{0}; // sense: 1 suspicious, 2 alerted, asked for and not done yet
std::atomic_bool g_rustle{false}, g_safe{false}, g_rise{true}, g_news{false}; // rise: its crawl ends when it attacks. rustle: its body is silent too while it crawls. safe: it cannot grab the player
std::atomic<const void*> g_crawlers[4]; // those we made crawl
std::atomic<uint32_t> g_steps{0}, g_rustles{0}, g_again{0}, g_attacks{0}; // kept silent; stood up by the game and sent down again; attacks held back

struct Seen { bool there = false; float distance = -1, speed = 0; int aware = -1, action = -1, branch = -1; bool crouched = false, vent = false, backstage = false, moving_vent = false, can = false, ours = false; };
std::mutex g_mutex; // guards the rest
bool g_on = false; double g_seconds = 0, g_until = 0, g_now = 0; // seconds: 0 until told. until: in the game's own time, 0 before it began
Seen g_seen; const void* g_seen_who = nullptr; DWORD g_seen_at = 0;

template <class R, class... A> R Call(uint32_t at, void* self, A... a) { return reinterpret_cast<R(__fastcall*)(void*, void*, A...)>(g_base + at)(self, nullptr, a...); }

using game::detail::Ptr;
const uint8_t* Player() {
    __try {
        if (!game::detail::At<uint8_t>(g_base, g_build->globals + 4)) return nullptr;
        const auto* manager = Ptr(Ptr(g_base, g_build->globals), 0x08); const auto* players = Ptr(manager, 0x80);
        return players && game::detail::At<uint32_t>(manager, 0x84) ? Ptr(players, 0) : nullptr;
    } __except (EXCEPTION_EXECUTE_HANDLER) { return nullptr; }
}

bool IsAlien(const uint8_t* c) {
    __try { const auto* kind = Ptr(c, 0x64); return kind && game::detail::At<int>(kind, 4) == game::detail::kAlienClass; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}

bool Look(const uint8_t* c, const uint8_t* player, Seen& s) {
    using game::detail::At;
    __try {
        s.crouched = At<uint8_t>(c, kCrouched); s.vent = At<uint8_t>(c, kInVent); s.moving_vent = At<uint8_t>(c, kEntering) || At<uint8_t>(c, kBackstageMove); s.backstage = At<uint8_t>(c, kBackstage);
        s.can = At<uint8_t>(c, kCanCrouch); s.aware = At<int>(c, kAware);
        if (const auto* a = Ptr(c, kAction)) s.action = At<uint8_t>(a, 0x1A);
        if (const auto* t = Ptr(c, kTree)) s.branch = At<int>(t, 0x54);
        if (const auto* m = Ptr(c, kMotion)) s.speed = At<float>(m, 0x198);
        if (player) { float sum = 0; for (int i = 0; i < 3; i++) { const float d = At<float>(c, kPosition + i * 4) - At<float>(player, kPosition + i * 4); sum += d * d; } s.distance = std::sqrt(sum); }
        s.there = true; return true;
    } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}

bool Crawls(const void* c) { for (auto& p : g_crawlers) if (p == c) return c != nullptr; return false; }
bool AnyCrawls() { for (auto& p : g_crawlers) if (p) return true; return false; }
void Remember(const void* c, bool crawls) {
    for (auto& p : g_crawlers) if (p == c) { if (!crawls) p = nullptr; return; }
    if (crawls) for (auto& p : g_crawlers) { const void* none = nullptr; if (p.compare_exchange_strong(none, c)) return; }
}

// ---- On the ceiling or a wall. The game's thread finds the surface and says how far along the Alien is; the thread that draws it reads that.
std::atomic_int g_where{cling::Floor}; // where it is to crawl
std::mutex g_cling_mutex; // guards the next line
struct Cling { const void* who = nullptr; cling::Surface on; float much = 0; } g_cling;
constexpr float kReach[] = {0, 8.5f, 3.0f}, kFrom[] = {0, 0.5f, 1.2f}; // floor, ceiling, wall: how far a ray looks, and from how high above the feet
struct { bool up = false, told = false; int kind = cling::Floor; float part = 0, height = 0; double at = 0, found = 0, since = 0; cling::Surface on; uint32_t ray[2]{0xFFFFFF, 0xFFFFFF}; cling::V from[2], way[2]; } g_climb; // the game's thread only

struct alignas(16) RayQuery { float from[4], to[4]; uint32_t kind; float radius; uint32_t queue, layer; const void* ignore; uint32_t hits; const char* file; uint32_t line; float time; uint32_t more[3]; };
struct alignas(16) RayFound { float at[4], contact[4], offset[4], normal[4]; const void* body; bool fixed; int row; uint32_t material; float part; int state; uint32_t layer, more; };
static_assert(offsetof(RayQuery, time) == 0x40 && offsetof(RayFound, part) == 0x50);
constexpr uint32_t kNoRay = 0xFFFFFF; constexpr int kRayWaits = 1, kRayHit = 3, kSurfaces = 0x16; // the layer of the game's own rays for floors under feet

bool EndRays() { // true when none is left. One that still waits may be looked at right now, so it is ended later
    bool none = true;
    for (auto& h : g_climb.ray) if ((h & kNoRay) != kNoRay) { if (Call<int>(kRayState, &h) == kRayWaits) none = false; else { Call<void>(kRayEnd, &h); h |= kNoRay; } }
    return none;
}
void LetGo() { for (auto& h : g_climb.ray) h = kNoRay; g_climb.part = 0; g_climb.up = false; std::scoped_lock _{g_cling_mutex}; g_cling = {}; } // another level: the game's rays are gone too

void Rays(cling::V feet, cling::V right, int kind, double now) { // takes the last frame's answers, and asks again
    using namespace cling; auto& c = g_climb; const float reach = kReach[kind]; float best = 1e9f;
    const float dt = float(std::clamp(now - c.at, 0.0, 0.1)), soft = c.part > 0 ? std::min(1.0f, dt * 6) : 1; // new edges and pipes do not make it jump
    const Surface was = c.on;
    for (int i = 0; i < 2; i++) {
        auto& h = c.ray[i]; if ((h & kNoRay) == kNoRay) continue;
        const int state = Call<int>(kRayState, &h);
        if (state == kRayWaits) return;
        RayFound f{}; const bool hit = state == kRayHit && Call<bool>(kRayAnswer, &h, static_cast<void*>(&f)) && f.part > 0 && f.part <= 1;
        Call<void>(kRayEnd, &h); h |= kNoRay;
        const float far_ = f.part * reach; if (!hit || far_ >= best || (kind == Ceiling && far_ < 1)) continue;
        best = far_;
        V out = c.way[i] * -1; // a wall's own direction, when the ray has it; a ceiling's is always down
        if (kind == Wall) { const V n{f.normal[0], 0, f.normal[2]}; if (Length(n) > 0.7f && Length(n) < 1.1f) { const V u = Unit(n, out); out = Dot(u, c.way[i]) < 0 ? u : u * -1; } if (soft < 1) out = Unit(was.out * (1 - soft) + out * soft, was.out); }
        const float d = Dot(out, c.from[i] + c.way[i] * far_); c.on = {kind, out, soft < 1 ? was.far_ * (1 - soft) + d * soft : d}; c.found = now;
    }
    for (int i = 0; i < (kind == Wall && c.part <= 0 ? 2 : 1); i++) { // to both sides, until it has a wall
        c.from[i] = {feet.x, feet.y + kFrom[kind], feet.z}; c.way[i] = kind == Ceiling ? V{0, 1, 0} : c.part > 0 ? c.on.out * -1 : right * (i ? -1.0f : 1.0f);
        const V to = c.from[i] + c.way[i] * reach; if (std::fabs(feet.x) > 500 || std::fabs(feet.y) > 500 || std::fabs(feet.z) > 500) return; // the game takes none from so far out
        RayQuery q{{c.from[i].x, c.from[i].y, c.from[i].z}, {to.x, to.y, to.z}, 0, 0, 2, kSurfaces, nullptr, 1, "DryDock", 0, float(now)};
        Call<void>(kRay, &c.ray[i], static_cast<const void*>(&q));
    }
}

void Climb(uint8_t* c, const Seen& s, double now) { // for the Alien that crawls, or still comes down, each frame
    using namespace cling; auto& k = g_climb; const int where = g_where; const bool elsewhere = s.vent || s.backstage;
    const void* who; { std::scoped_lock _{g_cling_mutex}; who = g_cling.who; }
    if (who && who != c && now - k.at > 1) { EndRays(); LetGo(); return; } // that one is gone
    if (who ? who != c : !(s.ours && where)) return;
    if (!who) { k.up = false; k.part = 0; k.kind = Floor; k.at = now; }
    if (k.part <= 0 && k.kind != where && EndRays()) { k.kind = where; k.found = 0; k.since = now; k.told = false; k.on = {}; }
    const V feet{At<float>(c, kPosition), At<float>(c, kPosition + 4), At<float>(c, kPosition + 8)}; const float* t = &At<float>(c, kAnimation + kDrawTurn);
    const bool asked = s.ours && where && !elsewhere && !s.moving_vent && k.kind == where;
    if (asked) Rays(feet, Turn({t[0], t[1], t[2], t[3]}, {1, 0, 0}), where, now); else EndRays();
    const bool up = asked && k.found > 0 && now - k.found < 0.5; // where the ceiling or the wall ends, it comes down
    const float dt = float(std::clamp(now - k.at, 0.0, 0.1)), much = k.part <= 0 ? 0 : k.up ? Up(k.part) : Down(k.part); k.at = now;
    if (up != k.up) {
        k.part = up ? UpTime(much) : DownTime(much); k.up = up;
        k.height = k.on.kind == Ceiling ? -k.on.far_ - feet.y : kWallHeight;
        if (up) Log("alien: onto the %s, %.1f m up", where == Wall ? "wall" : "ceiling", k.height); else Log("alien: comes down");
    }
    k.part = elsewhere ? 0 : std::clamp(k.part + (up ? dt / 0.7f : -dt / std::clamp(std::sqrt(std::max(k.height, 0.0f) / 4.9f), 0.35f, 1.1f)), 0.0f, 1.0f);
    if (asked && !k.told && k.found <= 0 && now - k.since > 1) { k.told = true; Log("alien: finds no %s here", where == Wall ? "wall" : "ceiling"); }
    const bool done = k.part <= 0 && !(s.ours && where); if (done) EndRays();
    std::scoped_lock _{g_cling_mutex};
    if (done) g_cling = {}; else g_cling = {c, k.on, k.part <= 0 ? 0 : up ? Up(k.part) : Down(k.part)};
}

// What the level scripts' own "fake sense" does: it hears the player move, at the place where the player is.
void Sense(uint8_t* alien, const uint8_t* player, int how) {
    alignas(16) uint8_t message[0x40]{};
    const float time = float(At<double>(g_base, g_build->clock)), step = float(At<double>(g_base, g_build->clock + 0x18));
    auto* p = const_cast<uint8_t*>(player);
    Call<void>(kMakeSensed, message, 11, At<uint32_t>(p, kEntity), At<uint32_t>(p, kEntity + 4), static_cast<const float*>(&At<float>(p, kPosition)), 1.0f, 0, how, time, step);
    Call<void>(kPostSensed, alien + kSenses, static_cast<const void*>(message), 0);
}

void Orders(uint8_t* c) { // for each Alien, each frame, on the game's thread
    const uint8_t* player = Player(); Seen s;
    if (!Look(c, player, s)) return;
    const double now = At<double>(g_base, g_build->clock);
    std::scoped_lock _{g_mutex};
    if (now < g_now) { g_until = 0; for (auto& p : g_crawlers) p = nullptr; LetGo(); } // another level, or a save was loaded: its characters are new
    g_now = now;
    if (g_on && g_until && now >= g_until) { g_on = false; Log("alien: its time is up"); }
    s.ours = Crawls(c);
    static int branch = -1; if (s.ours && s.branch != branch) Log("alien: now in branch %d (action %d, awareness %d, %.0f m)", s.branch, s.action, s.aware, s.distance); branch = s.branch;
    const bool fights = g_rise && std::find(std::begin(kFights), std::end(kFights), s.branch) != std::end(kFights);
    if (g_on && s.ours && fights) { g_on = false; Log("alien: it attacks or defends itself, so its crawl ends"); }
    if (s.vent) { if (s.ours) Remember(c, false); s.ours = false; } // the game makes it crawl there, and stand when it comes out
    const bool elsewhere = s.vent || s.backstage || s.moving_vent;
    if (g_on && !fights && !elsewhere && !s.crouched && s.can && std::find(std::begin(kOnFoot), std::end(kOnFoot), s.action) != std::end(kOnFoot)) {
        if (s.ours) g_again++; else Log("alien: crawls (action %d, branch %d, awareness %d)", s.action, s.branch, s.aware);
        Call<void>(kCrouch, c); Remember(c, true); s.ours = true;
        if (!g_until && g_seconds > 0) g_until = now + g_seconds;
        s.crouched = At<uint8_t>(c, kCrouched) != 0;
    } else if (!g_on && s.ours && !s.moving_vent) {
        if (s.crouched) Call<void>(kStand, c);
        Remember(c, false); s.ours = false; s.crouched = At<uint8_t>(c, kCrouched) != 0;
        Log("alien: stands up (action %d; sent down again %u times, footsteps kept silent %u)", s.action, g_again.load(), g_steps.load());
    }
    Climb(c, s, now);
    if (player) if (const int how = g_sense.exchange(0)) { Sense(c, player, how); Log("alien: told that it senses the player (%d)", how); }
    const DWORD ms = GetTickCount();
    if (g_seen_who == c || !g_seen.there || s.distance < g_seen.distance || ms - g_seen_at > 500) { g_seen = s; g_seen_who = c; g_seen_at = ms; }
}

void __fastcall OurStep(void* self, void* edx, uint8_t* c) {
    if (c && IsAlien(c)) Orders(c);
    reinterpret_cast<void(__fastcall*)(void*, void*, uint8_t*)>(g_before[Step])(self, edx, c);
}

void __fastcall OurFeet(void* self, void* edx, int foot) { // every footstep of an Alien; the first thing in its sound part is the Alien
    if (g_feet == Never || (g_feet == WhileCrawling && Crawls(At<const void*>(self, 0)))) { g_steps++; return; }
    reinterpret_cast<void(__fastcall*)(void*, void*, int)>(g_before[Feet])(self, edx, foot);
}

bool NameOf(const void* event, char (&name)[64]) {
    __try {
        const auto* text = event ? *reinterpret_cast<const char* const*>(static_cast<const uint8_t*>(event) + 4) : nullptr;
        if (!text) return false;
        int i = 0; for (; i < 63 && text[i]; i++) { const char c = text[i]; if (c < 32 || c > 126) return false; name[i] = c >= 'A' && c <= 'Z' ? char(c + 32) : c; }
        name[i] = 0; return i > 0;
    } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}

// While it crawls, the first of each of the Alien's sounds goes into the log: so we learn which ones are left.
void NoteSound(uint32_t id, const char* name, bool silent) {
    static std::atomic<uint32_t> known[60];
    if (!id) return;
    for (auto& k : known) { uint32_t none = 0; if (k == id) return; if (k.compare_exchange_strong(none, id)) { Log("alien: sound while it crawls: %s%s", name, silent ? " (kept silent)" : ""); return; } if (none == id) return; }
}

// May run on several threads at once.
uint32_t __fastcall OurSound(void* self, void* edx, const void* event, const void* params, void* object, void* callback, int keep) {
    if (AnyCrawls()) {
        char name[64];
        if (NameOf(event, name) && strstr(name, "alien")) {
            const bool silent = g_rustle && (!strncmp(name, "play_alien_foley", 16) || !strncmp(name, "play_alien_tail", 15) || !strncmp(name, "play_alien_footstep_anim_turn", 29));
            NoteSound(*static_cast<const uint32_t*>(event), name, silent);
            if (silent) { g_rustles++; return 0; } // as when the game has no such sound
        }
    }
    return reinterpret_cast<uint32_t(__fastcall*)(void*, void*, const void*, const void*, void*, void*, int)>(g_before[Sound])(self, edx, event, params, object, callback, keep);
}

void HeldBack() { // one attack is found again in many frames
    static std::atomic<DWORD> last{0}; const DWORD now = GetTickCount();
    if (now - last.exchange(now) > 2000) g_attacks++;
}
bool Forget(uint8_t* search, const void* player) { // the attacks it found on its target: seven yes or no, when the target is the player
    __try {
        const auto* record = Ptr(Ptr(Ptr(search, 4), 0xC8), 0x10);
        if (!record || Ptr(record, 0x42C) != player) return false;
        bool had = false; for (int i = 0; i < 7; i++) { had |= search[8 + i] != 0; search[8 + i] = 0; }
        return had;
    } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
void __fastcall OurSearch(uint8_t* self, void* edx) {
    reinterpret_cast<void(__fastcall*)(void*, void*)>(g_before[Search])(self, edx);
    if (!g_safe) return;
    if (const void* player = Player(); player && Forget(self, player)) HeldBack();
}
void __fastcall OurAmbush(void* self, void* edx, const void* vent, void* victim) {
    if (g_safe && victim && victim == Player()) { HeldBack(); return; }
    reinterpret_cast<void(__fastcall*)(void*, void*, const void*, void*)>(g_before[Ambush])(self, edx, vent, victim);
}

// The last step of a character's animation in a frame. It may run on several threads at once, each with its own character; only one is drawn elsewhere.
float g_real[8]; std::atomic<uint8_t*> g_moved{nullptr}; // its place and turn as the game has them, while that step runs
void __fastcall OurWhere(uint8_t* animation, void* edx, int pose) { // in the middle of that step, when the bones are known and nothing was placed yet
    Cling k; { std::scoped_lock _{g_cling_mutex}; k = g_cling; }
    if (k.who == animation - kAnimation && k.much > 0) {
        auto *at = &At<float>(animation, kDrawAt), *turn = &At<float>(animation, kDrawTurn);
        const auto p = cling::Hold({{at[0], at[1], at[2]}, {turn[0], turn[1], turn[2], turn[3]}}, k.on, k.much);
        if (std::isfinite(p.at.x + p.at.y + p.at.z + p.turn.x + p.turn.y + p.turn.z + p.turn.w)) {
            std::memcpy(g_real, at, 16); std::memcpy(g_real + 4, turn, 16); g_moved = animation;
            at[0] = p.at.x; at[1] = p.at.y; at[2] = p.at.z; std::memcpy(turn, &p.turn, 16);
        }
    }
    reinterpret_cast<void(__fastcall*)(void*, void*, int)>(g_where_before)(animation, edx, pose);
}
void __fastcall OurDraw(uint8_t* animation, void* edx) {
    reinterpret_cast<void(__fastcall*)(void*, void*)>(g_before[Draw])(animation, edx);
    if (g_moved == animation) { std::memcpy(&At<float>(animation, kDrawAt), g_real, 16); std::memcpy(&At<float>(animation, kDrawTurn), g_real + 4, 16); g_moved = nullptr; }
}
void* const kOurs[kHooks] = {(void*)&OurStep, (void*)&OurFeet, (void*)&OurSound, (void*)&OurSearch, (void*)&OurAmbush, (void*)&OurDraw};
} // namespace

// Before the game's own code runs. All of it or nothing.
void HookAlien(uint8_t* base, const game::Build* build) {
    if (!build) { g_problem = "DryDock does not know this release of the game."; return; }
    if (build != &game::kBuilds[0]) { g_problem = "This works in the Steam release only, so far."; return; }
    for (auto& p : kPlace) if (!Looks(base + p.at, p.code)) { Log("alien: no orders: something else is where \"%s\" should be (0x%X)", p.what, p.at); g_problem = "Another mod, or a change to the game, is in the way."; return; }
    g_base = base; g_build = build;
    constexpr int kRoom = 16;
    auto* room = static_cast<uint8_t*>(VirtualAlloc(nullptr, kHooks * kRoom, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE));
    bool ok = room != nullptr;
    for (int i = 0; ok && i < kHooks; i++) ok = Detour(base + kPlace[i].at, kPlace[i].take, kOurs[i], room + i * kRoom, g_before[i], kPlace[i].call);
    ok = ok && Redirect(base + kDrawCall, (void*)&OurWhere, g_where_before);
    DWORD old; if (room) VirtualProtect(room, kHooks * kRoom, PAGE_EXECUTE_READ, &old);
    if (!ok) { Log("alien: no orders: the game could not be changed in memory (error %lu)", GetLastError()); g_problem = "The game could not be changed in memory."; return; }
    g_problem = nullptr;
    Log("alien: it can be given orders; until then it does as always");
}
void AlienOff(const char* why) { g_problem = why; }

// {"cmd":"alien","do":"crawl","seconds":10} (0: until told), "stand", "suspicious", "alerted", or "set" with "feet", "rustle", "safe", "rise" and "where" (0 the floor, 1 the ceiling, 2 a wall).
void AlienOrder(const std::string& j) {
    g_news = true;
    if (g_problem) return;
    const std::string what = json::String(j, "do");
    if (what == "crawl") {
        const double seconds = json::Number(j, "seconds");
        std::scoped_lock _{g_mutex};
        g_on = true; g_until = 0; g_seconds = seconds > 0 && seconds < 3600 ? seconds : 0; g_steps = g_rustles = g_again = 0;
    } else if (what == "stand") { std::scoped_lock _{g_mutex}; g_on = false; }
    else if (what == "suspicious") g_sense = 1;
    else if (what == "alerted") g_sense = 2;
    else if (what == "set") { g_feet = std::clamp(int(json::Number(j, "feet", g_feet)), int(AsAlways), int(Never)); g_rustle = json::Bool(j, "rustle", g_rustle); g_safe = json::Bool(j, "safe", g_safe); g_rise = json::Bool(j, "rise", g_rise); g_where = std::clamp(int(json::Number(j, "where", g_where)), int(cling::Floor), int(cling::Wall)); }
    else return;
    if (what != "stand" && (what != "set" || g_safe || g_feet == Never)) HoldScores(); // this is no fair game any more
}

void ForgetAlien() { // the host went away: nobody could end it
    { std::scoped_lock _{g_mutex}; g_on = false; }
    g_feet = WhileCrawling; g_rustle = g_safe = false; g_rise = true; g_sense = 0; g_where = cling::Floor;
}

void TellAlien() { g_news = true; }

void AlienFrame() {
    static DWORD last = 0; static bool was = false;
    const DWORD now = GetTickCount();
    if (now - last < 250 || !HostConnected()) return;
    Seen s; bool on; double left;
    { std::scoped_lock _{g_mutex}; if (g_seen.there && now - g_seen_at < 1500) s = g_seen; on = g_on; left = !g_on ? 0 : g_until ? g_until - g_now : g_seconds; }
    if (!g_news.exchange(false) && !s.there && !was) return; // nothing new, and no Alien
    last = now; was = s.there;
    const char* problem = g_problem; const auto yes = [](bool b) { return b ? "true" : "false"; };
    float high; { std::scoped_lock _{g_cling_mutex}; high = g_cling.much; }
    char text[800];
    int at = snprintf(text, sizeof(text), "{\"event\":\"alien\",\"alien\":{\"problem\":\"%s\",\"on\":%s,\"left\":%.1f,\"feet\":%d,\"rustle\":%s,\"safe\":%s,\"rise\":%s,\"where\":%d,\"high\":%.2f,\"steps\":%u,\"rustles\":%u,\"again\":%u,\"attacks\":%u",
                      problem ? problem : "", yes(on), left, g_feet.load(), yes(g_rustle), yes(g_safe), yes(g_rise), g_where.load(), high, g_steps.load(), g_rustles.load(), g_again.load(), g_attacks.load());
    if (s.there && std::isfinite(s.distance) && std::isfinite(s.speed))
        at += snprintf(text + at, sizeof(text) - at, ",\"here\":{\"distance\":%.1f,\"speed\":%.2f,\"aware\":%d,\"action\":%d,\"branch\":%d,\"crouched\":%s,\"ours\":%s,\"can\":%s,\"vent\":%s,\"backstage\":%s}",
                       std::fabs(s.distance) < 1e6f ? s.distance : -1, std::fabs(s.speed) < 1e6f ? s.speed : 0, s.aware, s.action, s.branch, yes(s.crouched), yes(s.ours), yes(s.can), yes(s.vent), yes(s.backstage || s.moving_vent));
    snprintf(text + at, sizeof(text) - at, "}}");
    SendJson(text);
}
} // namespace drydock
