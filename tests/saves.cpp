// Checks the no-save switch (plugin/src/saves.cpp). Usage: saves_test.exe [<the game's AI.exe>]
// First with a made-up AI.exe for each release: functions that begin like the game's and only count that they ran. With the real AI.exe, it
// is also loaded into this program's own memory, never started or changed, and its real save queue runs there on a made-up save.
#include "../plugin/src/saves.cpp"
#include <cstdarg>
#include <map>
using namespace drydock;
static int bad = 0;
static void Check(const std::string& what, bool ok) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); bad += !ok; fflush(stdout); }

// What the rest of the plugin would do
static std::map<std::string, void*> imports; static std::string told;
static const char* const kImported[]{"CreateFileA", "CreateFileW", "DeleteFileA", "DeleteFileW", "RemoveDirectoryA", "MoveFileA"}; // as in the Steam release
namespace drydock {
void Log(const char*, ...) {}
bool HostConnected() { return true; }
void SendJson(std::string json) { told = std::move(json); }
void* PatchImport(const char*, const char* name, void* ours) {
    for (auto* n : kImported) if (!strcmp(n, name)) { imports[name] = ours; return reinterpret_cast<void*>(GetProcAddress(GetModuleHandleW(L"kernel32.dll"), name)); }
    return nullptr;
}
}
static std::string Told() { Sleep(260); TellSaves(); SavesFrame(); return told; }
static bool Has(const std::string& text, const char* part) { return text.find(part) != text.npos; }

static int hits[kSites], thread_woken = 0;
static void Nothing() {}
static void (*g_nothing)() = &Nothing;
static void __cdecl MadeUpStep(void* q) { // what the game's save queue does each frame (read in its code)
    int &state = At<int>(q, kState), &job = At<int>(q, kThreadJob), &says = At<int>(q, kThreadSays);
    hits[Queue]++;
    if ((state == 5 || state == 9) && !job) { says = 0; job = state == 5 ? 3 : 4; state++; thread_woken++; }
    else if ((state == 6 || state == 10) && !job && says) { At<int>(q, 0x10) = says; state = 0; }
}

template <class... A> static void Call(uint8_t* base, uint32_t at, void* self, A... a) { reinterpret_cast<void(__fastcall*)(void*, void*, A...)>(base + at)(self, nullptr, a...); }
static bool CallAll(uint8_t* base, int r, void* self, int from, int each) { // true: each of them ran its original `each` times
    memset(hits, 0, sizeof(hits));
    for (int i = from; i < kSites; i++) if (const uint32_t at = kSite[i].at[r]) {
        if (i == CloudDeleteOne || i == CloudDeleteList || i == CloudForgetList) Call(base, at, self, static_cast<const void*>("CHSV01      "));
        else if (i == CloudImport) Call(base, at, self, "a", "b");
        else if (i != Queue) Call(base, at, self);
    }
    for (int i = from; i < kSites; i++) if (i != Queue && kSite[i].at[r] && hits[i] != each) { printf("     %s ran %d times\n", kSite[i].what, hits[i]); return false; }
    return true;
}

static uint8_t* MadeUpGame(const game::Build& b, int r) {
    auto* base = static_cast<uint8_t*>(VirtualAlloc(nullptr, b.image_size, MEM_RESERVE | MEM_COMMIT, PAGE_EXECUTE_READWRITE));
    static const char* const kEnds[kSites] = { // puts the stack back after what `code` did to it, and returns
        "8B 4C 24 08 64 89 0D 00 00 00 00 83 C4 14 C3", "8B 4C 24 08 64 89 0D 00 00 00 00 83 C4 14 C3", "8B 0C 24 64 89 0D 00 00 00 00 83 C4 0C C3", "81 C4 00 01 00 00 C3", "",
        "8B E5 5D C3", "8B E5 5D C3", "8B E5 5D C2 04 00", "8B E5 5D C3", "8B E5 5D C3", "8B E5 5D C3", "5F 5B 5D C2 04 00", "5F 5B 5D C2 04 00", "8B E5 5D C2 08 00", "8B E5 5D C3"};
    for (int i = 0; i < kSites; i++) if (const uint32_t at = kSite[i].at[r]) {
        uint8_t* p = base + at;
        auto write = [&](const char* code) { for (; *code; code += 2, code += *code == ' ') { unsigned v = 0; if (*code == '?') { void* x = &g_nothing; memcpy(p, &x, 4); p += 4; code += 9; } else { (void)sscanf_s(code, "%2x", &v); *p++ = uint8_t(v); } } };
        write(kSite[i].code);
        if (i == Queue) { *p++ = 0x56; const auto d = int32_t(uintptr_t(&MadeUpStep) - uintptr_t(p) - 5); *p = 0xE8; memcpy(p + 1, &d, 4); p += 5; write("83 C4 04 5E C3"); }
        else { *p++ = 0xFF; *p++ = 0x05; void* h = &hits[i]; memcpy(p, &h, 4); p += 4; write(kEnds[i]); }
    }
    return base;
}

template <class F> static F Import(const char* name) { return reinterpret_cast<F>(imports[name]); }
static void FileTest() {
    wchar_t temp[MAX_PATH]; GetTempPathW(MAX_PATH, temp); const std::wstring top = std::wstring(temp) + L"drydock-saves-" + std::to_wstring(GetCurrentProcessId());
    const std::wstring dirs[]{top, top + L"\\My Games", top + L"\\My Games\\Alien Isolation", top + L"\\userdata", top + L"\\userdata\\1", top + L"\\userdata\\1\\214490"};
    for (auto& d : dirs) CreateDirectoryW(d.c_str(), nullptr);
    auto open = Import<OpenFn<wchar_t>>("CreateFileW"); auto open_a = Import<OpenFn<char>>("CreateFileA");
    auto opens = [&](const std::wstring& f, DWORD access, DWORD how) { HANDLE h = open(f.c_str(), access, 7, nullptr, how, 0, nullptr); if (h != INVALID_HANDLE_VALUE) CloseHandle(h); return h != INVALID_HANDLE_VALUE; };
    auto there = [](const std::wstring& f) { return GetFileAttributesW(f.c_str()) != INVALID_FILE_ATTRIBUTES; };
    const std::wstring save = dirs[5] + L"/CHSV01", gog = dirs[2] + L"\\PROGRESSION", other = top + L"\\log.txt", fresh = dirs[5] + L"\\NEW";
    HoldSaves(false); g_held = false;
    Check("  files: with the switch off, saves are written", opens(save, GENERIC_WRITE, CREATE_ALWAYS) && opens(gog, GENERIC_WRITE, CREATE_ALWAYS));
    g_held = true;
    Check("  files: with it on, a save cannot be opened for writing, emptied or made", !opens(save, GENERIC_WRITE, OPEN_EXISTING) && GetLastError() == ERROR_ACCESS_DENIED && !opens(gog, GENERIC_READ | GENERIC_WRITE, OPEN_ALWAYS)
        && !opens(save, GENERIC_READ, TRUNCATE_EXISTING) && !opens(fresh, GENERIC_READ, OPEN_ALWAYS) && !there(fresh));
    Check("  files: it can still be read", opens(save, GENERIC_READ, OPEN_EXISTING) && opens(save, GENERIC_READ, OPEN_ALWAYS));
    Check("  files: files elsewhere are written as before", opens(other, GENERIC_WRITE, CREATE_ALWAYS) && there(other));
    auto plain = [](const std::wstring& w) { std::string s; for (wchar_t c : w) s += char(c); return s; }; const std::string narrow = plain(save), away = plain(other);
    Check("  files: a save cannot be deleted or moved", !Import<BOOL(WINAPI*)(const wchar_t*)>("DeleteFileW")(save.c_str()) && !Import<BOOL(WINAPI*)(const char*)>("DeleteFileA")(narrow.c_str())
        && !Import<BOOL(WINAPI*)(const char*, const char*)>("MoveFileA")(narrow.c_str(), (away + "2").c_str()) && !Import<BOOL(WINAPI*)(const char*, const char*)>("MoveFileA")(away.c_str(), (narrow + "2").c_str())
        && open_a(narrow.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr) == INVALID_HANDLE_VALUE && there(save) && there(other));
    g_held = false;
    Check("  files: off again, it can be deleted", Import<BOOL(WINAPI*)(const wchar_t*)>("DeleteFileW")(save.c_str()) && !there(save));
    DeleteFileW(gog.c_str()); DeleteFileW(other.c_str()); for (int i = 5; i >= 0; i--) RemoveDirectoryW(dirs[i].c_str());
}

// The leaderboards. `run`: what the game's own function did: 1 it took the board and sends the score, 2 it took its way out.
static void BoardTest(uint8_t* base, const game::Build& b, int r) {
    if (!kBoardFound[r]) return;
    static int run; uint8_t* p = base + kBoardFound[r]; const std::vector<uint8_t> clear(0x120, 0x90); memcpy(p, clear.data(), clear.size());
    const char* code = kBoardCode; uint8_t* at = p; for (; *code; code += 2, code += *code == ' ') { unsigned v = 0; (void)sscanf_s(code, "%2x", &v); *at++ = uint8_t(v); }
    auto end = [&](uint8_t* w, int what) { void* a = &run; *w++ = 0xC7; *w++ = 0x05; memcpy(w, &a, 4); w += 4; memcpy(w, &what, 4); w += 4; for (int v : {0x5E, 0x5D, 0xC2, 8, 0}) *w++ = uint8_t(v); };
    const int zero = 0; memcpy(at, &zero, 4); end(at + 4, 1); end(p + 17 + 0xD0, 2); // both ways of the made-up one: after its last jump, and where its first jump goes
    std::vector<uint8_t> board(0x200); const uint8_t found[16]{0, 0, 0, 0, 0, 0, 0, 0, 1};
    auto say = [&](int job, int failed) { run = 0; At<int>(board.data(), kBoardJob) = job; Call(base, kBoardFound[r], board.data(), static_cast<const void*>(found), failed); return run; };
    g_changed = g_held = false; p[3] ^= 1; HookScores(base, &b); Check("  scores: when their place is not what we expect, it is left alone", p[0] == 0x55); p[3] ^= 1;
    HookScores(base, &b);
    Check("  scores: they are sent as always", p[0] == 0xE9 && say(1, 0) == 1 && say(2, 0) == 1 && say(1, 1) == 2);
    g_held = true; Check("  scores: none is sent while nothing is saved", say(1, 0) == 2); g_held = false; Check("  scores: and they are again after that", say(1, 0) == 1);
    (void)Told(); HoldScores(); Check("  scores: none is sent when the game's files are changed, and it says so", say(1, 0) == 2 && Has(Told(), "\"event\":\"score\""));
    Check("  scores: the boards can still be looked at", say(2, 0) == 1); g_changed = false;
}

static void RealGame(const char* path) {
    auto* base = reinterpret_cast<uint8_t*>(uintptr_t(LoadLibraryExA(path, nullptr, DONT_RESOLVE_DLL_REFERENCES)) & ~uintptr_t{0xFFFF});
    const game::Build* b = base ? game::FindBuild(base) : nullptr;
    Check("the real AI.exe is a release we know", b != nullptr); if (!b) return;
    const auto r = b - game::kBuilds;
    for (auto& s : kSite) if (s.at[r] && !Looks(base + s.at[r], s.code)) Check(std::string("  its code begins as we expect: ") + s.what, false);
    HookSaves(base, b); g_wanted = g_held = false;
    Check("  the switch can be put in", !g_problem);
    if (r != 0 || g_problem) { printf("     (its own code is only run for the Steam release)\n"); return; }
    HookScores(base, b); HoldScores(); { std::vector<uint8_t> board(0x1000); At<int>(board.data(), kBoardJob) = kSendScore; At<int>(board.data(), 0x160) = 7; const uint8_t found[16]{0, 0, 0, 0, 0, 0, 0, 0, 1};
        Call(base, kBoardFound[r], board.data(), static_cast<const void*>(found), 0);
        Check("  scores: its own code takes its way out, and sends nothing", base[kBoardFound[r]] == 0xE9 && At<int>(board.data(), 0x9C) == 2 && At<int>(board.data(), 0x160) == 0); }
    // The few Windows calls its save queue needs, and the locks it would have made at its start
    auto import = [&](uint32_t at, auto fn) { DWORD old; VirtualProtect(base + at, 4, PAGE_READWRITE, &old); void* f = reinterpret_cast<void*>(fn); memcpy(base + at, &f, 4); };
    import(0xD9F0C8, &EnterCriticalSection); import(0xD9F0CC, &LeaveCriticalSection);
    import(0xD9F050, static_cast<BOOL(WINAPI*)(HANDLE, LONG, LONG*)>([](HANDLE, LONG, LONG*) -> BOOL { thread_woken++; return TRUE; }));
    InitializeCriticalSection(reinterpret_cast<CRITICAL_SECTION*>(base + 0x17E4708)); InitializeCriticalSection(reinterpret_cast<CRITICAL_SECTION*>(base + 0x12F1910));
    std::vector<uint8_t> queue(0x1000), list(0x16C * 4), saving(0x5000); auto* q = queue.data();
    At<void*>(q, 0x2AC) = list.data(); At<int>(q, 0x2B0) = 1; strcpy_s(reinterpret_cast<char*>(list.data()), 20, "CHSV01"); strcpy_s(reinterpret_cast<char*>(q + kFile), 20, "CHSV01");
    auto step = [&] { Call(base, kSite[Queue].at[r], q); };
    thread_woken = 0; At<int>(q, kState) = 5; step();
    Check("  off: its save queue wakes the save thread, as always", At<int>(q, kState) == 6 && At<int>(q, kThreadJob) == 3 && thread_woken == 1);
    HoldSaves(true); step();
    Check("  turned on during a save: that save is finished first", !g_held && At<int>(q, kState) == 6);
    At<int>(q, kThreadJob) = 0; At<int>(q, kThreadSays) = 1; step();
    Check("  then it is on", g_held && At<int>(q, kState) == 0 && At<int>(q, 0x10) == 1);
    const uint32_t kept = g_kept; thread_woken = 0; At<int>(q, 0x10) = 0; At<int>(q, kThreadSays) = 0; At<int>(q, kState) = 5; step();
    Check("  on: the game's own code takes the save as done, and its save thread sleeps", At<int>(q, kState) == 0 && At<int>(q, 0x10) == 1 && !At<int>(q, kThreadJob) && !thread_woken && g_kept == kept + 1 && !strcmp(g_last, "checkpoint"));
    At<int>(q, 0x10) = 0; At<int>(q, kState) = 9; step();
    Check("  on: the same for a delete", At<int>(q, kState) == 0 && At<int>(q, 0x10) == 1 && !thread_woken && At<int>(q, 0x2B0) == 0);
    auto* s = saving.data(); At<uint8_t>(s, 0x824) = 1; At<int>(s, 0x820) = 0x16; // saving is allowed, but another save is busy: it notes that this one waits
    Call(base, kSite[Progress].at[r], s); Check("  on: its progress call does nothing", !At<uint8_t>(s, kProgressWait));
    HoldSaves(false); step(); Call(base, kSite[Progress].at[r], s); Check("  off again: its progress call works", !g_held && At<uint8_t>(s, kProgressWait) == 1);
    At<int>(q, kState) = 5; step(); Check("  off again: the save thread is woken", thread_woken == 1 && At<int>(q, kThreadJob) == 3);
}

int main(int argc, char** argv) {
    HookSaves(nullptr, nullptr); HoldSaves(true);
    Check("a game we do not know: no switch, and it says so", !g_wanted && Has(Told(), "does not know"));
    for (int r = 0; r < 3; r++) {
        const auto& b = game::kBuilds[r]; auto* base = MadeUpGame(b, r); std::vector<uint8_t> object(0x5000); auto* q = object.data();
        const uint32_t queue_at = kSite[Queue].at[r]; const std::vector<uint8_t> before(base + queue_at, base + queue_at + 16);
        g_wanted = g_held = false;
        base[kSite[Board].at[r] ? kSite[Board].at[r] : kSite[Graphics].at[r]] ^= 1; HookSaves(base, &b); HoldSaves(true);
        Check(std::string(b.name) + ": when one place is not what we expect, nothing is changed", g_problem && !g_wanted && !memcmp(before.data(), base + queue_at, 16));
        base[kSite[Board].at[r] ? kSite[Board].at[r] : kSite[Graphics].at[r]] ^= 1; HookSaves(base, &b);
        Check("  the switch can be put in", !g_problem && memcmp(before.data(), base + queue_at, 16));
        Check("  off: every call reaches the game", CallAll(base, r, q, 0, 1));
        auto step = [&] { Call(base, queue_at, q); };
        thread_woken = 0; At<int>(q, kState) = 5; step(); Check("  off: a save goes to the save thread", thread_woken == 1 && At<int>(q, kState) == 6);
        HoldSaves(true); step(); Check("  turned on during a save: that one is finished first, and it says so", !g_held && Has(Told(), "\"wanted\":true,\"held\":false"));
        At<int>(q, kThreadJob) = 0; At<int>(q, kThreadSays) = 1; step(); Check("  then it is on", g_held && At<int>(q, kState) == 0 && Has(Told(), "\"wanted\":true,\"held\":true"));
        thread_woken = 0; g_kept = 0; strcpy_s(reinterpret_cast<char*>(q + kFile), 20, "MSSV02"); At<int>(q, 0x10) = 0; At<int>(q, kState) = 5; step();
        Check("  on: a save is done at once, and nothing is written", At<int>(q, kState) == 0 && At<int>(q, 0x10) == 1 && !thread_woken && Has(Told(), "\"kept\":1,\"last\":\"mission\""));
        At<int>(q, kState) = 9; step(); Check("  on: so is a delete", At<int>(q, kState) == 0 && !thread_woken);
        At<int>(q, kState) = 7; step(); Check("  on: loading is left alone", At<int>(q, kState) == 7); At<int>(q, kState) = 0;
        At<uint8_t>(q, kSettingsWait) = At<uint8_t>(q, kProgressWait) = At<uint8_t>(q, kControlsWait) = 1; At<int>(q, kThreadSays) = 0;
        Check("  on: no other call reaches the game", CallAll(base, r, q, 0, 0));
        Check("  on: nothing is left waiting", !At<uint8_t>(q, kSettingsWait) && !At<uint8_t>(q, kProgressWait) && !At<uint8_t>(q, kControlsWait) && (r == 1 || At<int>(q, kThreadSays) == 1));
        HoldSaves(false); step(); Check("  off again: every call reaches the game", !g_held && CallAll(base, r, q, 0, 1));
        BoardTest(base, b, r); FileTest(); VirtualFree(base, 0, MEM_RELEASE);
    }
    if (argc > 1) RealGame(argv[1]);
    printf("%s\n", bad ? "FAILED" : "ALL PASSED"); return bad;
}
