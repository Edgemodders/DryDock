// Checks the orders for the Alien (plugin/src/alien.cpp). Usage: alien_test.exe [<the game's AI.exe>]
// First with a made-up AI.exe, whose functions are ours. With the real AI.exe, that is also loaded into this program's own memory, never
// started or changed, and its real crouch, stand, step, footstep and attack code runs there on a made-up Alien.
#include "../plugin/src/alien.cpp"
#include <string>
#include <vector>
using namespace drydock;
static int bad = 0;
static void Check(const std::string& what, bool ok) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); bad += !ok; fflush(stdout); }

// What the rest of the plugin would do
static std::string told; static std::vector<std::string> lines; static int held_scores = 0;
namespace drydock {
void Log(const char* format, ...) { char text[600]; va_list a; va_start(a, format); vsnprintf(text, sizeof(text), format, a); va_end(a); lines.push_back(text); }
bool HostConnected() { return true; }
void SendJson(std::string json) { told = std::move(json); }
void HoldScores() { held_scores++; }
}
static std::string Told() { Sleep(260); TellAlien(); AlienFrame(); return told; }
static bool Has(const std::string& text, const char* part) { return text.find(part) != text.npos; }

// The parts of a made-up level: a player and an Alien 5 m away
struct Level {
    std::vector<uint8_t> globals = std::vector<uint8_t>(0x100), manager = globals, player = std::vector<uint8_t>(0x5000), alien = player, human_kind = globals, alien_kind = globals, action = globals, tree = globals, motion = std::vector<uint8_t>(0x400),
        sound = std::vector<uint8_t>(0x400), search = globals, behaviour = globals, targeting = globals, record = std::vector<uint8_t>(0x500);
    void* players[1]; void* table[8]; uint8_t* base; double* clock;
    static void* __fastcall NoName(void*) { return nullptr; }
    explicit Level(uint8_t* b) : base(b) {
        DWORD old; const uint32_t g = game::kBuilds[0].globals, c = game::kBuilds[0].clock;
        VirtualProtect(b + g, 8, PAGE_READWRITE, &old); VirtualProtect(b + c, 0x40, PAGE_READWRITE, &old);
        At<void*>(b, g) = globals.data(); At<uint8_t>(b, g + 4) = 1; At<void*>(globals.data(), 8) = manager.data();
        players[0] = player.data(); At<void*>(manager.data(), 0x80) = players; At<uint32_t>(manager.data(), 0x84) = 1;
        clock = &At<double>(b, c); *clock = 100;
        for (auto& t : table) t = reinterpret_cast<void*>(&NoName);
        for (auto* who : {&player, &alien}) { At<void*>(who->data(), 0) = table; At<uint8_t>(who->data(), kCanCrouch) = 1; }
        At<int>(human_kind.data(), 4) = 3; At<int>(alien_kind.data(), 4) = 1; At<void*>(player.data(), 0x64) = human_kind.data(); At<void*>(alien.data(), 0x64) = alien_kind.data();
        At<float>(alien.data(), kPosition) = 3; At<float>(alien.data(), kPosition + 8) = 4; At<uint32_t>(player.data(), kEntity) = 0x1234; At<uint32_t>(player.data(), kEntity + 4) = 0x5678;
        At<void*>(alien.data(), kAction) = action.data(); Act(56); At<void*>(alien.data(), kTree) = tree.data(); At<int>(tree.data(), 0x54) = 11; At<void*>(alien.data(), kMotion) = motion.data(); At<float>(motion.data(), 0x198) = 1.06f; At<int>(alien.data(), kAware) = 1;
        At<void*>(sound.data(), 0) = alien.data();
        At<void*>(search.data(), 4) = behaviour.data(); At<void*>(behaviour.data(), 0xC8) = targeting.data(); At<void*>(targeting.data(), 0x10) = record.data(); At<void*>(record.data(), 0x42C) = player.data();
    }
    void Act(int a) { At<uint8_t>(action.data(), 0x1A) = uint8_t(a); }
    void Step(std::vector<uint8_t>& who) { *clock += 0.016; Call<void>(kPlace[drydock::Step].at, who.data() + 0x3E2C, who.data()); }
    bool Crouched() { return At<uint8_t>(alien.data(), kCrouched) != 0; }
};

// What the made-up game's functions do
static int steps, crouches, stands, feet, sounds, ambushes, sensed, sensed_how, posted; static void* posted_to;
static void __fastcall MadeStep(void*, void*, uint8_t*) { steps++; }
static void __fastcall MadeCrouch(uint8_t* c) { crouches++; c[kCrouched] = 1; }
static void __fastcall MadeStand(uint8_t* c) { stands++; c[kCrouched] = 0; }
static void __fastcall MadeFeet(void*, void*, int) { feet++; }
static uint32_t __fastcall MadeSound(void*, void*, const void*, const void*, void*, void*, int) { sounds++; return 77; }
static void __fastcall MadeAmbush(void*, void*, const void*, void*) { ambushes++; }
static void __fastcall MadeSensed(void*, void*, int type, uint32_t a, uint32_t b, const float* at, float seen, int, int how, float time, float) { sensed += type == 11 && a == 0x1234 && b == 0x5678 && at[0] == 0 && seen == 1 && time > 99; sensed_how = how; }
static void __fastcall MadePost(void* to, void*, const void* message, int now) { posted += !(uintptr_t(message) & 15) && !now; posted_to = to; }

static void Bytes(uint8_t* p, const char* code) { for (; *code; code += 2, code += *code == ' ') { unsigned v = 0; if (*code != '?') (void)sscanf_s(code, "%2x", &v); *p++ = uint8_t(v); } }
static void Order(const char* json) { AlienOrder(json); }

static uint32_t Play(uint8_t* base, void* self, const char* name, uint32_t id) { struct { uint32_t id; const char* name; } e{id, name}; return Call<uint32_t>(kPlace[Sound].at, self, static_cast<const void*>(&e), static_cast<const void*>(nullptr), static_cast<void*>(nullptr), static_cast<void*>(nullptr), 0); (void)base; }

// With either game: what an order does to an Alien
static void Crawl(Level& l, const char* where) {
    const std::string w = std::string("  ") + where + ": ";
    l.Step(l.alien); Check(w + "without an order it is left alone", !l.Crouched());
    Order("{\"cmd\":\"alien\",\"do\":\"crawl\",\"seconds\":10}");
    l.Step(l.player); Check(w + "the player is never made to crouch", !l.player[kCrouched]);
    for (int a : {65, 78, 8, 36}) { l.Act(a); l.Step(l.alien); } Check(w + "not in an attack, a leap or a vent's mouth", !l.Crouched() && Has(Told(), "\"on\":true,\"left\":10.0"));
    l.Act(56); l.alien[kBackstage] = 1; l.Step(l.alien); Check(w + "not away from the level", !l.Crouched()); l.alien[kBackstage] = 0;
    l.alien[kCanCrouch] = 0; l.Step(l.alien); Check(w + "not when the game says it cannot", !l.Crouched()); l.alien[kCanCrouch] = 1;
    l.Step(l.alien); Check(w + "ordered, it crawls", l.Crouched() && Crawls(l.alien.data()) && Has(Told(), "\"crouched\":true,\"ours\":true"));
    *l.clock += 5; l.Step(l.alien); Check(w + "half way it still does", l.Crouched());
    *l.clock += 5; l.Step(l.alien); l.Step(l.alien); Check(w + "after ten seconds of the game's time it stands", !l.Crouched() && !AnyCrawls() && Has(Told(), "\"on\":false"));
    Order("{\"cmd\":\"alien\",\"do\":\"crawl\",\"seconds\":0}"); l.Step(l.alien); *l.clock += 5000; l.Step(l.alien); Check(w + "without a time it goes on", l.Crouched());
    Order("{\"cmd\":\"alien\",\"do\":\"stand\"}"); l.Step(l.alien); Check(w + "until it is told to stand", !l.Crouched() && !AnyCrawls());
    Order("{\"cmd\":\"alien\",\"do\":\"crawl\"}"); l.Step(l.alien); ForgetAlien(); l.Step(l.alien); Check(w + "it also stands when the host goes away", !l.Crouched());
}

static void MadeUp() {
    auto* base = static_cast<uint8_t*>(VirtualAlloc(nullptr, game::kBuilds[0].image_size, MEM_RESERVE | MEM_COMMIT, PAGE_EXECUTE_READWRITE));
    for (auto& p : kPlace) Bytes(base + p.at, p.code);
    { uint8_t* p = base + kPlace[Search].at; const int32_t far_ = 0x100 - 8; memcpy(p + 4, &far_, 4); Bytes(p + 17, "66 89 46 0C 88 46 0E 5E C3"); Bytes(p + 0x100, "32 C0 C3"); } // asks a function that says no, and then clears what it has
    HookAlien(base, nullptr); Order("{\"do\":\"crawl\"}"); Check("a game we do not know: no orders, and it says so", !g_on && Has(Told(), "does not know"));
    HookAlien(base, &game::kBuilds[1]); Check("another release: the same", Has(Told(), "Steam release only"));
    for (auto& p : kPlace) { base[p.at + 1] ^= 1; const uint8_t first = base[kPlace[0].at]; HookAlien(base, &game::kBuilds[0]); base[p.at + 1] ^= 1; if (!g_problem || base[kPlace[0].at] != first || !Has(Told(), "in the way")) Check(std::string("something else is there: nothing is changed: ") + p.what, false); }
    HookAlien(base, &game::kBuilds[0]);
    bool in = !g_problem; for (int i = 0; i < kHooks; i++) in = in && base[kPlace[i].at] == 0xE9; Check("the orders can be put in", in);
    Level l(base);
    memset(l.search.data() + 8, 1, 7); Call<void>(kPlace[Search].at, l.search.data()); Check("a function that begins with a call still works when it is moved", l.search[8] == 0 && l.search[14] == 0);
    g_before[Step] = (void*)&MadeStep; g_before[Feet] = (void*)&MadeFeet; g_before[Sound] = (void*)&MadeSound; g_before[Ambush] = (void*)&MadeAmbush;
    Jump(base + kCrouch, (void*)&MadeCrouch); Jump(base + kStand, (void*)&MadeStand); Jump(base + kMakeSensed, (void*)&MadeSensed); Jump(base + kPostSensed, (void*)&MadePost);
    Crawl(l, "made up"); Check("  the game's own step always runs, and each crouch had its stand", steps > 15 && crouches == 3 && stands == 3);

    auto step = [&] { Call<void>(kPlace[Feet].at, l.sound.data(), 1); }; feet = 0;
    step(); Check("footsteps: heard while it walks", feet == 1);
    Order("{\"do\":\"crawl\"}"); l.Step(l.alien); step(); Check("footsteps: silent while it crawls", feet == 1 && Has(Told(), "\"steps\":1"));
    Order("{\"do\":\"set\",\"feet\":0}"); step(); Check("footsteps: can be left as they are", feet == 2);
    Order("{\"do\":\"set\",\"feet\":1}"); Check("sounds of its body are heard", Play(base, &l, "Play_Alien_Foley_Walk", 5) == 77 && sounds == 1);
    Order("{\"do\":\"set\",\"rustle\":true}"); Check("until they are turned off, and other sounds stay", Play(base, &l, "Play_Alien_Foley_Walk", 5) == 0 && Play(base, &l, "Play_Alien_Tail_Scrape", 8) == 0 && Play(base, &l, "PLAY_ALIEN_HISS", 6) == 77 && Play(base, &l, "Play_Door", 7) == 77 && sounds == 3 && g_rustles == 2);
    int noted = 0; for (auto& t : lines) noted += Has(t, "sound while it crawls"); Check("each of the Alien's sounds is written down once", noted == 3);
    l.alien[kCrouched] = 0; l.Step(l.alien); Check("when the game stands it up, it goes down again, and that is counted", l.Crouched() && g_again == 1);
    l.alien[kInVent] = 1; l.Step(l.alien); Check("in a vent it is the game's again", !AnyCrawls()); l.alien[kInVent] = 0; l.alien[kCrouched] = 0; l.Step(l.alien); Check("and out of it, it crawls again", Crawls(l.alien.data()));
    *l.clock = 3; l.alien[kCrouched] = 0; l.Step(l.alien); Check("after a load the order holds for the new Alien", Crawls(l.alien.data()));
    Order("{\"do\":\"stand\"}"); l.Step(l.alien); feet = 0; Order("{\"do\":\"set\",\"feet\":2}"); step(); Check("footsteps: can always be silent", feet == 0); Order("{\"do\":\"set\",\"feet\":1,\"rustle\":false}");

    for (int b : {2, 49, 12, 44}) { At<int>(l.tree.data(), 0x54) = 11; Order("{\"do\":\"crawl\"}"); l.Step(l.alien); const bool low = l.Crouched(); At<int>(l.tree.data(), 0x54) = b; l.Step(l.alien); Check("it stays low while it only suspects, and stands up when it attacks or defends itself (" + std::to_string(b) + ")", low && !l.Crouched() && !AnyCrawls() && Has(Told(), "\"on\":false")); }
    Order("{\"do\":\"crawl\"}"); l.Step(l.alien); Check("ordered in the middle of an attack, it waits", !l.Crouched() && g_on); At<int>(l.tree.data(), 0x54) = 8; l.Step(l.alien); Check("and goes down after it", l.Crouched());
    Order("{\"do\":\"set\",\"rise\":false}"); At<int>(l.tree.data(), 0x54) = 2; l.Step(l.alien); Check("it can also be told to stay down in an attack", l.Crouched() && Has(Told(), "\"rise\":false"));
    Order("{\"do\":\"stand\"}"); l.Step(l.alien); Order("{\"do\":\"set\",\"rise\":true}"); At<int>(l.tree.data(), 0x54) = 11;

    Order("{\"do\":\"suspicious\"}"); *l.clock = 100; l.Step(l.alien); l.Step(l.alien); Check("it can be made suspicious, once", sensed == 1 && sensed_how == 1 && posted == 1 && posted_to == l.alien.data() + kSenses);
    Order("{\"do\":\"alerted\"}"); l.Step(l.player); Check("the player is not told", posted == 1); l.Step(l.alien); Check("or alerted", sensed == 2 && sensed_how == 2 && posted == 2);

    static bool found = false; g_before[Search] = (void*)static_cast<void(__fastcall*)(uint8_t*, void*)>([](uint8_t* s, void*) { memset(s + 8, 1, 7); found = true; });
    auto look = [&] { Call<void>(kPlace[Search].at, l.search.data()); return l.search[8] && l.search[14]; };
    Check("attacks: as always", look() && found); Order("{\"do\":\"set\",\"safe\":true}"); Check("attacks: none on the player when it may not", !look() && l.search[15] == 0 && g_attacks == 1);
    At<void*>(l.record.data(), 0x42C) = l.alien.data(); Check("attacks: on others as always", look());
    int vent = 0; auto drop = [&](void* on) { ambushes = 0; Call<void>(kPlace[Ambush].at, &vent, static_cast<const void*>(&vent), on); return ambushes; };
    Check("ambushes: none on the player either", !drop(l.player.data()) && drop(l.alien.data()) == 1); ForgetAlien(); Check("and all is as always when the host goes away", drop(l.player.data()) == 1);
    Check("scores of a game with orders stay off the leaderboards", held_scores > 0);
    At<uint8_t>(base, game::kBuilds[0].globals + 4) = 0; l.Step(l.alien); const std::string t = Told(); Check("without a player nothing breaks", Has(t, "\"distance\":-1") && Has(t, "\"action\":56,\"branch\":11"));
    At<void*>(l.alien.data(), 0x64) = reinterpret_cast<void*>(8); l.Step(l.alien); Check("nor with a character that is half gone", true);
    Sleep(1600); AlienFrame(); Check("without an Alien it says so", !Has(told, "\"here\""));
}

static int pushed, popped;
static void __cdecl Push(void*, void*, int) { pushed++; } static void __cdecl Pop(void*, void*, int) { popped++; }
static void RealGame(const char* path) {
    auto* base = reinterpret_cast<uint8_t*>(uintptr_t(LoadLibraryExA(path, nullptr, DONT_RESOLVE_DLL_REFERENCES)) & ~uintptr_t{0xFFFF});
    const game::Build* b = base ? game::FindBuild(base) : nullptr;
    Check("the real AI.exe is a release we know", b != nullptr); if (!b) return;
    if (b != &game::kBuilds[0]) { HookAlien(base, b); Check("  not the Steam release: no orders", g_problem != nullptr); return; }
    for (auto& p : kPlace) if (!Looks(base + p.at, p.code)) Check(std::string("  its code begins as we expect: ") + p.what, false);
    ForgetAlien(); g_now = 0; HookAlien(base, b); Check("  the orders can be put in", !g_problem); if (g_problem) return;
    auto ours = [&](uint32_t at, void* f) { DWORD old; VirtualProtect(base + at, 16, PAGE_EXECUTE_READWRITE, &old); Jump(base + at, f); };
    ours(0x3E0400, (void*)&Push); ours(0x3E0460, (void*)&Pop); // what tells the animations; it needs a real character
    Level l(base); Crawl(l, "its own code");
    Check("  its own code: the animations were told of each crouch and each stand (" + std::to_string(pushed) + " and " + std::to_string(popped) + ")", pushed > 0 && pushed == popped);
    auto* room = static_cast<uint8_t*>(g_before[Feet]);
    Check("  its own footsteps run from where they were moved to", room && room[0] == 0x55); Call<void>(kPlace[Feet].at, l.sound.data(), 1); // this Alien has no sound part, so it returns at once
    std::vector<uint8_t> audio(0x200), holder(0x40); At<void*>(holder.data(), 0) = audio.data(); (void)Play(base, holder.data(), "Play_Alien_Foley_Walk", 9); Check("  its own sound call runs too", true);
    ours(0x2FBA40, (void*)static_cast<bool(__fastcall*)(void*)>([](void*) { return true; })); ours(0x2D5C60, (void*)static_cast<void(__fastcall*)(uint8_t*)>([](uint8_t* s) { memset(s + 8, 1, 7); }));
    Call<void>(kPlace[Search].at, l.search.data()); const bool had = l.search[8] && l.search[14]; Order("{\"do\":\"set\",\"safe\":true}"); Call<void>(kPlace[Search].at, l.search.data()); Check("  its own attack search: attacks are found, and forgotten when it may not", had && !l.search[8] && !l.search[14]);
    alignas(16) uint8_t message[0x50]; memset(message, 0xCC, sizeof(message)); const float at[3]{1, 2, 3}; Call<void>(kMakeSensed, message, 11, 0x1234u, 0x5678u, static_cast<const float*>(at), 1.0f, 0, 2, 7.0f, 0.5f);
    Check("  its own message says what we mean", At<int>(message, 8) == 11 && At<float>(message, 0x18) == 2 && At<uint32_t>(message, 0x20) == 0x1234 && At<uint32_t>(message, 0x24) == 0x5678 && At<float>(message, 0x28) == 1 && At<float>(message, 0x2C) == 7 && At<float>(message, 0x30) == 0.5f && At<int>(message, 0x34) == 2 && !message[0x38] && message[0x40] == 0xCC);
}

int main(int argc, char** argv) {
    MadeUp();
    if (argc > 1) RealGame(argv[1]);
    printf("%s\n", bad ? "FAILED" : "ALL PASSED"); return bad;
}
