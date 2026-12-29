// The no-save switch: while it is on, nothing of the player's is written - no checkpoint, mission, progress or settings, on the PC or in
// the Steam Cloud - and the game goes on as if it had saved. Loading keeps working. So a test cannot harm a real campaign.
//
// How the game saves, and the four levels that all have to be stopped, come from OpenCAGE's RuntimeUtils (MIT, Copyright (c) 2020 Matt
// Filer, https://github.com/MattFiler/OpenCAGE); the code is DryDock's. See THIRD-PARTY-NOTICES.md.
//   1. The game's own calls for progress, settings, controls and graphics: they return at once.
//   2. The save queue: a save or delete that waits there is reported as done, and the save thread never hears of it. Checkpoints and
//      missions are stopped here and not at their call, because level scripts wait for "saved".
//   3. The Steam Cloud's own writes and deletes (not in the GOG release).
//   4. The game's file calls, in the save folders only.
// The switch belongs to this start of the game: it is off again at the next one.
//
// Also here: a score made with changed game files stays off the online leaderboards (HoldScores), and so does one made with the switch on.
#include "drydock.hpp"
#include "game_read.hpp"
#include <atomic>
#include <cstdio>
#include <cstring>

namespace drydock {
namespace {
// `at`: Steam, GOG, Epic; 0: not in that release. `code`: how the function begins ("??": an address, different each time); if something
// else is there, we leave the game alone. The first `take` bytes move out of the way for our jump; none of them depends on its place.
enum { Progress, Settings, Controls, Graphics, Queue, CloudWrite, CloudDelete, CloudDeleteOne, CloudDeleteAll, CloudDeleteBad, CloudForgetBad, CloudDeleteList, CloudForgetList, CloudImport, Board, kSites };
struct Site { const char* what; uint32_t at[3]; int take; const char* code; };
constexpr Site kSite[kSites] = {
    {"progress",          {0x3A8D30, 0x3A8DE0, 0x3B9BC0}, 7, "6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 64 89 25 00 00 00 00 51 56"},
    {"game settings",     {0x3A8DD0, 0x3A8E80, 0x3B9C60}, 7, "6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 64 89 25 00 00 00 00 51 56"},
    {"controls",          {0x39ACB0, 0x39AFA0, 0x3ABA10}, 7, "6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 64 89 25 00 00 00 00"},
    {"graphics settings", {0x39B660, 0x38CC80, 0x3AC3D0}, 7, "8D 84 24 00 FF FF FF 81 EC 00 01 00 00"},
    {"save queue",        {0x6637C0, 0x661EC0, 0x5B5000}, 6, "56 8B F1 8B 4E 0C 8D 41 FD 83 F8 07"},
    {"cloud save",        {0x663BD0, 0, 0x5B5410}, 6, "55 8B EC 83 EC 50 A1 ?? ?? ?? ?? 33 C5 89 45 FC 56 57"},
    {"cloud delete",      {0x654D30, 0, 0x5A6530}, 6, "55 8B EC 83 EC 44 A1 ?? ?? ?? ?? 33 C5 89 45 FC 56 57"},
    {"cloud delete",      {0x654DB0, 0, 0x5A65B0}, 6, "55 8B EC 83 EC 48 A1 ?? ?? ?? ?? 33 C5 89 45 FC 8B 45 08 57"},
    {"cloud delete",      {0x6616F0, 0, 0x5B2EF0}, 5, "55 8B EC 6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 81 EC 20 01 00 00"},
    {"cloud delete",      {0x661A20, 0, 0x5B3220}, 5, "55 8B EC 6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 83 EC 10 53 56 57"},
    {"cloud delete",      {0x661970, 0, 0x5B3170}, 5, "55 8B EC 6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 83 EC 10 53 56 57"},
    {"cloud delete",      {0x65D5A0, 0, 0x5AEDA0}, 5, "55 8B EC 53 57 FF 15 ?? ?? ?? ?? 8B F8 8B 45 08 8B 58 08"},
    {"cloud delete",      {0x65D550, 0, 0x5AED50}, 5, "55 8B EC 53 57 FF 15 ?? ?? ?? ?? 8B F8 8B 45 08 8B 58 08"},
    {"cloud save",        {0x654E50, 0, 0x5A6650}, 5, "55 8B EC 6A FF 68 ?? ?? ?? ?? 64 A1 00 00 00 00 50 81 EC 28 05 00 00"},
    {"leaderboard",       {0x6590F0, 0, 0x5AA8F0}, 6, "55 8B EC 83 EC 0C A1 ?? ?? ?? ?? 33 C5 89 45 FC 56 57"},
};
// In the object behind the first three: a save of this kind is waiting. In the save queue: what it does, the file's name, and what the save thread is asked and says.
constexpr uint32_t kSettingsWait = 0xAC8, kProgressWait = 0xAC9, kControlsWait = 0xACA;
constexpr uint32_t kState = 0x0C, kFile = 0x20, kThreadJob = 0x2F4, kThreadSays = 0x2F8;
constexpr int kSaveAsked = 5, kDeleteAsked = 9, kDone = 1; // one higher: waiting for the save thread

void* g_before[kSites];
std::atomic_bool g_wanted{false}, g_held{false}, g_news{true}; // wanted: the player's switch. held: nothing is written now. Only the save queue's step changes `held`
std::atomic<uint32_t> g_kept{0};
std::atomic_bool g_changed{false}, g_score{false}; // changed: the host changed the game's files, true until the game closes. score: one was held back, to be told
std::atomic<const char*> g_last{""}, g_problem{"The game has not started yet."}; // problem: why there is no switch, or null

template <class T> T& At(void* object, uint32_t offset) { return *reinterpret_cast<T*>(static_cast<uint8_t*>(object) + offset); }

void Keep(const char* what) {
    g_last = what; g_news = true;
    if (const uint32_t n = ++g_kept; n <= 200) Log("saves: kept back: %s", what);
}

// The game's functions take `this` in ecx, the rest on the stack, and clean up themselves: __fastcall with an unused edx.
template <int N, class... A> void Before(void* self, void* edx, A... a) { reinterpret_cast<void(__fastcall*)(void*, void*, A...)>(g_before[N])(self, edx, a...); }

template <int N, class... A> void __fastcall Skip(void* self, void* edx, A... a) { if (g_held) Keep(kSite[N].what); else Before<N>(self, edx, a...); }

template <int N> void __fastcall SkipWaiting(void* self, void* edx) { // the game would ask again each frame, so what waits is dropped, as a save would have done
    if (!g_held) { Before<N>(self, edx); return; }
    if constexpr (N == Controls) At<uint8_t>(self, kControlsWait) = 0; else At<uint8_t>(self, kSettingsWait) = 0;
    if constexpr (N == Progress) At<uint8_t>(self, kProgressWait) = 0; // the settings are in the same file
    Keep(kSite[N].what);
}

template <int N> void __fastcall SkipOnThread(void* self, void* edx) { // on the save thread, for a job from just before the switch
    if (!g_held) { Before<N>(self, edx); return; }
    At<int>(self, kThreadSays) = kDone;
    Keep(kSite[N].what);
}

const char* KindOf(const char* file) {
    static constexpr const char* kKinds[][2]{{"CHSV", "checkpoint"}, {"MSSV", "mission"}, {"SPSV", "campaign"}, {"PROG", "progress"}, {"INPU", "controls"}};
    for (auto& k : kKinds) if (!_strnicmp(file, k[0], 4)) return k[1];
    return "save";
}

void __fastcall QueueStep(void* self, void* edx) { // every frame
    if (!At<int>(self, kThreadJob)) { // a save that began before the switch is finished first: never half a file
        if (g_held != g_wanted) { g_held = g_wanted.load(); g_news = true; Log(g_held ? "saves: from now on nothing is saved" : "saves: the game saves again"); }
        const int state = At<int>(self, kState);
        if (g_held && (state == kSaveAsked || state == kDeleteAsked)) {
            At<int>(self, kThreadSays) = kDone;
            At<int>(self, kState) = state + 1;
            Keep(state == kSaveAsked ? KindOf(&At<char>(self, kFile)) : "delete");
        }
    }
    Before<Queue>(self, edx);
}

// Steam has found the leaderboard, and now the game would send its score there. Told that Steam failed, it takes its own way out. Only looking at a board goes on as always.
constexpr uint32_t kBoardFound[3] = {0x659C50, 0, 0x5AB450}, kBoardJob = 0x98;
constexpr const char* kBoardCode = "55 8B EC 33 D2 56 8B F1 38 55 0C 0F 85 D0 00 00 00 8B 4D 08 38 51 08 0F 84";
constexpr int kBoardTake = 5, kSendScore = 1;
void* g_before_board = nullptr;
void __fastcall BoardFound(void* self, void* edx, const void* found, int failed) { // failed: a bool, only its lowest byte counts
    if (!uint8_t(failed) && At<int>(self, kBoardJob) == kSendScore && (g_changed || g_held)) { failed = 1; g_score = g_news = true; Log("saves: a score was not sent to the leaderboard"); }
    reinterpret_cast<void(__fastcall*)(void*, void*, const void*, int)>(g_before_board)(self, edx, found, failed);
}

void* const kOurs[kSites] = {
    (void*)&SkipWaiting<Progress>, (void*)&SkipWaiting<Settings>, (void*)&SkipWaiting<Controls>, (void*)&Skip<Graphics>, (void*)&QueueStep, (void*)&SkipOnThread<CloudWrite>, (void*)&SkipOnThread<CloudDelete>,
    (void*)&Skip<CloudDeleteOne, const char*>, (void*)&Skip<CloudDeleteAll>, (void*)&Skip<CloudDeleteBad>, (void*)&Skip<CloudForgetBad>, (void*)&Skip<CloudDeleteList, const void*>, (void*)&Skip<CloudForgetList, const void*>,
    (void*)&Skip<CloudImport, const char*, const char*>, (void*)&Skip<Board>,
};

bool Looks(const uint8_t* at, const char* code) {
    for (; *code; at++) {
        if (*code != '?') { unsigned want = 0; if (sscanf_s(code, "%2x", &want) != 1 || *at != want) return false; }
        code += 2; if (*code == ' ') code++;
    }
    return true;
}

void Jump(uint8_t* at, const void* to) { const auto far_ = int32_t(uintptr_t(to) - uintptr_t(at) - 5); at[0] = 0xE9; std::memcpy(at + 1, &far_, 4); }

// Puts a jump to our function at the start of the game's. `room` gets the bytes that were there and a jump to the rest: calling it is calling the original.
bool Detour(uint8_t* at, int take, void* ours, uint8_t* room, void*& before) {
    std::memcpy(room, at, take);
    Jump(room + take, at + take);
    before = room; // first: the jump may be used at once
    DWORD old;
    if (!VirtualProtect(at, take, PAGE_EXECUTE_READWRITE, &old)) return false;
    Jump(at, ours);
    for (int i = 5; i < take; i++) at[i] = 0x90;
    VirtualProtect(at, take, old, &old);
    FlushInstructionCache(GetCurrentProcess(), at, take);
    return true;
}

// ---- Level 4: the game's file calls
template <class C> bool InSaves(const C* path) { // Documents\My Games (GOG), The Creative Assembly (Epic), and the game's folder in Steam's userdata
    std::string p;
    for (; path && *path && p.size() < 2000; path++) { const auto c = unsigned(*path); p += c == '/' ? '\\' : c >= 'A' && c <= 'Z' ? char(c + 32) : c < 128 ? char(c) : '?'; }
    if (p.find("\\my games\\alien isolation") != p.npos || p.find("\\the creative assembly\\alien isolation") != p.npos) return true;
    const size_t at = p.find("\\userdata\\");
    return at != p.npos && p.find("\\214490\\", at) != p.npos;
}
template <class C> bool Refuse(const C* path) { if (!g_held || !InSaves(path)) return false; Keep("file"); SetLastError(ERROR_ACCESS_DENIED); return true; }

template <class C> using OpenFn = HANDLE(WINAPI*)(const C*, DWORD, DWORD, SECURITY_ATTRIBUTES*, DWORD, DWORD, HANDLE);
template <class C> OpenFn<C> g_open;
template <class C> HANDLE WINAPI Open(const C* path, DWORD access, DWORD share, SECURITY_ATTRIBUTES* security, DWORD how, DWORD flags, HANDLE like) {
    constexpr DWORD kWrites = GENERIC_WRITE | GENERIC_ALL | FILE_WRITE_DATA | FILE_APPEND_DATA | FILE_WRITE_EA | FILE_WRITE_ATTRIBUTES | DELETE | WRITE_DAC | WRITE_OWNER;
    if ((access & kWrites) || (how != OPEN_EXISTING && how != OPEN_ALWAYS) || (flags & FILE_FLAG_DELETE_ON_CLOSE)) { if (Refuse(path)) return INVALID_HANDLE_VALUE; }
    else if (how == OPEN_ALWAYS && g_held && InSaves(path)) how = OPEN_EXISTING; // reading, but it would make the file
    return g_open<C>(path, access, share, security, how, flags, like);
}
// N only keeps DeleteFile and RemoveDirectory apart
template <int N, class C> BOOL(WINAPI* g_remove)(const C*);
template <int N, class C> BOOL WINAPI Remove(const C* path) { return Refuse(path) ? FALSE : g_remove<N, C>(path); }
template <class C> BOOL(WINAPI* g_move)(const C*, const C*);
template <class C> BOOL WINAPI Move(const C* from, const C* to) { return Refuse(from) || Refuse(to) ? FALSE : g_move<C>(from, to); }
template <class C> BOOL(WINAPI* g_move_ex)(const C*, const C*, DWORD);
template <class C> BOOL WINAPI MoveEx(const C* from, const C* to, DWORD flags) { return Refuse(from) || Refuse(to) ? FALSE : g_move_ex<C>(from, to, flags); }
template <class C> BOOL(WINAPI* g_copy)(const C*, const C*, BOOL);
template <class C> BOOL WINAPI Copy(const C* from, const C* to, BOOL keep) { return Refuse(to) ? FALSE : g_copy<C>(from, to, keep); }

template <class F> int Take(const char* name, F ours, F& before) { // each release has only some of them
    before = reinterpret_cast<F>(PatchImport("KERNEL32.dll", name, reinterpret_cast<void*>(ours)));
    return before ? 1 : 0;
}
template <class C> int TakeAll(const char* const (&n)[6]) {
    return Take<OpenFn<C>>(n[0], &Open<C>, g_open<C>) * 100 + Take(n[1], &Remove<0, C>, g_remove<0, C>) + Take(n[2], &Remove<1, C>, g_remove<1, C>)
        + Take(n[3], &Move<C>, g_move<C>) + Take(n[4], &MoveEx<C>, g_move_ex<C>) + Take(n[5], &Copy<C>, g_copy<C>);
}
} // namespace

// Before the game's own code runs. All of it or nothing: a switch that lets something through is worse than none.
void HookSaves(uint8_t* base, const game::Build* build) {
    if (!build) { g_problem = "DryDock does not know this release of the game."; return; }
    const auto release = build - game::kBuilds;
    for (auto& s : kSite) if (s.at[release] && !Looks(base + s.at[release], s.code)) {
        Log("saves: no switch: something else is where \"%s\" should be (0x%X)", s.what, s.at[release]);
        g_problem = "Another mod, or a change to the game, is in the way."; return;
    }
    constexpr int kRoom = 16;
    auto* room = static_cast<uint8_t*>(VirtualAlloc(nullptr, kSites * kRoom, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE));
    bool ok = room != nullptr; int n = 0;
    for (int i = 0; ok && i < kSites; i++) if (const uint32_t at = kSite[i].at[release]) { ok = Detour(base + at, kSite[i].take, kOurs[i], room + i * kRoom, g_before[i]); n += ok; }
    const int calls = ok ? TakeAll<char>({"CreateFileA", "DeleteFileA", "RemoveDirectoryA", "MoveFileA", "MoveFileExA", "CopyFileA"}) + TakeAll<wchar_t>({"CreateFileW", "DeleteFileW", "RemoveDirectoryW", "MoveFileW", "MoveFileExW", "CopyFileW"}) : 0;
    DWORD old; if (room) VirtualProtect(room, kSites * kRoom, PAGE_EXECUTE_READ, &old);
    if (calls < 100) { Log("saves: no switch: the game could not be changed in memory (error %lu)", GetLastError()); g_problem = "The game could not be changed in memory."; return; }
    g_problem = nullptr;
    Log("saves: the switch is ready (%d places, %d file calls); the game saves as usual", n, calls / 100 + calls % 100);
}

// On its own: without it the switch still works, and the other way round.
void HookScores(uint8_t* base, const game::Build* build) {
    const uint32_t at = build ? kBoardFound[build - game::kBuilds] : 0;
    if (!at) return;
    auto* room = Looks(base + at, kBoardCode) ? static_cast<uint8_t*>(VirtualAlloc(nullptr, 16, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE)) : nullptr;
    const bool ok = room && Detour(base + at, kBoardTake, reinterpret_cast<void*>(&BoardFound), room, g_before_board);
    DWORD old; if (room) VirtualProtect(room, 16, PAGE_EXECUTE_READ, &old);
    Log(ok ? "saves: scores can be kept off the leaderboards" : "saves: scores cannot be kept off the leaderboards: something else is there (0x%X)", at);
}
void HoldScores() { if (!g_changed.exchange(true)) Log("saves: the game's files are changed: no scores go to the leaderboards until the game closes"); }

void SavesOff(const char* why) { g_problem = why; }
void HoldSaves(bool hold) { if (!g_problem) g_wanted = hold; g_news = true; }
void TellSaves() { g_news = true; }

void SavesFrame() {
    static DWORD last = 0;
    const DWORD now = GetTickCount();
    if (now - last < 250 || !HostConnected() || !g_news.exchange(false)) return;
    last = now;
    const char* problem = g_problem;
    char text[300];
    snprintf(text, sizeof(text), "{\"event\":\"saves\",\"saves\":{\"problem\":\"%s\",\"wanted\":%s,\"held\":%s,\"kept\":%u,\"last\":\"%s\"}}",
             problem ? problem : "", g_wanted ? "true" : "false", g_held ? "true" : "false", g_kept.load(), g_last.load());
    SendJson(text);
    if (g_score.exchange(false)) SendJson("{\"event\":\"score\"}");
}
} // namespace drydock
