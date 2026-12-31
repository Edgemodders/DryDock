// Orders for the Alien, to try things out: crawl on the floor as it does in vents, stand up again, silent footsteps, and "it senses you".
// It can also be made an enemy of the androids. And a habit the player can give it: when it noticed something and slows down, it may go down by itself.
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
//
// How it jumps up there: the game plays its own clip of the jump into a vent, with the setting that keeps the character where it is. So the Alien
// stays on the floor for the game, and we draw it along the way it goes in the clip. How it is sent away: the flag that fire sets, "should break out".
//
// How it grabs from the ceiling: as from a vent. The game plays two clips from one place, one on the Alien and one on the player, and then the player
// dies. We start the same two when the player is beneath our Alien, and draw it where its clip needs it (cling.hpp).
//
// How the player goes unnoticed: all that a character senses of another one goes through one function of the game, which says yes or no. For the
// player it then says no. (The game has a byte "invisible" for this too, but its own way to set it does more, and the byte may end up in a save.)
// How an Alien that crawls notices less: the same function. Each sense fills up bit by bit, and we make those bits smaller.
//
// How a shotgun stuns it: each hit fills a gauge, "stun damage", and when that is full the Alien falls over. The game has that already, but only a full hit
// from near by is enough. We keep the shotgun's own part out of the gauge, and fill it ourselves when the player's rules say so (stun.hpp).
#include "drydock.hpp"
#include "cling.hpp"
#include "detour.hpp"
#include "game_read.hpp"
#include "json.hpp"
#include "stun.hpp"
#include <algorithm>
#include <atomic>
#include <intrin.h>
#include <mutex>

namespace drydock {
namespace {
enum { Step, Feet, Sound, Search, Ambush, Draw, Notice, Match, Settle, Shot, kHooks };
struct Place { const char* what; uint32_t at; int take, call; const char* code; }; // take 0: only called, never changed
constexpr Place kPlace[] = { // Steam. If something else is at any of them, we leave the game alone
    {"character step", 0x3D2AD0, 6, 0, "56 8B F1 8A 46 0E 57 8B 7C 24 0C 3A 46 1A 74 3D 84 C0 0F 95 C0"},
    {"Alien footsteps", 0x3918E0, 6, 0, "55 8B EC 83 E4 F0 81 EC E4 00 00 00 53 56 8B F1 57 8B BE 84 01 00 00"},
    {"sound events", 0x456580, 6, 0, "55 8B EC 83 EC 48 89 4D F8 8B 09 80 B9 E5 00 00 00 00 56 57"},
    {"Alien attacks", 0x310D10, 8, 4, "56 8B F1 E8 ?? ?? ?? ?? 84 C0 75 0E 33 C0 89 46 08"},
    {"vent ambush", 0x00B8F0, 6, 0, "55 8B EC 83 E4 F0 64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25"},
    {"last animation step", 0x2A5040, 6, 0, "64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25 00 00 00 00 83 EC 30 53 56 8B F1 83 BE 00 03 00 00"},
    {"what is sensed", 0x329120, 6, 0, "64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25 00 00 00 00 83 EC 34 53 56 8B F1 8A 5E 72 84 DB"},
    {"which attacks fit", 0x2D5DC0, 9, 0, "55 8B E9 8B 95 C0 01 00 00 56 33 F6 39 72 08 76 56"},
    {"where bodies are put", 0x4031B0, 6, 0, "55 8B EC 83 E4 F0 81 EC D4 00 00 00 53 56 57 C7 44 24 10 00 00 00 00 B8"},
    {"a shot that hits", 0x3CDCF0, 6, 0, "55 8B EC 83 E4 F0 83 EC 64 53 56 8B 75 08 57 8B D9 8B 0D"},
    {"where a save is written", 0x1A2CED, 0, 0, "50 89 BC 24 60 01 00 00 E8 ?? ?? ?? ?? 8B F0 89 B4 24 58 01 00 00 83 FE 02"},
    {"where it is drawn", 0x2A5095, 0, 0, "6A 07 8B CE E8 ?? ?? ?? ?? 8D 86 D0 00 00 00 50 6A 07 6A 00"},
    {"ray", 0x3F9AD0, 0, 0, "64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25 00 00 00 00 56 8B F1 8B 06 57 C1 E8 1C"},
    {"ray's answer", 0x3EBA70, 0, 0, "8B 01 C1 E8 1C 50 8B 44 24 08 50 51 E8"},
    {"ray's state", 0x3EB960, 0, 0, "8B 01 C1 E8 1C 50 51 E8 ?? ?? ?? ?? 83 C4 08 C3"},
    {"ray's end", 0x3F2510, 0, 0, "56 8B F1 56 E8 ?? ?? ?? ?? 81 0E FF FF FF 00"},
    {"crouch", 0x3CAE20, 0, 0, "56 8B F1 80 BE 2E 3E 00 00 00 B1 01 74 08 88 8E 3A 3E 00 00"},
    {"stand", 0x3CAE90, 0, 0, "56 8B F1 8A 86 34 3E 00 00 C6 86 3A 3E 00 00 00 84 C0 74 06"},
    {"sensed message", 0x0AB520, 0, 0, "8B 54 24 04 8B C1 F3 0F 10 44 24 14 33 C9 89 48 04"},
    {"play a clip", 0x2579F0, 0, 0, "56 8B F1 8A 46 1A 8B 4E 04 88 46 1B E8 ?? ?? ?? ?? 85 C0 74 0E 0F B6 4E 1A"},
    {"a set of clips", 0x637360, 0, 0, "55 8B EC 83 EC 10 56 57 68 ?? ?? ?? ?? FF 15 ?? ?? ?? ?? 8B 7D 0C 8B 47 08 8B 0D"},
    {"a set is loaded", 0x007E40, 0, 0, "56 8B F1 8B 4E 18 85 C9 74 1A E8 F1 FF FF FF 84 C0 74 0D 83 7E 40 03"},
    {"a set's end", 0x00D770, 0, 0, "56 8B 71 04 85 F6 74 34 8D 46 04 83 C9 FF F0 0F C1 08 49 41 83 F9 01"},
    {"a clip is known", 0x636360, 0, 0, "55 8B EC 83 EC 08 56 57 68 ?? ?? ?? ?? 8B F9 E8 EC C3 9C FF 8B 4D 0C 8B 49 08"},
    {"a clip is loaded", 0x636970, 0, 0, "55 8B EC 83 EC 10 56 57 68 ?? ?? ?? ?? 8B F9 E8 DC BD 9C FF 8B 4D 0C 8B 49 08"},
    {"load a clip", 0x639060, 0, 0, "55 8B EC 83 EC 10 56 57 68 ?? ?? ?? ?? 8B F9 E8 EC 96 9C FF 8B 4D 0C 8B 49 08"},
    {"its flags", 0x385B10, 0, 0, "56 57 8B 7C 24 0C 8B F1 83 FF FF 74 37 53 8B 5C 24 14 38 9C 37 3C 42 00 00"},
    {"forget", 0x32F900, 0, 0, "8B 89 F4 00 00 00 6A 00 E8 ?? ?? ?? ?? C3"},
    {"sensed queue", 0x0E1C20, 0, 0, "6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 64 89 25 00 00 00 00 83 EC 3C 8B 44 24 4C 56"},
    {"not on its way out", 0x37A310, 0, 0, "66 C7 81 DB 02 00 00 00 00 C3"},
    {"in or out of the level", 0x38B140, 0, 0, "53 8B 5C 24 08 56 8B F1 8D 8E F0 03 00 00 88 9E DA 02 00 00 88 9E D9 02 00 00"},
    {"no more withdrawing", 0x3349D0, 0, 0, "56 8B F1 8B 4E 14 6A 00 6A 13 C6 46 19 00 E8 ?? ?? ?? ?? C7 06 00 00 00 00 C6 46 18 00 5E C3"},
    {"at home in the level", 0x3C0220, 0, 0, "64 A1 00 00 00 00 6A FF 68 ?? ?? ?? ?? 50 64 89 25 00 00 00 00 83 EC 1C 53 56 8B F1 33 DB 38 9E"},
    {"back into the world", 0x3ECCA0, 0, 0, "55 8B EC 83 E4 F0 83 EC 44 53 56 8B F1 8B 0E 57 81 C1 F0 03 00 00"},
    {"hurt", 0x3CC900, 0, 0, "56 8B F1 8B 46 64 80 78 1F 00 74 45 8B 16 8B 42 70 53 8B 5C 24 0C 57"},
    {"out of its reach", 0x38B330, 0, 0, "8B 09 8B 01 8B 50 1C 56 FF D2 8B F0 80 BE F4 2C 00 00 00 74 28"},
    {"idle", 0x25BDD0, 0, 0, "6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 64 89 25 00 00 00 00 83 EC 08 56 8B F1 8B 4E 04 8B 81"},
    {"scripts' lock", 0x51E1B0, 0, 0, "56 68 ?? ?? ?? ?? 8B F1 FF 15 ?? ?? ?? ?? 8B C6 5E C3"},
    {"scripts' unlock", 0x51E1D0, 0, 0, "68 ?? ?? ?? ?? FF 15 ?? ?? ?? ?? C3"},
    {"scripts' call", 0x5425A0, 0, 0, "55 8B EC 6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 83 EC 20 53 56 57 A1"},
};
constexpr uint32_t kCrouch = 0x3CAE20, kStand = 0x3CAE90, kMakeSensed = 0x0AB520, kPostSensed = 0x0E1C20, kDrawCall = 0x2A5099, kRay = 0x3F9AD0, kRayAnswer = 0x3EBA70, kRayState = 0x3EB960, kRayEnd = 0x3F2510,
    kPlayClip = 0x2579F0, kClipSet = 0x637360, kSetLoaded = 0x007E40, kSetEnd = 0x00D770, kClipKnown = 0x636360, kClipLoaded = 0x636970, kLoadClip = 0x639060, kSetFlag = 0x385B10, kForget = 0x32F900;
constexpr uint32_t kNotLeaving = 0x37A310, kSetBackstage = 0x38B140, kAtHome = 0x3C0220, kPutBack = 0x3ECCA0, kIdle = 0x25BDD0, kLock = 0x51E1B0, kUnlock = 0x51E1D0, kCallMethod = 0x5425A0, kHurt = 0x3CC900, kOutOfReach = 0x38B330, kSaveCall = 0x1A2CF5, kStayIn = 0x3349D0;
// In a character
constexpr uint32_t kCrouched = 0x2AF, kInside = 0x2B0, kEntering = 0x2B3, kInVent = 0x2B4, kBackstage = 0x2DA, kBackstageMove = 0x2DB, kAware = 0x318, kAction = 0x36C, kCanCrouch = 0x3E2E,
    kEntity = 0x54, kPosition = 0x70, kStance = 0x280, kHealth = 0x33C, kBehaviour = 0x33E0, kTree = 0x34D8, kSenses = 0x3BA8, kMotion = 0x42A8,
    kAnimation = 0x3F0, kDrawAt = 0x270, kDrawTurn = 0x280; // the last two in its animation part
constexpr int kOnFoot[] = {1, 46, 55, 56, 57, 59, 84, 88}; // the actions in which it may go down: idle, move, turn, stop, search, aware of a threat. Not in an attack or a leap
// The parts of its behaviour tree that need it on its feet: attack, shot at, facing a threat, stunned, breaking out, looking into a hiding place. A suspicion (11) or a search (7, 8) does not
constexpr int kFights[] = {2, 10, 12, 44, 45, 48, 49, 50, 56, 57, 58, 59, 60, 61, 62, 63};

constexpr int kPlaysClip = 18, kBreakOut = 9; // the action that plays any clip; the flag that makes it run to a vent

uint8_t* g_base = nullptr; const game::Build* g_build = nullptr;
void *g_before[kHooks], *g_where_before = nullptr, *g_save_before = nullptr;
std::atomic<const char*> g_problem{"The game has not started yet."}; // why there are no orders, or null

enum { AsAlways, WhileCrawling, Never }; // its footsteps
std::atomic_int g_feet{WhileCrawling}, g_sense{0}; // sense: 1 suspicious, 2 alerted, asked for and not done yet
std::atomic_bool g_rustle{false}, g_safe{false}, g_rise{true}, g_news{false}; // rise: its crawl ends when it attacks. rustle: its body is silent too while it crawls. safe: it cannot grab the player
enum { NoticesAll, OnlyHears, NoticesNothing }; // what others notice of the player. "Only hears": all but the two senses that see
constexpr int kSight = 0, kTorchLight = 6;
std::atomic_int g_notice{NoticesAll}; std::atomic<uint32_t> g_unnoticed{0}; std::atomic<DWORD> g_told_at{0}; // told: when we last said "you sense the player"
// Who is whose enemy: a number for each of nine groups, with a bit for each group that is its enemy. The game has the Alien leave androids alone.
constexpr uint32_t kGroups = 0x34, kOwner = 0x128; constexpr int kAlienGroup = 3; constexpr uint32_t kAndroidBit = 1u << 4; // groups: in the game's globals. owner: in the behaviour an attack search belongs to
constexpr int kAndroidTarget = 4, kNpcTarget = 5; // whom an attack is for. The Alien has some for the player (1) and for people (5), and none for androids
std::atomic_bool g_androids{false}, g_hunts{false}; std::atomic<uint32_t> g_fits{0}; void* g_changed = nullptr; // whether it is to be their enemy: for a test, and as the player's setting; how often an attack was looked for on one; the table with our bit in it (the game's thread only)
bool Hunts() { return g_androids || g_hunts; }
std::atomic<const void*> g_crawlers[4]; // those we made crawl
std::atomic_bool g_grabs{false}; // it has the player, or is about to: no other attack may come between
constexpr int kDamage = 3, kFlame = 5; // the senses from here to there are what it feels: damage, touch, flame. It never loses those
std::atomic_int g_aware{100}; std::atomic_bool g_by_itself{false}; // aware: how much an Alien that crawls still sees and hears, in percent. by itself: this crawl is its habit, no order
// The shotgun. Who was hit, and how many save stations were used, come from other places in the game and wait here for the next frame.
std::atomic_int g_stun_hits{stun::ByGame}; std::atomic<const void*> g_shot{nullptr}; std::atomic<uint32_t> g_saved{0};
constexpr uint32_t kMind = 0x34F0, kWithdraws = 0x18, kStunGauge = 0x4238, kFullAt = 0x18, kAmount = 0x68, kComesIn = 0x6C; constexpr int kStunned = 89; // whether it is on its way out of the level (0 no, 1 it has to, 2 it is): in a part of a part of a character. The gauge in a character; in it: what is full, what it holds, what is added next. The action in which it lies there
constexpr uint32_t kAmmo = 0x18, kHitWho = 0x24; constexpr int kShotgun[] = {4, 5, 9}; // in a hit: the ammo (shells, slugs, incendiary; DATA/WEAPON_INFO/AMMO/AMMOTYPES.BML). 11, which other people shoot, stays as it is
std::atomic<uint32_t> g_missed{0}; // what a crawling one did not notice
std::atomic<uint32_t> g_steps{0}, g_rustles{0}, g_again{0}, g_attacks{0}; // kept silent; stood up by the game and sent down again; attacks held back

struct Seen { bool there = false; float distance = -1, speed = 0; int aware = -1, action = -1, branch = -1; bool crouched = false, vent = false, backstage = false, moving_vent = false, can = false, ours = false; };
std::mutex g_mutex; // guards the rest
bool g_on = false, g_away = false; double g_seconds = 0, g_until = 0, g_now = 0, g_watch = 0, g_away_since = 0; // seconds: 0 until told. until: in the game's own time, 0 before it began. away: it is to be sent away. watch: until then the log says all it does
bool g_forget = false; double g_forget_until = 0; // each Alien that comes by until then forgets the player
struct { bool on = false; int chance = 50; double seconds = 20, next = 0; uint32_t downs = 0, stays = 0; } g_habit; // chance: in percent, each time it noticed something and slows down. next: not again before then. downs, stays: how often it did and did not
constexpr double kHabitRest = 20; constexpr float kSlow = 1.2f; // seconds until the next chance; metres a second
struct { float within = 0; DWORD at = 0; double until = 0; const void* told[4]{}; } g_noise; // a noise at the player, for each Alien that is so near
stun::Rules g_stun_rules; stun::State g_stun;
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

using game::IsAlien;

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
struct Cling { const void* who = nullptr; cling::Surface on; float much = 0; cling::V lift; } g_cling;
constexpr float kReach[] = {0, 8.5f, 3.0f}, kFrom[] = {0, 0.5f, 1.2f}; // floor, ceiling, wall: how far a ray looks, and from how high above the feet
constexpr uint32_t kNoRay = 0xFFFFFF; constexpr int kRayWaits = 1, kRayHit = 3, kSurfaces = 0x16; // the layer of the game's own rays for floors under feet
struct { bool up = false, told = false; int kind = cling::Floor; float part = 0, height = 0; double at = 0, found = 0, since = 0; cling::Surface on; uint32_t ray[2]{0xFFFFFF, 0xFFFFFF}; cling::V from[2], way[2]; } g_climb; // the game's thread only

struct alignas(16) RayQuery { float from[4], to[4]; uint32_t kind; float radius; uint32_t queue, layer; const void* ignore; uint32_t hits; const char* file; uint32_t line; float time; uint32_t more[3]; };
struct alignas(16) RayFound { float at[4], contact[4], offset[4], normal[4]; const void* body; bool fixed; int row; uint32_t material; float part; int state; uint32_t layer, more; };
static_assert(offsetof(RayQuery, time) == 0x40 && offsetof(RayFound, part) == 0x50);
bool Askable(cling::V p) { return std::fabs(p.x) <= 500 && std::fabs(p.y) <= 500 && std::fabs(p.z) <= 500; } // the game takes no ray from so far out
void Ask(uint32_t* ray, cling::V from, cling::V to, double now) {
    RayQuery q{{from.x, from.y, from.z}, {to.x, to.y, to.z}, 0, 0, 2, kSurfaces, nullptr, 1, "DryDock", 0, float(now)};
    Call<void>(kRay, ray, static_cast<const void*>(&q));
}

bool EndRays() { // true when none is left. One that still waits may be looked at right now, so it is ended later
    bool none = true;
    for (auto& h : g_climb.ray) if ((h & kNoRay) != kNoRay) { if (Call<int>(kRayState, &h) == kRayWaits) none = false; else { Call<void>(kRayEnd, &h); h |= kNoRay; } }
    return none;
}
void LetGo() { g_climb = {}; for (auto& h : g_climb.ray) h = kNoRay; std::scoped_lock _{g_cling_mutex}; g_cling = {}; } // another level: the game's rays are gone too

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
        const V to = c.from[i] + c.way[i] * reach; if (!Askable(feet)) return;
        Ask(&c.ray[i], c.from[i], to, now);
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

// ---- The jump up. Only the game's thread, and what the host asks for, both under g_mutex.
constexpr uint32_t Name(const char* s) { uint32_t h = 0x811C9DC5; for (; *s; s++) h = (h ^ uint32_t(uint8_t(*s))) * 0x1000193; return h; } // how the game's animations write a name
struct Named { uint32_t none[2]; uint32_t name; uint32_t more; };
constexpr Named kAlienClips{{}, Name("ALIEN"), 0}, kJumpUp{{}, Name("enter_ceiling_vent_3m"), 0}, kNoContext{{}, Name("none"), 0};
struct ClipOrder { // what the scripts' "play an animation" gives to the action
    uint32_t marker[2], safe[2], outside[2], exit[2]; float outside_time; uint32_t set, clip; int first, last, times; float speed, converge, blend, exertion, outside_length, exit_converge; void* tell; uint8_t flags[4];
};
static_assert(sizeof(ClipOrder) == 0x58 && offsetof(ClipOrder, set) == 0x24 && offsetof(ClipOrder, speed) == 0x38 && offsetof(ClipOrder, tell) == 0x50);
constexpr uint8_t kGravity = 0x08, kCollision = 0x10, kStays = 0x40, kNoIk = 0x08, kNoFootIk = 0x10; // the first three in flags[0], the others in flags[1]

enum { NoJump, Waits, Flies };
struct { int step = NoJump; bool asked = false, off = false; double since = 0, at = 0, seen = 0, seconds = 0; float high = 0; const void* who = nullptr; cling::Surface on; } g_jump;

enum { Missing, Loading, Ready };
int ClipIs(const Named& of, const Named& clip, bool& asked) { // the clips of the vents are read from the disk when a script wants one, so we ask for it as a script does. It then stays: about 40 KB
    void* set[2]{}; reinterpret_cast<void**(__cdecl*)(void**, const Named*)>(g_base + kClipSet)(set, &of);
    int is = Missing;
    if (set[0]) {
        if (!Call<bool>(kSetLoaded, set[0])) is = Loading;
        else if (Call<bool>(kClipKnown, set[0], &clip, &kNoContext)) {
            is = Call<bool>(kClipLoaded, set[0], &clip, &kNoContext) ? Ready : Loading;
            if (is == Loading && !asked) { asked = true; Call<bool>(kLoadClip, set[0], &clip, &kNoContext); Log("alien: asked the game to load a clip"); }
        }
    }
    Call<void>(kSetEnd, static_cast<void*>(set));
    return is;
}
bool PlayClip(uint8_t* c, const ClipOrder& o) { // in place of what it does. False: the game would not
    auto* action = At<uint8_t*>(c, kAction); Call<void>(kPlayClip, action, static_cast<const void*>(&o), 0);
    return At<uint8_t>(action, 0x1A) == kPlaysClip && !(At<uint8_t>(action, 8) & 6);
}
void OldWay(const char* why) { Log("alien: no jump: %s; it goes up the old way", why); g_jump.step = NoJump; g_where = cling::Ceiling; g_on = true; g_until = 0; g_seconds = g_jump.seconds; }

void Jump(uint8_t* c, Seen& s, double now, bool fights) {
    using namespace cling; auto& j = g_jump; auto& k = g_climb;
    if (j.step == NoJump) return;
    const bool elsewhere = s.vent || s.backstage || s.moving_vent;
    if (j.who != c) { if ((j.who && now - j.seen < 1) || elsewhere) return; if (j.step == Flies) { j.step = NoJump; EndRays(); LetGo(); return; } j.who = c; }
    j.seen = now; if (j.since <= 0) j.since = now;
    const V feet{At<float>(c, kPosition), At<float>(c, kPosition + 4), At<float>(c, kPosition + 8)};
    if (j.step == Waits) {
        const void* up; { std::scoped_lock _{g_cling_mutex}; up = g_cling.who; }
        if (up && k.part > 0) return OldWay("it is up already");
        if (now - j.since > 10) return OldWay(k.found > 0 && now - k.found < 1 && -k.on.far_ - feet.y >= kLow && -k.on.far_ - feet.y <= kHigh ? "it had no chance in ten seconds" : "no ceiling it can reach in ten seconds");
        if (elsewhere || (k.kind != Ceiling && !EndRays())) return;
        if (k.kind != Ceiling) { k.kind = Ceiling; k.found = 0; k.on = {}; k.part = 0; k.up = false; }
        Rays(feet, {1, 0, 0}, Ceiling, now); k.at = now;
        const int clip = ClipIs(kAlienClips, kJumpUp, g_jump.asked); if (clip == Missing) return OldWay("the game does not have the clip");
        const float high = -k.on.far_ - feet.y;
        if (fights || !s.can || clip != Ready || k.found <= 0 || now - k.found > 0.5 || high < kLow || high > kHigh || std::find(std::begin(kOnFoot), std::end(kOnFoot), s.action) == std::end(kOnFoot)) return;
        ClipOrder o{}; o.set = kAlienClips.name; o.clip = kJumpUp.name; o.last = int(std::ceil(LeapEnds(high))); o.times = 1; o.speed = 1; o.blend = 0.15f; o.outside_length = -1; o.flags[0] = kGravity | kCollision | kStays; o.flags[1] = kNoIk | kNoFootIk;
        const int was = s.action; if (!PlayClip(c, o)) return OldWay("the game did not play the clip");
        s.action = kPlaysClip;
        g_on = false; j.step = Flies; j.at = now; j.high = high; j.on = k.on; j.off = false;
        Log("alien: jumps to the ceiling, %.1f m up (action %d before)", high, was);
    }
    const float frame = float(now - j.at) * kFrames, end = LeapEnds(j.high);
    if (elsewhere || (frame < kLeaves && s.action != kPlaysClip)) { Log("alien: its jump was called off (action %d)", s.action); j.step = NoJump; EndRays(); std::scoped_lock _{g_cling_mutex}; g_cling = {}; return; }
    Rays(feet, {1, 0, 0}, Ceiling, now); k.at = now;
    if (frame > end - 3 && !j.off && !g_on && !s.ours) { // it lands on all fours
        g_where = Ceiling; g_on = true; g_seconds = j.seconds; g_until = g_seconds > 0 ? now + g_seconds : 0; g_again = 0;
        if (!s.crouched) Call<void>(kCrouch, c);
        Remember(c, true); s.ours = true; s.crouched = At<uint8_t>(c, kCrouched) != 0;
    }
    if (frame >= end) { // from here on it crawls there as always
        j.step = NoJump; k.part = 1; k.up = true; k.height = j.high; k.told = true; k.found = now; k.on = j.on; Log("alien: is on the ceiling (action %d)", s.action);
        std::scoped_lock _{g_cling_mutex}; g_cling = {c, k.on, 1}; return;
    }
    const Leaping l = LeapAt(frame, j.high); std::scoped_lock _{g_cling_mutex}; g_cling = {c, j.on, l.much, l.lift};
}

// ---- Bringing the Alien to the player. If the level has none yet, its scripts are asked for the one they have. All under g_mutex.
constexpr uint32_t kFacing = 0x174, kBody = 0x60, kBodies = 0x1307A48, kBodySize = 0xB0, kBodyReady = 0xA8; constexpr int kMostBodies = 18; // facing: ahead is (sin, 0, cos). The bodies: one for each character, which is the first thing in it
enum { NotAsked, Wanted, Searches, Comes, Moves, Stays }; // wanted: no Alien yet. searches: for a free place. comes: back into the level. moves: to that place. stays: it is there, but one that was hidden may go straight back out of the level
struct { int step = NotAsked, way = 0; bool down = false, floor = false; DWORD since = 0; double began = 0, asked = 0; const void* who = nullptr; uint32_t ray = kNoRay; cling::V from, to, spot; int tried = 0, again = 0; double until = 0; const void* asked_of[24]{}; double left = 0; } g_bring;
char g_said[120] = ""; // the last word about it, for the page
constexpr float kWays[] = {0, 0.6f, -0.6f, 1.2f, -1.2f, 2.1f, -2.1f, 3.1416f}, kAhead = 6, kRoomBehind = 1.2f, kNearest = 2.5f, kChest = 1; // it is to stand 6 m ahead, or nearer, or more to a side

bool EndBringRay() { auto& h = g_bring.ray; if ((h & kNoRay) == kNoRay) return true; if (Call<int>(kRayState, &h) == kRayWaits) return false; Call<void>(kRayEnd, &h); h |= kNoRay; return true; }
void SayBring(const char* text) { strcpy_s(g_said, text); Log("alien: %s", text); g_news = true; }
void EndBring(const char* text) { g_bring.step = NotAsked; if (text) SayBring(text); }

void FindPlace(const uint8_t* player, double now) { // each frame, for the player: first ahead at the height of the chest, then down to the floor
    auto& b = g_bring; if (b.step != Searches) return;
    const cling::V feet{At<float>(const_cast<uint8_t*>(player), kPosition), At<float>(const_cast<uint8_t*>(player), kPosition + 4), At<float>(const_cast<uint8_t*>(player), kPosition + 8)};
    if ((b.ray & kNoRay) != kNoRay) {
        const int state = Call<int>(kRayState, &b.ray); if (state == kRayWaits) return;
        RayFound f{}; const bool hit = state == kRayHit && Call<bool>(kRayAnswer, &b.ray, static_cast<void*>(&f)) && f.part >= 0 && f.part <= 1;
        EndBringRay();
        const cling::V met = b.from + (b.to - b.from) * (hit ? f.part : 1);
        if (!b.down) {
            const float room = cling::Length(met - b.from) - (hit ? kRoomBehind : 0), far_ = std::min(kAhead, room);
            if (far_ < kNearest) b.way++; else { b.spot = b.from + cling::Unit(b.to - b.from, {0, 0, 1}) * far_; b.down = true; }
        } else {
            b.down = false;
            if (hit && std::fabs(met.y - feet.y) < 1.3f) { b.spot = met; b.step = Comes; return; }
            b.way++;
        }
    }
    if (b.way >= int(std::size(kWays))) return EndBring("no room for it around you: try a more open place");
    if (!Askable(feet)) return EndBring("not here: too far out for the game's rays");
    if (b.down) { b.from = b.spot; b.to = b.spot - cling::V{0, 2.6f, 0}; }
    else { const float yaw = At<float>(const_cast<uint8_t*>(player), kFacing) + kWays[b.way]; b.from = {feet.x, feet.y + kChest, feet.z}; b.to = b.from + cling::V{std::sin(yaw), 0, std::cos(yaw)} * (kAhead + kRoomBehind); }
    Ask(&b.ray, b.from, b.to, now);
}

void Bring(uint8_t* c, const Seen& s) { // each frame, for each Alien
    auto& b = g_bring; if (b.step == NotAsked) return;
    if (b.step == Wanted) { b.who = c; b.way = 0; b.down = false; b.step = Searches; b.since = GetTickCount(); return; }
    if (b.who == c && b.step == Stays) {
        if (g_now >= b.until) return EndBring(s.backstage ? "it went back out of the level: try again" : nullptr);
        if (!s.backstage) return;
        if (b.again && g_now - b.left < 0.15) return; // not in each frame
        b.again++; b.left = g_now;
        b.step = Comes; b.since = GetTickCount();
    }
    if (b.who != c || b.step != Comes) return;
    if (!s.backstage && std::find(std::begin(kOnFoot), std::end(kOnFoot), s.action) == std::end(kOnFoot) && !s.vent && GetTickCount() - b.since < 5000) return; // not in the middle of a leap or an attack
    if (s.action == kPlaysClip && !s.backstage) return EndBring("it is in a scene of the level: try again later");
    auto* mind = At<uint8_t*>(c, kMind); auto* out = mind ? At<uint8_t*>(mind, kWithdraws) : nullptr; const int leaves = out ? At<int>(out, 0) : -1;
    if (out) Call<void>(kStayIn, out); // or its behaviour takes it straight back out. The level's scripts end a withdrawal with it
    Call<void>(kNotLeaving, c);
    if (s.backstage) { // what the game does when it loads a save in which it is there
        Call<void>(kSetBackstage, c, 0);
        void* walks = (*reinterpret_cast<void*(__fastcall***)(void*)>(c))[7](c); if (walks) Call<void>(kAtHome, walks);
    }
    if (s.crouched && !s.ours) Call<void>(kStand, c);
    Log("alien: comes to the player (action %d, branch %d, withdraws %d, %.0f m away%s)", s.action, s.branch, leaves, s.distance, s.backstage ? ", from out of the level" : s.vent ? ", from a vent" : "");
    b.step = Moves; b.since = GetTickCount();
}

bool PutThere(uint8_t* c, const cling::V& spot) { // as the game puts back who fell out of the world. False: its body is not ready
    __try {
        const int body = At<int>(c, kBody); if (body < 0 || body >= kMostBodies) return false;
        uint8_t* b = g_base + kBodies + body * kBodySize; if (At<uint8_t*>(b, 0) != c || !b[kBodyReady]) return false;
        alignas(16) const float at[4] = {spot.x, spot.y + 0.05f, spot.z, 0};
        Call<void>(kPutBack, b, static_cast<const float*>(at));
        if (auto* action = At<uint8_t*>(c, kAction)) Call<void>(kIdle, action);
        return true;
    } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}

// A level's scripts are a tree of things. Each kind of part (a composite) has a list of where it is used, and each of those has its things.
constexpr uint32_t kScripts = 0x134EF40, kPack = 0x134EF44, kReady = 0x105, kEnds = 0x106, kParts = 0x18, kUses = 0x64, kThings = 0x2C, kCount = 0x08, kList = 0x0C, kThing = 0x0C;
constexpr uint32_t kCharacterThing = 0xDD08D8, kPartThing = 0xFE1D2C, kStage = 0xF0, kSpawn = 0x38BD237A; constexpr int kIsHere = 3; // what the two kinds of thing begin with; how far a character thing is: 0 waits for room, 1 begins, 2 loads, 3 is in the level, 4 dead, 5 taken out, 6 not yet
struct Waiting { void* record = nullptr; const void* thing = nullptr; bool active = false; int stage = -1; };

void CharacterIn(uint8_t* record, int deep, Waiting& out) {
    auto* thing = record ? At<uint8_t*>(record, kThing) : nullptr; if (!thing || out.record) return;
    const auto kind = uint32_t(At<uintptr_t>(thing, 0) - uintptr_t(g_base));
    if (kind == kCharacterThing) { out = {record, thing, (At<uint32_t>(thing, 4) & 1) != 0, At<int>(thing, kStage)}; return; }
    if (kind != kPartThing || deep <= 0) return;
    auto* things = At<uint8_t*>(thing, kThings); if (!things) return;
    auto** list = At<uint8_t**>(things, kList); const uint32_t n = At<uint32_t>(things, kCount); if (!list || n > 5000) return;
    for (uint32_t i = 0; i < n && !out.record; i++) CharacterIn(list[i], deep - 1, out);
}
int AliensInScripts(Waiting* out, int most) {
    int found = 0;
    __try {
        auto* scripts = At<uint8_t*>(g_base, kScripts); auto* pack = At<uint8_t*>(g_base, kPack); if (!scripts || !pack || !scripts[kReady] || scripts[kEnds]) return 0;
        const uint32_t at = At<uint32_t>(scripts, kParts), n = At<uint32_t>(scripts, kParts + 4); if (at == ~0u || n > 20000) return 0;
        const auto* parts = reinterpret_cast<const uint32_t*>(pack + at * 4);
        for (uint32_t i = 0; i < n && found < most; i++) {
            if (parts[i] == ~0u) continue;
            uint8_t* part = pack + parts[i] * 4; const char* name = At<const char*>(part, 0); const char* last = name ? strrchr(name, '\\') : nullptr;
            if (!last || _stricmp(last, "\\XENOMORPH_NPC")) continue;
            auto* uses = At<uint8_t*>(part, kUses); if (!uses) continue;
            auto** list = At<uint8_t**>(uses, kList); const uint32_t many = At<uint32_t>(uses, kCount); if (!list || many > 5000) continue;
            for (uint32_t u = 0; u < many && found < most; u++) { Waiting w; CharacterIn(list[u], 3, w); if (w.record) out[found++] = w; }
        }
    } __except (EXCEPTION_EXECUTE_HANDLER) {}
    return found;
}
bool AskForSpawn(void* record) { // the scripts' own "spawn", as another thing of the level would call it
    uint8_t lock[8]{}; alignas(8) uint8_t caller[0x40]{}; void* to = record; const uint32_t method = kSpawn; bool done = false;
    Call<void>(kLock, static_cast<void*>(lock));
    __try { At<void*>(caller, 0x24) = record; Call<void>(kCallMethod, static_cast<void*>(caller), static_cast<void*>(&to), static_cast<const void*>(&method), 0u); done = true; } __except (EXCEPTION_EXECUTE_HANDLER) {}
    Call<void>(kUnlock, static_cast<void*>(lock));
    return done;
}
void WakeOne() { // no Alien has come by for a second, so there is none
    auto& b = g_bring; const double now = At<double>(g_base, g_build->clock); // the game's own time, which stands still in a menu
    if (b.began <= 0 || now < b.began) { b.began = now; b.asked = 0; return; }
    if (now - b.began < 1 || (b.asked > 0 && now - b.asked < 8)) return;
    static Waiting all[64]; const int n = AliensInScripts(all, 64); const Waiting* best = nullptr; int here = 0;
    for (int i = 0; i < n; i++) {
        bool before = false; for (int k = 0; k < b.tried; k++) before |= b.asked_of[k] == all[i].thing;
        here += all[i].stage == kIsHere; if (before || all[i].stage == kIsHere) continue;
        if (!best || (all[i].active && !best->active)) best = &all[i];
    }
    if (!b.tried && !here) Log("alien: none here; the level's scripts have %d", n);
    if (!n) return EndBring("this level has no Alien at all");
    if (here && !b.tried) { if (now - b.began > 5) EndBring("it is in the level, but does not answer: try again"); return; }
    if (!best || !best->active || b.tried >= int(std::size(b.asked_of))) return EndBring(b.tried ? "the level's Alien did not come when asked" : "the level has an Alien, but not in this part of the mission");
    b.asked_of[b.tried++] = best->thing; b.asked = now;
    const bool called = AskForSpawn(best->record); Log("alien: asked the level for one (stage %d): %s", best->stage, called ? "called" : "failed");
    if (b.tried == 1) SayBring("no Alien here yet: asked the level for one");
}

// What the level scripts' own "fake sense" does: it hears the player move, at the place where the player is.
void Sense(uint8_t* alien, const uint8_t* player, int how) {
    alignas(16) uint8_t message[0x40]{};
    const float time = float(At<double>(g_base, g_build->clock)), step = float(At<double>(g_base, g_build->clock + 0x18));
    auto* p = const_cast<uint8_t*>(player);
    Call<void>(kMakeSensed, message, 11, At<uint32_t>(p, kEntity), At<uint32_t>(p, kEntity + 4), static_cast<const float*>(&At<float>(p, kPosition)), 1.0f, 0, how, time, step);
    Call<void>(kPostSensed, alien + kSenses, static_cast<const void*>(message), 0);
}

// ---- The grab from the ceiling. Only the game's thread, and what the host asks for, both under g_mutex; g_drawn is for the thread that draws.
constexpr Named kPlayerClips{{}, Name("1ST_PERSON"), 0}, kGrab[] = {{{}, Name("kill_fp_vent_kill_trap_001"), 0}, {{}, Name("kill_fp_vent_kill_trap_002"), 0}};
constexpr uint8_t kNoLayers = 0x20, kLeadsView = 0x40; // in flags[1]
constexpr int kGrabbed = 79, kDeadly = 10000, kHurtKind = 0x16; // what the player does when it has them; more health than anybody has; the kind of damage OpenCAGE's own button does
constexpr float kBeneath = 1.6f, kNearby = 4, kSameFloor = 0.8f; // metres, from its place to the player's: by itself, when asked to, and up or down
constexpr double kGrabRest = 15; // seconds until the next one by itself
enum { NoGrab, Watches, Crosses, Holds, Leaves }; // looks for its chance; crawls over the player, who looks up; has the player; is on its way up again
struct { bool on = false, spare = false, lives = false, told = false, asked[2][2]{}; int step = NoGrab, way = 0; uint32_t count = 0; double since = 0, at = 0, seen = 0, next = 0; float high = 0, end = 0; const void* who = nullptr; cling::Spot over; } g_grab; // spare: the player is to live. lives: and does, this time. told: a button asked
struct { const void* who = nullptr; int way = 0; float frame = 0, high = 0; cling::Spot over; } g_drawn; // under g_cling_mutex

void NoMoreGrab() { g_grab.step = NoGrab; g_grab.who = nullptr; g_grab.told = g_grabs = false; std::scoped_lock _{g_cling_mutex}; g_drawn = {}; }
void EndGrab(const char* text) { NoMoreGrab(); g_grab.next = g_now + kGrabRest; if (text) SayBring(text); }
const char* CannotBeGrabbed(uint8_t* player) { // or null
    auto* action = At<uint8_t*>(player, kAction); if (!action) return "you are nowhere yet";
    const int does = At<uint8_t>(action, 0x1A);
    if (!At<uint16_t>(player, kHealth)) return "you are dead";
    if (does == kPlaysClip || does == kGrabbed || (At<uint16_t>(action, 0x30) & 6)) return "you are in a scene"; // the last as the game's own vents ask it
    if (At<uint8_t>(player, kInside) || At<uint8_t>(player, kInVent) || Call<bool>(kOutOfReach, player + kStance)) return "you are inside something";
    return nullptr;
}
void Grab(uint8_t* c, uint8_t* player, const Seen& s, double now) { // each frame, for each Alien
    using namespace cling; auto& g = g_grab; const auto place = [](uint8_t* who) { return V{At<float>(who, kPosition), At<float>(who, kPosition + 4), At<float>(who, kPosition + 8)}; };
    if (g.step <= Watches) {
        if (g.step == NoGrab && (!g.on || g_safe || now < g.next)) return;
        if (g.told && now - g.since > 5) return EndGrab(g_climb.part >= 1 ? "no grab: you are not beneath it" : "no grab: it is not on the ceiling");
        const void* up; { std::scoped_lock _{g_cling_mutex}; up = g_cling.who; }
        if (!player || up != c || !s.ours || s.vent || s.backstage || s.moving_vent || g_climb.kind != Ceiling || g_climb.part < 1 || !g_climb.up || g_jump.step != NoJump) return;
        int ready = Ready; const int way = int(g.count % 2); // one after the other
        for (int i = 0; i < 2; i++) ready = std::min(ready, ClipIs(i ? kPlayerClips : kAlienClips, kGrab[way], g.asked[way][i]));
        if (ready == Missing) { g.on = false; return EndGrab("no grab: the game does not have its clips"); }
        const V feet = place(player), to = feet - place(c); const float beside = std::sqrt(to.x * to.x + to.z * to.z), high = -g_climb.on.far_ - feet.y;
        if (ready != Ready || beside > (g.told ? kNearby : kBeneath) || std::fabs(to.y) > kSameFloor || high < kGrabLow || high > kHigh || std::find(std::begin(kOnFoot), std::end(kOnFoot), s.action) == std::end(kOnFoot)) return;
        if (const char* why = CannotBeGrabbed(player)) { if (g.told) { char text[64]; snprintf(text, sizeof(text), "no grab: %s", why); EndGrab(text); } return; }
        const Way& w = kGrabs[way]; const float yaw = At<float>(player, kFacing); g.end = GrabEnds(w, high); g.lives = g.spare || g_safe;
        ClipOrder o{}; o.set = kPlayerClips.name; o.clip = kGrab[way].name; o.last = std::min(int(g.end) + (g.lives ? 0 : 10), int(w.frames) - 1); o.times = 1; o.speed = 1; o.blend = 1; o.outside_length = -1; o.flags[1] = kNoIk | kNoLayers | kLeadsView; // as the vent does it
        if (!PlayClip(player, o)) return EndGrab("no grab: the game did not play the clip");
        g.step = Crosses; g.who = c; g.way = way; g.at = now; g.high = high; g.over = {feet, {0, std::sin(yaw / 2), 0, std::cos(yaw / 2)}}; g.count++; g_grabs = true; HoldScores();
        Log("alien: grabs the player from the ceiling, way %d: %.1f m beside, %.1f m up, until frame %.0f", way + 1, beside, high, g.end);
    }
    if (g.who != c) return;
    g.seen = now; const Way& w = kGrabs[g.way]; const float frame = float(now - g.at) * kFrames; const auto does = [](uint8_t* who) { return int(At<uint8_t>(At<uint8_t*>(who, kAction), 0x1A)); };
    if (s.vent || s.backstage || !player) return EndGrab("the grab was called off: it is gone");
    if (g.step != Leaves && does(player) != kPlaysClip) return EndGrab(g.lives && frame >= g.end - 2 ? "it had you, and let go" : "the grab was called off: something else happened to you");
    if (g.step == Crosses && frame >= w.drop) {
        ClipOrder o{}; o.set = kAlienClips.name; o.clip = kGrab[g.way].name; o.first = int(w.drop); o.last = g.lives ? int(g.end) : int(w.frames) - 1; o.times = 1; o.speed = 1; o.outside_length = -1; o.flags[1] = kNoIk | kNoLayers;
        if (!PlayClip(c, o)) { Call<void>(kIdle, At<uint8_t*>(player, kAction)); return EndGrab("the grab was called off: the game did not play its clip"); }
        g.step = Holds;
    }
    if (g.step == Holds && frame >= g.end && !g.lives) {
        Call<void>(kHurt, player, kDeadly, static_cast<const void*>(c), 0, 0, 1, 0, kHurtKind, 0, 0); g.step = Leaves; SayBring("it got you"); Log("alien: the player's health is %u now", At<uint16_t>(player, kHealth));
    }
    if (g.step == Leaves && (does(c) != kPlaysClip || frame >= w.frames)) return EndGrab(nullptr);
    std::scoped_lock _{g_cling_mutex}; g_drawn = {c, g.way, frame, g.high, g.over};
}

void Noise(uint8_t* c, const uint8_t* player, const Seen& s, double now) { // each Alien hears it once
    auto& n = g_noise; if (n.within <= 0) return;
    if (GetTickCount() - n.at > 1000) { n = {}; return; } // there was none to hear it
    if (n.until <= 0) n.until = now + 0.2; else if (now > n.until || now < n.until - 1) { n = {}; return; }
    for (auto& t : n.told) { if (t == c) return; if (t) continue; t = c; if (player && !s.backstage && s.distance >= 0 && s.distance <= n.within) { Sense(c, player, 1); Log("alien: hears the player's X-ray, %.0f m away", s.distance); } return; }
}

// Whether a hit stuns it, and for how long.
void Stun(uint8_t* c, const Seen& s, double now) {
    if (g_saved.exchange(0)) { if (g_stun_rules.saves && !g_stun.ready) Log("alien: a save station was used: a shotgun can stun it again"); g_stun.Saved(); }
    static const void* who = nullptr; static double at = 0; const bool hit = g_shot == c; if (hit) g_shot = nullptr;
    if (g_stun.Busy() && who != c) { if (now - at < 1) return; g_stun.Gone(); } // it is about another one, one at a time; or that one is gone
    const bool busy = g_stun.Busy();
    auto* gauge = At<uint8_t*>(c, kStunGauge); if (!gauge || (!hit && !busy)) return;
    const bool stunned = s.action == kStunned; float &in = At<float>(gauge, kComesIn), has = At<float>(gauge, kAmount);
    if (hit) {
        HoldScores(); const bool can = !s.vent && !s.backstage && !s.moving_vent && !g_grabs && s.action != kPlaysClip && s.action > 0;
        const bool counts = g_stun.Hit(g_stun_rules, now, can, stunned); if (counts) who = c;
        Log("alien: hit by the shotgun (action %d, branch %d, %.0f m): %s", s.action, s.branch, s.distance, counts ? "stuns it" : g_stun_rules.hits == stun::NoHit ? "no stun, as set" : g_stun.waits || g_stun.runs || stunned ? "it is stunned already" : !can ? "not now" : "no stun left until a save station is used");
    }
    at = now; const bool ran = g_stun.runs, waited = g_stun.waits; const int what = g_stun.Step(g_stun_rules, now, stunned);
    if (what == stun::Fill) in = std::max(0.0f, At<float>(gauge, kFullAt) - has) + 1;
    else if (what == stun::Drain || what == stun::End) in = -has;
    if (what == stun::End && stunned) At<uint8_t>(At<uint8_t*>(c, kAction), 8) |= 6; // as the game's own way to end it does
    if (ran != g_stun.runs) Log("alien: %s (action %d, branch %d)", g_stun.runs ? "is stunned" : "is no longer stunned", s.action, s.branch); else if (waited && what == stun::Drain) Log("alien: could not be stunned (action %d, branch %d); it still has one to come", s.action, s.branch);
}

void Habit(const Seen& s, double now, bool fights) { // may set off a crawl
    auto& h = g_habit; if (!h.on || g_on || g_jump.step != NoJump || fights || s.ours || s.crouched || !s.can || s.vent || s.backstage || s.moving_vent) return;
    if (h.next > now + 3600) h.next = 0;
    const bool noticed = s.aware == 1 || s.aware == 2 || s.branch == 11 || s.branch == 7 || s.branch == 8; // it creeps or stalks, answers a suspicion, or searches
    if (now < h.next || !noticed || s.speed > kSlow || std::find(std::begin(kOnFoot), std::end(kOnFoot), s.action) == std::end(kOnFoot)) return;
    h.next = now + kHabitRest;
    static uint32_t dice = GetTickCount() | 1; dice ^= dice << 13; dice ^= dice >> 17; dice ^= dice << 5;
    if (int(dice % 100) >= h.chance) { h.stays++; Log("alien: noticed something and stays on its feet (%d%%)", h.chance); return; }
    h.downs++; g_on = g_by_itself = true; g_seconds = h.seconds; g_until = 0; g_steps = g_rustles = g_again = 0; HoldScores();
}

void Orders(uint8_t* c) { // for each Alien, each frame, on the game's thread
    const uint8_t* player = Player(); Seen s;
    if (!Look(c, player, s)) return;
    const double now = At<double>(g_base, g_build->clock);
    std::scoped_lock _{g_mutex};
    if (now < g_now) { g_until = 0; for (auto& p : g_crawlers) p = nullptr; LetGo(); g_jump = {}; NoMoreGrab(); g_grab.next = 0; for (auto& a : g_grab.asked) a[0] = a[1] = false; g_habit.next = 0; g_noise = {}; g_stun.Again(); g_shot = nullptr; g_saved = 0; if (g_by_itself) g_on = false; if (g_bring.step) EndBring(g_bring.step == Stays ? nullptr : "a load ended it"); g_bring.ray = kNoRay; g_watch = g_away_since = g_forget_until = 0; } // another level, or a save was loaded: its characters are new
    g_now = now;
    if (g_grabs && g_until) g_until = std::max(g_until, now + 1); // it does not stand up in the middle
    if (g_on && g_until && now >= g_until) { g_on = false; Log("alien: its time is up"); }
    if (g_forget) { g_forget = false; g_forget_until = now + 0.1; }
    if (now < g_forget_until && Ptr(c, kBehaviour + 0xF4)) Call<void>(kForget, c + kBehaviour);
    s.ours = Crawls(c);
    static int branch = -1, action = -1; const bool watch = now < g_watch, tell = s.ours || watch || Hunts();
    if (tell && (s.branch != branch || (watch && s.action != action))) Log("alien: now in branch %d (action %d, awareness %d, %.0f m)%s", s.branch, s.action, s.aware, s.distance, s.vent ? ", in a vent" : s.backstage ? ", out of the level" : "");
    branch = s.branch; action = s.action;
    const bool fights = g_rise && !g_grabs && std::find(std::begin(kFights), std::end(kFights), s.branch) != std::end(kFights);
    if (g_on && s.ours && fights) { g_on = false; Log("alien: it attacks or defends itself, so its crawl ends"); }
    if (g_away && (s.vent || s.backstage)) { if (g_away_since <= 0) g_away_since = now; if (now - g_away_since > 1) { g_away = false; Log("alien: is away already"); } } // or there is another one
    else if (g_away) { g_away = false; g_watch = now + 40; Call<void>(kSetFlag, c, kBreakOut, 1); Log("alien: sent away (action %d, branch %d, %.0f m)", s.action, s.branch, s.distance); }
    Bring(c, s);
    Jump(c, s, now, std::find(std::begin(kFights), std::end(kFights), s.branch) != std::end(kFights));
    Habit(s, now, std::find(std::begin(kFights), std::end(kFights), s.branch) != std::end(kFights));
    if (g_by_itself && s.ours && (s.vent || s.backstage)) g_on = false;
    if (s.vent) { if (s.ours) Remember(c, false); s.ours = false; } // the game makes it crawl there, and stand when it comes out
    const bool elsewhere = s.vent || s.backstage || s.moving_vent;
    if (g_on && !fights && !elsewhere && !s.crouched && s.can && std::find(std::begin(kOnFoot), std::end(kOnFoot), s.action) != std::end(kOnFoot)) {
        if (s.ours) g_again++; else Log("alien: crawls%s (action %d, branch %d, awareness %d)", g_by_itself ? " by itself" : "", s.action, s.branch, s.aware);
        Call<void>(kCrouch, c); Remember(c, true); s.ours = true;
        if (!g_until && g_seconds > 0) g_until = now + g_seconds;
        s.crouched = At<uint8_t>(c, kCrouched) != 0;
    } else if (!g_on && s.ours && !s.moving_vent) {
        if (s.crouched) Call<void>(kStand, c);
        Remember(c, false); s.ours = false; s.crouched = At<uint8_t>(c, kCrouched) != 0;
        Log("alien: stands up (action %d; sent down again %u times, footsteps kept silent %u)", s.action, g_again.load(), g_steps.load());
    }
    if (!g_on && g_by_itself.exchange(false)) g_habit.next = now + kHabitRest;
    if (g_jump.step == NoJump) Climb(c, s, now);
    Grab(c, const_cast<uint8_t*>(player), s, now);
    Noise(c, player, s, now);
    Stun(c, s, now);
    if (player) if (const int how = g_sense.exchange(0)) { g_told_at = GetTickCount() & ~1u; Sense(c, player, how); Log("alien: told that it senses the player (%d)", how); }
    const DWORD ms = GetTickCount();
    if (g_seen_who == c || !g_seen.there || s.distance < g_seen.distance || ms - g_seen_at > 500) { g_seen = s; g_seen_who = c; g_seen_at = ms; }
}

void Enemies() { // each frame, for the level's scripts and a load can put the table back
    if (!Hunts() && !g_changed) return;
    __try {
        auto* groups = At<uint32_t*>(At<uint8_t*>(g_base, g_build->globals), kGroups); if (!groups) return;
        uint32_t& alien = groups[kAlienGroup];
        if (!Hunts()) { if (g_changed == groups) alien &= ~kAndroidBit; g_changed = nullptr; Log("alien: it leaves androids alone again; attacks on them were looked for %u times", g_fits.load()); }
        else if (!(alien & kAndroidBit)) { alien |= kAndroidBit; Log("alien: androids are its enemies%s", g_changed ? ", again: the game had put that back" : ""); g_changed = groups; }
    } __except (EXCEPTION_EXECUTE_HANDLER) {}
}

void __fastcall OurStep(void* self, void* edx, uint8_t* c) {
    Enemies();
    if (c && IsAlien(c)) Orders(c);
    else if (c && c == Player()) { std::scoped_lock _{g_mutex}; FindPlace(c, At<double>(g_base, g_build->clock)); if (g_bring.step == NotAsked) EndBringRay(); if (g_grab.step == Watches && At<double>(g_base, g_build->clock) - g_grab.since > 6) EndGrab("no grab: no Alien here"); else if (g_grab.step > Watches && At<double>(g_base, g_build->clock) - g_grab.seen > 1) EndGrab("the grab was called off: it is gone"); }
    reinterpret_cast<void(__fastcall*)(void*, void*, uint8_t*)>(g_before[Step])(self, edx, c);
}

// Each shot that hits a character. The game adds the shotgun's part to the gauge in here; when the player has rules for that, it comes out again.
void __fastcall OurShot(uint8_t* self, void* edx, const uint8_t* hit) {
    float* in = nullptr; float before = 0; uint8_t* who = nullptr;
    if (g_stun_hits != stun::ByGame) __try {
        who = At<uint8_t*>(self, kHitWho); const int ammo = game::detail::At<uint16_t>(hit, kAmmo);
        if (who && IsAlien(who) && std::find(std::begin(kShotgun), std::end(kShotgun), ammo) != std::end(kShotgun)) if (auto* gauge = At<uint8_t*>(who, kStunGauge)) { in = &At<float>(gauge, kComesIn); before = *in; }
    } __except (EXCEPTION_EXECUTE_HANDLER) { in = nullptr; }
    reinterpret_cast<void(__fastcall*)(void*, void*, const void*)>(g_before[Shot])(self, edx, hit);
    if (in) { *in = before; g_shot = who; }
}
int __fastcall OurSaveKind(void* self, void* edx, void* checkpoint) { // a save is written: of which kind is its checkpoint? 1 are the stations, and only they
    const int kind = reinterpret_cast<int(__fastcall*)(void*, void*, void*)>(g_save_before)(self, edx, checkpoint);
    if (kind == 1) g_saved++;
    return kind;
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
            const bool silent = (g_rustle || g_by_itself) && (!strncmp(name, "play_alien_foley", 16) || !strncmp(name, "play_alien_tail", 15) || !strncmp(name, "play_alien_footstep_anim_turn", 29));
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
    if (!g_safe && !g_grabs) return;
    if (const void* player = Player(); player && Forget(self, player)) HeldBack();
}
void __fastcall OurAmbush(void* self, void* edx, const void* vent, void* victim) {
    if ((g_safe || g_grabs) && victim && victim == Player()) { HeldBack(); return; }
    reinterpret_cast<void(__fastcall*)(void*, void*, const void*, void*)>(g_before[Ambush])(self, edx, vent, victim);
}

// Which of its attacks fit a target: on which side it is, how it stands and what it is. For an android, the Alien takes those it has for people.
const uint8_t* Owner(const uint8_t* attacks) { __try { return Ptr(Ptr(attacks, 4), kOwner); } __except (EXCEPTION_EXECUTE_HANDLER) { return nullptr; } }
void __fastcall OurMatch(uint8_t* self, void* edx, uint32_t side, uint32_t stance, int target) {
    if (target == kAndroidTarget && Hunts()) if (const auto* owner = Owner(self); owner && IsAlien(owner)) { target = kNpcTarget; if (!g_fits++) Log("alien: looks for an attack on an android"); }
    reinterpret_cast<void(__fastcall*)(uint8_t*, void*, uint32_t, uint32_t, int)>(g_before[Match])(self, edx, side, stance, target);
}

// One character is about to sense another: `self` is one of its senses for that one. The nine values are the game's; the fourth is the sense.
bool OfPlayer(const uint8_t* self) {
    __try {
        if (!self[0x72]) return false; // of a place or a thing
        void* owner = *reinterpret_cast<void* const*>(self + 0x68); if (!owner) return false;
        const auto* record = (*reinterpret_cast<const uint8_t*(__fastcall***)(void*)>(owner))[2](owner);
        const auto* who = record ? Ptr(record, 0x42C) : nullptr; return who && who == Player();
    } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
bool OfCrawler(const uint8_t* self) { __try { const auto* owner = Ptr(self, 0x68); return owner && Crawls(Ptr(owner, 8)); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
// more: how much the sense fills up now, to 1 at most. how: 0 by that much, 1 it is after this one already, 2 and 3 at least as far as `least` (1 suspicious, 2 alerted), 4 all the way.
uint32_t __fastcall OurNotice(uint8_t* self, void* edx, uint32_t at, uint32_t amount, float more, int sense, int how, int least, uint32_t a, uint32_t b, uint32_t time) {
    const int notice = g_notice, aware = AnyCrawls() ? g_aware.load() : 100; const bool blinded = notice == NoticesNothing || (notice && (sense == kSight || sense == kTorchLight)), dulled = aware < 100 && (sense < kDamage || sense > kFlame);
    if (blinded || dulled) {
        const auto from = uint32_t(uintptr_t(_ReturnAddress()) - uintptr_t(g_base)); const DWORD told = g_told_at; // when a button said "you sense the player", it does
        if (!(from > 0x32AB20 && from < 0x32AC00 && told && GetTickCount() - told < 1000)) {
            if (blinded && OfPlayer(self)) { g_unnoticed++; return 0; }
            if (dulled && OfCrawler(self)) {
                if (aware <= 0) { g_missed++; return 0; }
                more *= aware / 100.0f; if ((how == 2 || how == 3) && least > 1 && aware <= 50) least = 1; // what would alert it only makes it suspicious
            }
        }
    }
    return reinterpret_cast<uint32_t(__fastcall*)(uint8_t*, void*, uint32_t, uint32_t, float, int, int, int, uint32_t, uint32_t, uint32_t)>(g_before[Notice])(self, edx, at, amount, more, sense, how, least, a, b, time);
}

// The last step of a character's animation in a frame. It may run on several threads at once, each with its own character; only one is drawn elsewhere.
float g_real[8]; std::atomic<uint8_t*> g_moved{nullptr}; // its place and turn as the game has them, while that step runs
void __fastcall OurWhere(uint8_t* animation, void* edx, int pose) { // in the middle of that step, when the bones are known and nothing was placed yet
    Cling k; decltype(g_drawn) d; { std::scoped_lock _{g_cling_mutex}; k = g_cling; d = g_drawn; }
    const void* who = animation - kAnimation; if (k.who != who) k = {}; const bool grabs = d.who == who;
    if (grabs || k.much > 0 || k.lift.x != 0 || k.lift.y != 0 || k.lift.z != 0) {
        auto *at = &At<float>(animation, kDrawAt), *turn = &At<float>(animation, kDrawTurn);
        auto p = cling::Hold(cling::Lift({{at[0], at[1], at[2]}, {turn[0], turn[1], turn[2], turn[3]}}, k.lift), k.on, k.much);
        if (grabs) p = cling::GrabAt(p, d.over, d.high, cling::kGrabs[d.way], d.frame);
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
    if (XrayWatches() && IsAlien(animation - kAnimation)) XrayDrawn(animation - kAnimation);
}
// The end of the game's pass over the bodies, on the thread of the level's scripts. Here the game itself puts back who fell out of the world.
void __cdecl OurSettle() {
    reinterpret_cast<void(__cdecl*)()>(g_before[Settle])();
    XraySettle();
    std::scoped_lock _{g_mutex}; auto& b = g_bring;
    if (b.step == Wanted) WakeOne();
    else if (b.step == Moves) {
        if (PutThere(const_cast<uint8_t*>(static_cast<const uint8_t*>(b.who)), b.spot)) { g_watch = g_now + 40; if (!b.again) { SayBring("it is here"); b.until = g_now + 2; } b.step = Stays; }
        else if (GetTickCount() - b.since > 5000) EndBring("it could not be moved: its body is not ready");
    } else if (b.step != NotAsked && b.step != Stays && GetTickCount() - b.since > 15000) EndBring("it could not come: try again");
}
void* const kOurs[kHooks] = {(void*)&OurStep, (void*)&OurFeet, (void*)&OurSound, (void*)&OurSearch, (void*)&OurAmbush, (void*)&OurDraw, (void*)&OurNotice, (void*)&OurMatch, (void*)&OurSettle, (void*)&OurShot};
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
    ok = ok && Redirect(base + kDrawCall, (void*)&OurWhere, g_where_before) && Redirect(base + kSaveCall, (void*)&OurSaveKind, g_save_before);
    DWORD old; if (room) VirtualProtect(room, kHooks * kRoom, PAGE_EXECUTE_READ, &old);
    if (!ok) { Log("alien: no orders: the game could not be changed in memory (error %lu)", GetLastError()); g_problem = "The game could not be changed in memory."; return; }
    g_problem = nullptr;
    Log("alien: it can be given orders; until then it does as always");
}
static void CallOff() { if (g_jump.step == Flies) g_jump.off = true; else g_jump.step = NoJump; } // one that has begun ends in a fall
void AlienOff(const char* why) { g_problem = why; }
bool AlienHooked() { return !g_problem; }
void AlienHears(float within) { if (g_problem) return; std::scoped_lock _{g_mutex}; g_noise = {}; g_noise.within = within; g_noise.at = GetTickCount(); }

// {"cmd":"alien","do":"crawl","seconds":10} (0: until told), "stand", "jump" with "seconds" (up to the ceiling, and crawl there), "away" (back into a vent), "bring" (in front of the player), "suspicious", "alerted", or "set" with "feet", "rustle", "safe", "rise", "where" (0 the floor, 1 the ceiling, 2 a wall), "notice" (0 all, 1 only what is heard or felt, 2 nothing of the player) and "androids" (it attacks them), "snatch" (it grabs the player from the ceiling) and "spare" (and lets the player live). "grab": such a grab now, from up to 4 m beside the player.
// "fight" with "androids" (it attacks them), "stun" (what a hit with the shotgun does: 0 as always, 1 it stuns, 2 it never does), "saves" (one stun for each save station used) and "seconds": what the player set for good.
// "habit" with "enabled", "chance" (percent), "seconds" and "aware" (percent): it goes down by itself, and how much it notices in any crawl.
void AlienOrder(const std::string& j) {
    g_news = true;
    if (g_problem) return;
    const std::string what = json::String(j, "do");
    if (what == "crawl") {
        const double seconds = json::Number(j, "seconds");
        std::scoped_lock _{g_mutex};
        g_on = true; g_by_itself = false; g_until = 0; g_seconds = seconds > 0 && seconds < 3600 ? seconds : 0; g_steps = g_rustles = g_again = 0; CallOff();
    } else if (what == "jump") {
        const double seconds = json::Number(j, "seconds");
        std::scoped_lock _{g_mutex};
        if (g_jump.step == Flies) return;
        g_jump = {}; g_jump.step = Waits; g_jump.seconds = seconds > 0 && seconds < 3600 ? seconds : 0; g_steps = g_rustles = g_again = 0;
    } else if (what == "stand" || what == "away") { std::scoped_lock _{g_mutex}; g_on = false; CallOff(); g_away = what == "away"; g_away_since = 0; }
    else if (what == "bring") { std::scoped_lock _{g_mutex}; if (g_bring.step != NotAsked && g_bring.step != Stays) return; const uint32_t ray = g_bring.ray; g_bring = {}; g_bring.ray = ray; g_bring.step = Wanted; g_bring.since = GetTickCount(); g_away = false; g_said[0] = 0; }
    else if (what == "habit") {
        std::scoped_lock _{g_mutex}; auto& h = g_habit; const bool on = json::Bool(j, "enabled", h.on);
        if (on != h.on) { Log("alien: its habit to crawl is %s", on ? "on" : "off"); h.next = 0; if (!on && g_by_itself) g_on = false; }
        h.on = on; h.chance = std::clamp(int(json::Number(j, "chance", h.chance)), 0, 100); h.seconds = std::clamp(json::Number(j, "seconds", h.seconds), 1.0, 600.0);
        g_aware = on ? std::clamp(int(json::Number(j, "aware", 100)), 0, 100) : 100;
        return; // the scores are held once it goes down
    }
    else if (what == "fight") {
        std::scoped_lock _{g_mutex}; auto& r = g_stun_rules; const stun::Rules was = r;
        if (const bool hunts = json::Bool(j, "androids", g_hunts); hunts != g_hunts.exchange(hunts)) { Log("alien: it is %sset to attack androids", hunts ? "" : "no longer "); if (hunts && !g_androids) g_fits = 0; }
        r.hits = std::clamp(int(json::Number(j, "stun", r.hits)), int(stun::ByGame), int(stun::NoHit)); r.saves = json::Bool(j, "saves", r.saves); r.seconds = std::clamp(json::Number(j, "seconds", r.seconds), 1.0, 60.0); g_stun_hits = r.hits;
        if (r.hits != was.hits || r.saves != was.saves || r.seconds != was.seconds) Log("alien: a shotgun %s%s", r.hits == stun::ByGame ? "stuns it as always" : r.hits == stun::NoHit ? "never stuns it" : "stuns it with each hit", r.hits == stun::EachHit && r.saves ? ", once for each save station" : "");
        if (g_hunts) HoldScores(); // for a stun they are held when it is hit
        return;
    }
    else if (what == "grab") { std::scoped_lock _{g_mutex}; auto& g = g_grab; if (g.step > Watches) return; g.step = Watches; g.told = true; g.since = g_now; g_said[0] = 0; }
    else if (what == "suspicious") g_sense = 1;
    else if (what == "alerted") g_sense = 2;
    else if (what == "set") { g_feet = std::clamp(int(json::Number(j, "feet", g_feet)), int(AsAlways), int(Never)); g_rustle = json::Bool(j, "rustle", g_rustle); g_safe = json::Bool(j, "safe", g_safe); g_rise = json::Bool(j, "rise", g_rise); g_where = std::clamp(int(json::Number(j, "where", g_where)), int(cling::Floor), int(cling::Wall));
        { std::scoped_lock _{g_mutex}; auto& g = g_grab; const bool on = json::Bool(j, "snatch", g.on); if (on != g.on) { Log("alien: it %s from the ceiling", on ? "may grab" : "no longer grabs"); g.next = 0; } g.on = on; g.spare = json::Bool(j, "spare", g.spare); }
        if (const bool androids = json::Bool(j, "androids", g_androids); androids && !g_androids.exchange(androids)) g_fits = 0; else g_androids = androids;
        const int notice = std::clamp(int(json::Number(j, "notice", g_notice)), int(NoticesAll), int(NoticesNothing)), before = g_notice.exchange(notice);
        if (notice != before) Log("alien: others notice %s of the player; so far %u times they did not", notice == NoticesAll ? "all" : notice == OnlyHears ? "only what they hear or feel" : "nothing", g_unnoticed.load());
        if (notice > before) { std::scoped_lock _{g_mutex}; g_forget = true; } // or it goes on hunting for what it knows already
    }
    else return;
    if (what != "stand" && (what != "set" || g_safe || g_notice || g_androids || json::Bool(j, "snatch", false) || g_feet == Never)) HoldScores(); // this is no fair game any more
}

void ForgetAlien() { // the host went away: nobody could end it
    { std::scoped_lock _{g_mutex}; g_on = g_away = g_forget = false; g_habit = {}; g_grab.on = false; g_noise = {}; g_aware = 100; g_stun_rules = {}; g_stun_hits = stun::ByGame; CallOff(); g_bring.step = NotAsked; }
    g_notice = NoticesAll; g_feet = WhileCrawling; g_rustle = g_safe = g_androids = g_hunts = false; g_rise = true; g_sense = 0; g_where = cling::Floor;
}

void TellAlien() { g_news = true; }

void AlienFrame() {
    static DWORD last = 0; static bool was = false;
    const DWORD now = GetTickCount();
    if (now - last < 250 || !HostConnected()) return;
    Seen s; bool on, bring; double left; int jump, grab; bool snatch, spare; char said[120]; uint32_t downs, stays, stuns; stun::Rules rules; bool ready; double stunned;
    { std::scoped_lock _{g_mutex}; if (g_seen.there && now - g_seen_at < 1500) s = g_seen; on = g_on; downs = g_habit.downs; stays = g_habit.stays; rules = g_stun_rules; ready = g_stun.ready; stuns = g_stun.count; stunned = g_stun.Left(g_now); jump = g_jump.step; grab = g_grab.step; snatch = g_grab.on; spare = g_grab.spare; bring = g_bring.step != NotAsked && g_bring.step != Stays; strcpy_s(said, g_said); left = !g_on ? 0 : g_until ? g_until - g_now : g_seconds; }
    if (!g_news.exchange(false) && !s.there && !was) return; // nothing new, and no Alien
    last = now; was = s.there;
    const char* problem = g_problem; const auto yes = [](bool b) { return b ? "true" : "false"; };
    float high; { std::scoped_lock _{g_cling_mutex}; high = g_cling.much; }
    char text[1600];
    int at = snprintf(text, sizeof(text), "{\"event\":\"alien\",\"alien\":{\"problem\":\"%s\",\"on\":%s,\"left\":%.1f,\"feet\":%d,\"rustle\":%s,\"safe\":%s,\"rise\":%s,\"notice\":%d,\"androids\":%s,\"where\":%d,\"high\":%.2f,\"jump\":%d,\"steps\":%u,\"rustles\":%u,\"again\":%u,\"attacks\":%u,\"itself\":%s,\"downs\":%u,\"stays\":%u,\"missed\":%u,\"snatch\":%s,\"spare\":%s,\"grab\":%d,\"hunts\":%s,\"stun\":%d,\"ready\":%s,\"stunned\":%.1f,\"stuns\":%u,\"bring\":%s,\"said\":\"%s\"",
                      problem ? problem : "", yes(on), left, g_feet.load(), yes(g_rustle), yes(g_safe), yes(g_rise), g_notice.load(), yes(g_androids), g_where.load(), high, jump, g_steps.load(), g_rustles.load(), g_again.load(), g_attacks.load(), yes(g_by_itself), downs, stays, g_missed.load(), yes(snatch), yes(spare), grab, yes(g_hunts), rules.hits, yes(!rules.saves || ready), stunned, stuns, yes(bring), said);
    if (s.there && std::isfinite(s.distance) && std::isfinite(s.speed))
        at += snprintf(text + at, sizeof(text) - at, ",\"here\":{\"distance\":%.1f,\"speed\":%.2f,\"aware\":%d,\"action\":%d,\"branch\":%d,\"crouched\":%s,\"ours\":%s,\"can\":%s,\"vent\":%s,\"backstage\":%s}",
                       std::fabs(s.distance) < 1e6f ? s.distance : -1, std::fabs(s.speed) < 1e6f ? s.speed : 0, s.aware, s.action, s.branch, yes(s.crouched), yes(s.ours), yes(s.can), yes(s.vent), yes(s.backstage || s.moving_vent));
    snprintf(text + at, sizeof(text) - at, "}}");
    SendJson(text);
}
} // namespace drydock
