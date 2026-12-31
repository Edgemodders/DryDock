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
static bool xray_watches = false; static int xray_settled = 0; static const uint8_t* xray_drawn = nullptr;
bool XrayWatches() { return xray_watches; }
void XrayDrawn(const uint8_t* c) { xray_drawn = c; }
void XraySettle() { xray_settled++; }
}
static std::string Told() { Sleep(260); TellAlien(); AlienFrame(); return told; }
static bool Has(const std::string& text, const char* part) { return text.find(part) != text.npos; }

// The parts of a made-up level: a player and an Alien 5 m away
struct Level {
    std::vector<uint8_t> globals = std::vector<uint8_t>(0x100), manager = globals, player = std::vector<uint8_t>(0x5000), alien = player, human_kind = globals, alien_kind = globals, action = globals, tree = globals, motion = std::vector<uint8_t>(0x400),
        sound = std::vector<uint8_t>(0x400), search = globals, behaviour = globals, targeting = globals, record = std::vector<uint8_t>(0x500);
    uint32_t groups[9] = {0, 8, 0, 0x66, 2, 0, 0, 0, 0}; void* players[1]; void* table[8]; uint8_t* base; double* clock;
    static void* __fastcall NoName(void*) { return nullptr; }
    explicit Level(uint8_t* b) : base(b) {
        DWORD old; const uint32_t g = game::kBuilds[0].globals, c = game::kBuilds[0].clock;
        VirtualProtect(b + g, 8, PAGE_READWRITE, &old); VirtualProtect(b + c, 0x40, PAGE_READWRITE, &old);
        At<void*>(b, g) = globals.data(); At<uint8_t>(b, g + 4) = 1; At<void*>(globals.data(), 8) = manager.data(); At<void*>(globals.data(), kGroups) = groups;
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

// A made-up room for the made-up rays: a ceiling at `roof` and a wall at x = `wall`, or none
static float roof = 1e6f, wall_x = 1e6f; static int rays, ends; static RayQuery asked;
static bool bringing = false; static float wall_ahead = 1e6f, behind = 1e6f, ground = 0; static int downs; // a made-up room for bringing it: how far a wall is ahead (and to its sides) and behind, and where the floor is
static void __fastcall MadeRay(uint32_t* h, void*, const RayQuery* q) { rays++; asked = *q; if (bringing) { const bool down = q->to[1] < q->from[1] - 1; downs += down; *h = (*h & ~kNoRay) | (down ? 4 : 5); return; } *h = (*h & ~kNoRay) | (q->to[1] > q->from[1] + 1 ? 1 : q->to[0] > q->from[0] ? 2 : 3); }
static float Wall5() { const float x = asked.to[0] - asked.from[0], z = asked.to[2] - asked.from[2], len = std::sqrt(x * x + z * z); return (std::fabs(std::atan2(x, z)) < 0.9f ? wall_ahead : behind) / len; }
static int __fastcall MadeState(uint32_t* h) { const uint32_t n = *h & kNoRay; if (n == 4) return ground > -99 ? kRayHit : 2; if (n == 5) return Wall5() <= 1 ? kRayHit : 2; return (n == 1 && roof < 1e5f) || (n == 2 && wall_x < 1e5f) ? kRayHit : 2; }
static bool __fastcall MadeAnswer(uint32_t* h, void*, RayFound* f) { if (bringing) { f->part = (*h & kNoRay) == 4 ? (asked.from[1] - ground) / (asked.from[1] - asked.to[1]) : Wall5(); return true; } const bool up = (*h & kNoRay) == 1; f->part = up ? (roof - asked.from[1]) / kReach[cling::Ceiling] : (wall_x - asked.from[0]) / kReach[cling::Wall]; f->normal[0] = up ? 0.f : -1.f; f->normal[1] = up ? -1.f : 0.f; return true; }
static void __fastcall MadeEnd(uint32_t* h) { ends++; *h |= kNoRay; }
static float drawn_y, drawn_x; static int drawn, drawn_pose; static void __fastcall MadeWhere(uint8_t* a, void*, int pose) { drawn++; drawn_pose = pose; drawn_x = At<float>(a, kDrawAt); drawn_y = At<float>(a, kDrawAt + 4); }
static void __fastcall MadeDraw(uint8_t* a, void*) { OurWhere(a, nullptr, 7); }

static bool Near(cling::V a, cling::V b, float e = 1e-3f) { return cling::Length(a - b) < e; }
static void Sums() {
    using namespace cling; const Q quarter{0, 0.70710678f, 0, 0.70710678f}; // it looks along x
    const Spot p{{10, 2, 5}, quarter}; Check("sums: it looks along x", Near(Turn(p.turn, {0, 0, 1}), {1, 0, 0}));
    const Surface up{Ceiling, {0, -1, 0}, -5}; Spot h = Hold(p, up, 1);
    Check("sums: on the ceiling it is over the same place, upside down, and goes the same way", Near(h.at, {10, 5, 5}) && Near(Turn(h.turn, {0, 1, 0}), {0, -1, 0}) && Near(Turn(h.turn, {0, 0, 1}), {1, 0, 0}));
    h = Hold(p, up, 0.5f); Check("sums: half way it is on its side", Near(h.at, {10, 3.5f, 5}) && std::fabs(Turn(h.turn, {0, 1, 0}).y) < 1e-3f && Near(Turn(h.turn, {0, 0, 1}), {1, 0, 0})); Check("sums: at the start it is as the game has it", Near(Hold(p, up, 0).at, p.at));
    const Surface side{Wall, {0, 0, -1}, -7}; h = Hold(p, side, 1); // a wall at z = 7
    Check("sums: on a wall its feet are on it and it goes along it", Near(h.at, {10, 2 + kWallHeight, 7}) && Near(Turn(h.turn, {0, 1, 0}), {0, 0, -1}) && Near(Turn(h.turn, {0, 0, 1}), {1, 0, 0}));
    const Surface ahead{Wall, {-1, 0, 0}, -12}; h = Hold(p, ahead, 1); Check("sums: a wall it walks into, it goes up", Near(h.at, {12, 2 + kWallHeight, 5}) && Near(Turn(h.turn, {0, 0, 1}), {0, 1, 0}));
    bool same = true; for (float t = 0; t <= 1; t += 0.1f) same = same && std::fabs(UpTime(Up(t)) - t) < 1e-3f && std::fabs(DownTime(Down(t)) - t) < 1e-3f; Check("sums: up and down join", same);
}

// On the ceiling and on a wall, with made-up rays
static void High(Level& l) {
    auto step = [&](double seconds) { for (double t = 0; t < seconds; t += 0.016) l.Step(l.alien); };
    uint8_t* anim = l.alien.data() + kAnimation; auto draw = [&] { OurDraw(anim, nullptr); };
    At<float>(l.alien.data(), kPosition + 4) = 2; At<float>(anim, kDrawAt) = 3; At<float>(anim, kDrawAt + 4) = 2; At<float>(anim, kDrawAt + 8) = 4; At<float>(anim, kDrawTurn + 12) = 1;
    lines.clear(); Order("{\"do\":\"crawl\"}"); step(1); draw(); Check("on the floor no ray is asked for, and it is drawn where it is", rays == 0 && drawn == 1 && drawn_pose == 7 && drawn_y == 2);
    Order("{\"do\":\"set\",\"where\":1}"); step(1.2); draw(); bool said = false; for (auto& t : lines) said |= Has(t, "finds no ceiling"); Check("without a ceiling it stays on the floor, and the log says so", drawn_y == 2 && said && rays > 10);
    const bool quiet = !xray_drawn; xray_watches = true; draw(); xray_watches = false; Check("the X-ray is told of the Alien's bones, but only when it wants them", quiet && xray_drawn == l.alien.data());
    roof = 5; step(0.3); draw(); const float some = drawn_y; step(1); draw(); Check("under a ceiling it goes up, softly", some > 2.05f && some < 4.9f && std::fabs(drawn_y - 5) < 1e-3f && Has(Told(), "\"where\":1,\"high\":1.00"));
    Check("the game's own place and turn are back after it", At<float>(anim, kDrawAt + 4) == 2 && At<float>(anim, kDrawTurn) == 0 && At<float>(anim, kDrawTurn + 12) == 1 && l.Crouched());
    std::vector<uint8_t> other(0x1000); At<float>(other.data(), kDrawAt + 4) = 9; OurDraw(other.data(), nullptr); Check("nobody else is moved", drawn_y == 9);
    roof = 4.5f; step(0.016); step(0.016); draw(); const float edge = drawn_y; step(2); draw(); Check("a lower ceiling does not make it jump", edge > 4.8f && std::fabs(drawn_y - 4.5f) < 0.01f);
    At<int>(l.tree.data(), 0x54) = 2; step(0.1); draw(); const float falls = drawn_y; step(1); draw(); Check("when it attacks it falls, and stands", falls < 4.5f && falls > 3 && drawn_y == 2 && !l.Crouched() && !g_cling.who && rays == ends);
    At<int>(l.tree.data(), 0x54) = 11; Order("{\"do\":\"crawl\"}"); step(1.5); Order("{\"do\":\"stand\"}"); step(0.2); draw(); const float half = drawn_y; Order("{\"do\":\"crawl\"}"); step(0.016); step(0.016); draw(); Check("told to go up again while it falls, it does not jump", std::fabs(drawn_y - half) < 0.25f && half < 4.49f); step(1.5); draw(); Check("and is up again", std::fabs(drawn_y - 4.5f) < 0.01f);
    wall_x = 5; Order("{\"do\":\"set\",\"where\":2}"); step(3); draw(); Check("from the ceiling to a wall: down first, then onto the wall", std::fabs(drawn_x - 5) < 0.01f && std::fabs(drawn_y - 2 - cling::kWallHeight) < 0.01f);
    wall_x = 1e6f; step(1.5); draw(); Check("where the wall ends, it comes down and crawls on", drawn_y == 2 && drawn_x == 3 && l.Crouched());
    wall_x = 5; step(2); l.alien[kInVent] = 1; step(0.016); draw(); Check("in a vent it is drawn where it is, at once", drawn_y == 2); l.alien[kInVent] = 0; l.alien[kCrouched] = 0;
    step(2); *l.clock = 5; l.alien[kCrouched] = 0; l.Step(l.alien); draw(); Check("after a load it begins again from the floor", drawn_y == 2);
    step(2); ForgetAlien(); step(1.5); draw(); Check("and it comes down when the host goes away", drawn_y == 2 && !l.Crouched() && !g_cling.who && g_where == 0);
    roof = wall_x = 1e6f;
}

// The jump up to the ceiling, and the order to go away
static int plays, loads, clip_steps, set_ends, flag_set; static ClipOrder played; static bool has_set = true, knows = true, loaded = false, takes = true; static uint8_t clip_set[0x60];
static ClipOrder on_player; static uint8_t* player_action = nullptr; static int hurts; static bool out_of_reach = false; // for the grab from the ceiling
static bool __fastcall MadeReach(void*) { return out_of_reach; }
static void __fastcall MadeHurt(uint8_t* who, void*, int amount, const uint8_t* by, int a, int b, int c, int d, int kind, int e, int f) { hurts++; if (amount == 10000 && IsAlien(by) && !a && !b && c == 1 && !d && kind == 0x16 && !e && !f) At<uint16_t>(who, kHealth) = 0; }
static void __fastcall MadePlay(uint8_t* a, void*, const ClipOrder* o, int) { if (a == player_action) { on_player = *o; if (takes) a[0x1A] = kPlaysClip; return; } plays++; clip_steps = 0; played = *o; if (takes) { a[0x1A] = kPlaysClip; a[8] = 0; } }
static void** __cdecl MadeSet(void** out, const Named* n) { out[0] = has_set && (n->name == 4020659628u || n->name == 4166642057u) ? clip_set : nullptr; out[1] = nullptr; return out; }
static bool __fastcall MadeSetLoaded(void* s) { return s == clip_set; } static void __fastcall MadeSetEnd(void*) { set_ends++; }
static bool __fastcall MadeKnown(void*, void*, const Named* clip, const Named* context) { return knows && (clip->name == 3431139550u || clip->name == 3564189967u || clip->name == 3580967586u) && context->name == 2913447899u; } static bool __fastcall MadeLoaded(void*, void*, const Named*, const Named*) { return loaded; }
static bool __fastcall MadeLoad(void*, void*, const Named*, const Named*) { loads++; loaded = true; return true; }
static void __fastcall MadeFlag(uint8_t* c, void*, int flag, bool on) { flag_set++; c[0x423C + flag] = on; }
static bool Said(const char* part) { for (auto& t : lines) if (Has(t, part)) return true; return false; }

static void JumpSums() {
    using namespace cling; bool lands = true, smooth = true, below = true, up = true;
    for (float high = kLow; high <= kHigh; high += 0.1f) {
        const float end = LeapEnds(high); Leaping was = LeapAt(0, high); const Leaping last = LeapAt(end, high); lands = lands && last.much > 0.999f && std::fabs(last.lift.x) + std::fabs(last.lift.z) < 1e-3f && end <= 49 && Length(was.lift) == 0;
        for (float f = 0; f <= end; f += 0.5f) { const Leaping l = LeapAt(f, high); smooth = smooth && Length(l.lift - was.lift) < 0.45f && l.much >= was.much; up = up && l.lift.y >= was.lift.y; below = below && l.lift.y <= high - kReachUp + 1e-3f && (f > kLeaves || l.lift.y == 0); was = l; }
    }
    Check("jump: it ends over its place, turned over, within 49 frames, whatever the ceiling", lands); Check("jump: no step is a leap of its own", smooth); Check("jump: it stays on the floor until frame 25, then only rises, and its hands stay under the ceiling", up && below);
    const Spot p = Lift({{10, 2, 5}, {0, 0.70710678f, 0, 0.70710678f}}, {0, 1, 2}); Check("jump: ahead is where it looks", Near(p.at, {12, 3, 5}));
}
static void Jumps(Level& l) { // as in the game, a clip that has come to its end makes room for another action
    auto step = [&](double seconds) { for (double t = 0; t < seconds; t += 0.016) { l.Step(l.alien); if (l.action[0x1A] == kPlaysClip && ++clip_steps * 0.016 * 30 > played.last) l.Act(56); } };
    uint8_t* anim = l.alien.data() + kAnimation; auto draw = [&] { OurDraw(anim, nullptr); return drawn_y; };
    *l.clock = 100; l.alien[kCrouched] = 0; Order("{\"do\":\"stand\"}"); step(0.1); l.Act(56); At<int>(l.tree.data(), 0x54) = 11; rays = ends = 0; lines.clear(); roof = 5; // 3 m above its feet
    l.Act(65); Order("{\"do\":\"jump\",\"seconds\":10}"); step(0.5); Check("jump: it waits while it attacks, and has the clip loaded once", plays == 0 && loads == 1 && Has(Told(), "\"jump\":1") && draw() == 2);
    l.Act(56); step(0.05); const auto& o = played; Check("jump: then the game plays its clip, on the spot, once", plays == 1 && o.set == 4020659628u && o.clip == 3431139550u && o.times == 1 && o.speed == 1 && o.first == 0 && o.last == 40 && o.flags[0] == 0x58 && o.flags[1] == 0x18 && !o.tell && !o.marker[0] && Has(Told(), "\"jump\":2"));
    step(0.5); const float before = draw(); step(0.4); const float air = draw(); Check("jump: first on the floor, then in the air", before == 2 && air > 2.5f && air < 4.6f && At<float>(anim, kDrawAt + 4) == 2 && !l.Crouched());
    step(0.4); Check("jump: it is on all fours, and drawn at the ceiling", l.Crouched() && Crawls(l.alien.data()) && std::fabs(draw() - 5) < 0.01f && Has(Told(), "\"high\":1.00,\"jump\":0") && g_where == cling::Ceiling && Said("is on the ceiling"));
    l.Act(56); step(3); Check("jump: it crawls on up there", std::fabs(draw() - 5) < 0.01f && l.Crouched()); step(8); Check("jump: and comes down when its time is up", draw() == 2 && !l.Crouched() && !g_cling.who);
    Order("{\"do\":\"jump\"}"); step(1.0); Order("{\"do\":\"stand\"}"); step(0.2); const float called = draw(); step(2); l.Act(56); step(0.5); Check("jump: called off in the air, it falls back and stands", called > 2 && draw() == 2 && !l.Crouched() && !g_cling.who && g_jump.step == NoJump);
    Order("{\"do\":\"jump\"}"); step(0.3); l.Act(65); step(0.1); Check("jump: when the game does something else before it left the floor, it stays there", g_jump.step == NoJump && draw() == 2 && !g_cling.who && Said("called off")); l.Act(56);
    Order("{\"do\":\"jump\"}"); step(1.0); ForgetAlien(); step(3); l.Act(56); step(1); Check("jump: when the host goes away in the middle, it comes down too", draw() == 2 && !l.Crouched() && !g_cling.who);
    Order("{\"do\":\"jump\"}"); step(1.0); *l.clock = 5; step(0.05); Check("jump: a load ends it", draw() == 2 && g_jump.step == NoJump && !g_cling.who); l.Act(56); l.alien[kCrouched] = 0; lines.clear(); rays = ends = 0;
    int n = plays; roof = 11; Order("{\"do\":\"jump\",\"seconds\":3}"); step(11); Check("jump: a ceiling too high: after ten seconds it goes up the old way", plays == n && Said("no ceiling it can reach") && Crawls(l.alien.data())); step(6); Order("{\"do\":\"stand\"}"); step(3);
    roof = 5; takes = false; Order("{\"do\":\"jump\",\"seconds\":3}"); step(1.5); Check("jump: a game that will not play the clip: the old way at once", Said("did not play the clip") && std::fabs(draw() - 5) < 0.01f); takes = true; Order("{\"do\":\"stand\"}"); step(3);
    knows = false; Order("{\"do\":\"jump\"}"); step(1.5); Check("jump: a game without the clip: the same", Said("does not have the clip") && std::fabs(draw() - 5) < 0.01f); knows = true; Order("{\"do\":\"stand\"}"); step(3);
    Check("jump: each set of clips is given back, and each ray", set_ends > 5 && (ends == rays || ends + 1 == rays));
    Order("{\"do\":\"crawl\"}"); step(0.1); const bool low = l.Crouched(); Order("{\"do\":\"away\"}"); step(0.1); Check("away: it stands up, and gets the flag that fire sets, once", low && !l.Crouched() && flag_set == 1 && l.alien[0x4245] == 1);
    At<int>(l.tree.data(), 0x54) = 45; step(0.1); Check("away: the log follows what it does", Said("now in branch 45")); At<int>(l.tree.data(), 0x54) = 11;
    l.alien[kBackstage] = 1; Order("{\"do\":\"away\"}"); step(1.5); l.alien[kBackstage] = 0; step(0.1); Check("away: not when it is away already", flag_set == 1 && Said("away already"));
    roof = 1e6f; ForgetAlien(); step(0.1);
}

// What others notice of the player
static void GrabSums() {
    using namespace cling; const Q turn{0, 0.70710678f, 0, 0.70710678f}; // it looks along x
    bool smooth = true, falls = true, stops = true, met = true;
    for (const Way& w : kGrabs) for (float high = kGrabLow; high <= kHigh; high += 0.2f) {
        const Spot over{{10, 2, 5}, turn}, from = Hold({{11, 2, 5.5f}, {0, 0, 0, 1}}, {Ceiling, {0, -1, 0}, -(2 + high)}, 1);
        const auto hips = [&](float f) { const Spot p = GrabAt(from, over, high, w, f); const float t = std::min(f - w.drop, kFall); const int i = std::min(int(t), 7); return f < w.drop ? p.at + Turn(p.turn, {0, kHipsUp, 0}) : p.at + Turn(p.turn, w.hips[i] + (w.hips[i + 1] - w.hips[i]) * (t - i)); };
        V was = hips(0); for (float f = 0; f <= w.drop + kFall; f += 0.25f) { const V h = hips(f); smooth = smooth && Length(h - was) < 0.25f; falls = falls && h.y - was.y < 0.05f; was = h; }
        met = met && Length(hips(w.drop) - V{10, 2 + high - kHipsUp, 5}) < 1e-3f && Length(GrabAt(from, over, high, w, w.drop + kFall).at - over.at) < 1e-4f && Length(GrabAt(from, over, high, w, 0).at - from.at) < 1e-4f;
        const float end = GrabEnds(w, high); stops = stops && end > w.drop + 2 * kFall && end <= w.frames - 2;
    }
    Check("grab: from the ceiling to the player without a leap, whatever the ceiling", smooth && falls); Check("grab: its hips are at the ceiling at the drop, and it is where the clip has it eight frames later", met);
    Check("grab: it ends when the player's eyes are at the ceiling", stops && std::fabs(GrabEnds(kGrabs[0], 3) - 65.7f) < 0.2f && std::fabs(GrabEnds(kGrabs[1], 3) - 94) < 0.2f);
}
static void Grabs(Level& l) { // as in the game, a clip that has come to its end makes room for another action
    std::vector<uint8_t> act(0x100); player_action = act.data(); At<void*>(l.player.data(), kAction) = act.data(); act[0x1A] = 56; At<uint16_t>(l.player.data(), kHealth) = 100; At<float>(l.player.data(), kFacing) = 1.5707963f;
    int alien_left = 0, player_left = 0; const auto frame = [&] {
        const int a = plays; const bool had = act[0x1A] == kPlaysClip; l.Step(l.alien); *l.clock -= 0.016; l.Step(l.player); if (plays != a) alien_left = int((played.last - played.first) / 30.0f / 0.016f); else if (alien_left > 0 && !--alien_left) l.Act(56);
        if (!had && act[0x1A] == kPlaysClip) player_left = int((on_player.last - on_player.first) / 30.0f / 0.016f); else if (player_left > 0 && !--player_left) act[0x1A] = 1; };
    auto step = [&](double seconds) { for (double t = 0; t < seconds; t += 0.016) frame(); }; uint8_t* anim = l.alien.data() + kAnimation; auto draw = [&] { OurDraw(anim, nullptr); return drawn_y; };
    auto beside = [&](float x) { At<float>(l.alien.data(), kPosition) = At<float>(l.player.data(), kPosition) + x; At<float>(l.alien.data(), kPosition + 8) = At<float>(l.player.data(), kPosition + 8); At<float>(anim, kDrawAt) = At<float>(l.alien.data(), kPosition); At<float>(anim, kDrawAt + 8) = At<float>(l.alien.data(), kPosition + 8); };
    const auto place = std::vector<uint8_t>(l.alien.begin() + kPosition, l.alien.begin() + kPosition + 12); const auto drawn_at = std::vector<uint8_t>(anim + kDrawAt, anim + kDrawAt + 12);
    const float floor = At<float>(l.alien.data(), kPosition + 4) = At<float>(l.player.data(), kPosition + 4); At<float>(anim, kDrawAt + 4) = floor; roof = floor + 3; *l.clock = 1000; loaded = false; lines.clear(); hurts = 0; l.Act(56); At<int>(l.tree.data(), 0x54) = 11; beside(1); step(0.1);
    Order("{\"do\":\"grab\"}"); step(5.2); Check("grab: not when it is not on the ceiling, and it says so", Said("it is not on the ceiling") && g_grab.step == NoGrab && act[0x1A] == 56);
    Order("{\"do\":\"set\",\"where\":1}"); Order("{\"do\":\"crawl\"}"); step(3); Check("grab: off, it only crawls over the player", std::fabs(draw() - roof) < 0.01f && act[0x1A] == 56);
    beside(3); Order("{\"do\":\"set\",\"snatch\":true}"); step(1); Check("grab: on, it waits until the player is beneath", act[0x1A] == 56 && loaded);
    beside(1); out_of_reach = true; step(0.5); const bool hidden = act[0x1A] == 56; out_of_reach = false; l.player[kInVent] = 1; step(0.5); const bool vent = act[0x1A] == 56; l.player[kInVent] = 0; act[0x1A] = 18; step(0.5); const bool scene = g_grab.step == NoGrab; act[0x1A] = 56; Order("{\"do\":\"set\",\"safe\":true}"); step(0.5); const bool safe = act[0x1A] == 56; Order("{\"do\":\"set\",\"safe\":false}");
    Check("grab: not a player who hides, is in a vent or in a scene, nor when it cannot grab you", hidden && vent && scene && safe); const int before = plays; held_scores = 0;
    frame(); Check("grab: first the player's clip, with the view led by it", act[0x1A] == kPlaysClip && on_player.set == 4166642057u && on_player.clip == 3564189967u && on_player.first == 0 && on_player.last == 75 && on_player.blend == 1 && on_player.flags[0] == 0 && on_player.flags[1] == 0x68 && plays == before && held_scores == 1 && Has(Told(), "\"grab\":2"));
    At<int>(l.tree.data(), 0x54) = 2; std::memset(l.search.data() + 8, 1, 7); OurSearch(l.search.data(), nullptr); const bool none = !l.search[8] && !l.search[14]; step(0.95); Check("grab: it crawls over the player in that second, and no other attack comes between", none && l.Crouched() && std::fabs(draw() - roof) < 0.02f && std::fabs(drawn_x - At<float>(l.player.data(), kPosition)) < 0.02f && plays == before); At<int>(l.tree.data(), 0x54) = 11;
    step(0.15); Check("grab: then it drops, with its own clip from that moment on", plays == before + 1 && played.set == 4020659628u && played.clip == 3564189967u && played.first == 32 && played.last == 93 && played.blend == 0 && played.flags[1] == 0x28 && Has(Told(), "\"grab\":3"));
    step(0.4); Check("grab: it is drawn from the player's place, as in a vent", std::fabs(draw() - floor) < 1e-3f && std::fabs(drawn_x - At<float>(l.player.data(), kPosition)) < 1e-3f && hurts == 0);
    step(0.7); Check("grab: at the ceiling the player dies, once", hurts == 1 && At<uint16_t>(l.player.data(), kHealth) == 0 && Said("it got you")); step(1.5); Check("grab: and it is over", g_grab.step == NoGrab && !g_grabs && !g_drawn.who && hurts == 1);
    At<uint16_t>(l.player.data(), kHealth) = 100; act[0x1A] = 56; player_left = 0; step(2); Check("grab: it rests before the next", act[0x1A] == 56); Order("{\"do\":\"set\",\"snatch\":false,\"spare\":true}"); beside(3); step(1); lines.clear();
    Order("{\"do\":\"grab\"}"); step(0.1); Check("grab: when asked, from farther off, the other way", act[0x1A] == kPlaysClip && on_player.clip == 3580967586u && (on_player.last == 93 || on_player.last == 94)); step(4); Check("grab: spared, the player lives, and it is on the ceiling again", hurts == 1 && At<uint16_t>(l.player.data(), kHealth) == 100 && Said("and let go") && !g_drawn.who && std::fabs(draw() - roof) < 0.02f && std::fabs(drawn_x - At<float>(l.alien.data(), kPosition)) < 0.02f);
    beside(6); Order("{\"do\":\"grab\"}"); step(5.2); Check("grab: not from too far", Said("you are not beneath it")); beside(1);
    Order("{\"do\":\"grab\"}"); step(0.5); act[0x1A] = 5; player_left = 0; step(0.1); Check("grab: it is called off when something else happens to the player", Said("something else happened") && !g_drawn.who && !g_grabs); act[0x1A] = 56;
    Order("{\"do\":\"grab\"}"); step(0.5); *l.clock = 5; step(0.1); Check("grab: a load ends it", g_grab.step == NoGrab && !g_drawn.who && !g_grabs); l.alien[kCrouched] = 0; l.Act(56); act[0x1A] = 56; player_left = 0; step(2);
    takes = false; Order("{\"do\":\"grab\"}"); step(0.2); Check("grab: a game that will not play the clip", Said("did not play the clip") && g_grab.step == NoGrab); takes = true; knows = false; Order("{\"do\":\"grab\"}"); step(0.2); Check("grab: a game without the clips", Said("does not have its clips")); knows = true;
    Order("{\"do\":\"grab\"}"); step(0.5); for (double t = 0; t < 1.3; t += 0.016) l.Step(l.player); Check("grab: it is over when the Alien is gone", g_grab.step == NoGrab && !g_drawn.who); act[0x1A] = 56;
    Order("{\"do\":\"stand\"}"); ForgetAlien(); l.Act(56); step(2); *l.clock = 3; l.Step(l.alien); std::memcpy(l.alien.data() + kPosition, place.data(), 12); std::memcpy(anim + kDrawAt, drawn_at.data(), 12); roof = 1e6f; At<void*>(l.player.data(), kAction) = nullptr; player_action = nullptr; loaded = false; At<float>(l.player.data(), kFacing) = 0; l.alien[kCrouched] = 0; ForgetAlien(); g_said[0] = 0;
}

static float let_more; static int let_least, let_how; static int let_in, forgot; static void* forgot_who; static uint32_t __fastcall MadeNotice(uint8_t*, void*, uint32_t at, uint32_t, float more, int, int how, int least, uint32_t, uint32_t, uint32_t time) { let_in += at == 11 && how == 9 && time == 0x41200000; let_more = more; let_how = how; let_least = least; return 1; }
static void __fastcall MadeForget(void* behaviour) { forgot++; forgot_who = behaviour; }
struct Sense1 { // one sense of the Alien for the player, as the game has it
    std::vector<uint8_t> self = std::vector<uint8_t>(0x80), owner = self, record = std::vector<uint8_t>(0x500), memory = std::vector<uint8_t>(0x100); void* table[4]; uint8_t* base;
    static inline uint8_t* the_record; static void* __fastcall Record(void*) { return the_record; } static bool __fastcall No(void*) { return false; }
    Sense1(Level& l) : base(l.base) {
        table[0] = table[1] = table[3] = (void*)&No; table[2] = (void*)&Record; the_record = record.data(); At<void*>(owner.data(), 0) = table; At<void*>(owner.data(), 8) = l.alien.data(); At<void*>(record.data(), 0x42C) = l.player.data();
        self[0x72] = 1; self[0x70] = 1; At<void*>(self.data(), 0x68) = owner.data(); At<void*>(l.alien.data(), 0x34D4) = memory.data(); memory[0xB4] = memory[0xB5] = 1; At<float>(memory.data(), 0xA0) = 5; At<float>(memory.data(), 0x98) = 1;
    }
    uint32_t Of(int sense) { At<float>(self.data(), 0x54) = 0; return Call<uint32_t>(kPlace[Notice].at, self.data(), 11u, 0u, 0u, sense, 9u, 0u, 0u, 0u, 0x41200000u) & 0xFF; } // level 9 is none, so the game's own code only notes the time and stops
};
static void Notices(Level& l) {
    Sense1 s(l); auto senses = [&] { int n = 0; for (int i = 0; i < 8; i++) n += s.Of(i) << i; return n; }; let_in = forgot = 0; std::vector<uint8_t> brain(0x100); At<void*>(l.alien.data(), kBehaviour + 0xF4) = brain.data();
    Check("notice: as always, all of it", senses() == 0xFF && let_in == 8 && Has(Told(), "\"notice\":0")); const int held = held_scores;
    Order("{\"do\":\"set\",\"notice\":1}"); Check("notice: by sound: all but sight and torch light", senses() == (0xFF & ~0x41) && Has(Told(), "\"notice\":1") && held_scores > held);
    Order("{\"do\":\"set\",\"notice\":2}"); Check("notice: never: nothing", senses() == 0 && Has(Told(), "\"notice\":2") && g_unnoticed == 10);
    l.Step(l.player); l.Step(l.alien); Check("notice: the Alien forgets what it knew, the player nothing", forgot == 1 && forgot_who == l.alien.data() + kBehaviour); for (int i = 0; i < 20; i++) l.Step(l.alien); const int f = forgot; for (int i = 0; i < 20; i++) l.Step(l.alien); Check("notice: only for a moment", f < 10 && forgot == f);
    At<void*>(s.record.data(), 0x42C) = l.alien.data(); Check("notice: others are noticed as always", senses() == 0xFF); At<void*>(s.record.data(), 0x42C) = nullptr; Check("notice: nobody there", senses() == 0xFF); At<void*>(s.record.data(), 0x42C) = l.player.data();
    s.self[0x72] = 0; Check("notice: a place or a thing too", senses() == 0xFF); s.self[0x72] = 1; At<void*>(s.self.data(), 0x68) = nullptr; Check("notice: a broken one is the game's business", senses() == 0xFF); At<void*>(s.self.data(), 0x68) = s.owner.data();
    // the way the game goes for a message such as our "you sense the player": a call from its own place
    uint8_t* p = l.base + 0x32AB30; Bytes(p, "FF 74 24 24 FF 74 24 24 FF 74 24 24 FF 74 24 24 FF 74 24 24 FF 74 24 24 FF 74 24 24 FF 74 24 24 FF 74 24 24 E8"); At<int32_t>(p, 37) = int32_t(kPlace[Notice].at) - (0x32AB30 + 41); Bytes(p + 41, "C2 24 00");
    auto hint = [&] { return Call<uint32_t>(0x32AB30, s.self.data(), 11u, 0u, 0u, 0, 9u, 0u, 0u, 0u, 0x41200000u); };
    g_told_at = 0; Check("notice: a level's own hint does not give the player away", hint() == 0); Order("{\"do\":\"alerted\"}"); l.Step(l.alien); Check("notice: but our button does, for a moment", hint() == 1 && senses() == 0); g_told_at = GetTickCount() - 1500; Check("notice: and not later", hint() == 0);
    ForgetAlien(); Check("notice: as always when the host goes away", senses() == 0xFF); At<void*>(l.alien.data(), kBehaviour + 0xF4) = nullptr; Order("{\"do\":\"set\",\"notice\":2}"); l.Step(l.alien); Check("notice: an Alien without a memory has nothing to forget", forgot == f); ForgetAlien(); sensed = posted = 0;
}

// It goes down by itself, and notices less while it crawls
static uint32_t Play(uint8_t* base, void* self, const char* name, uint32_t id);
static void Habits(Level& l) {
    auto step = [&](double seconds) { for (double t = 0; t < seconds; t += 0.016) l.Step(l.alien); }; auto speed = [&](float v) { At<float>(l.motion.data(), 0x198) = v; }; auto branch = [&](int b) { At<int>(l.tree.data(), 0x54) = b; };
    At<int>(l.alien.data(), kAware) = 0; branch(1); speed(0); step(0.1); Order("{\"do\":\"habit\",\"enabled\":true,\"chance\":100,\"seconds\":5,\"aware\":100}"); step(1); Check("habit: while it noticed nothing, it stays up", !l.Crouched());
    At<int>(l.alien.data(), kAware) = 1; speed(3); step(1); Check("habit: nor while it runs", !l.Crouched()); held_scores = 0; speed(0.4f); l.Step(l.alien); Check("habit: once it slows down, it goes down by itself, and scores are held", l.Crouched() && g_by_itself && held_scores == 1 && Has(Told(), "\"itself\":true,\"downs\":1,\"stays\":0"));
    feet = 0; Call<void>(kPlace[Feet].at, l.sound.data(), 1); sounds = 0; const bool quiet = Play(l.base, &l, "Play_Alien_Foley_Walk", 5) == 0 && Play(l.base, &l, "PLAY_ALIEN_HISS", 6) == 77; Check("habit: it is silent then, but for its voice", !feet && quiet);
    step(4.5); const bool low = l.Crouched(); step(0.7); Check("habit: it gets up after its time", low && !l.Crouched() && !g_by_itself && Play(l.base, &l, "Play_Alien_Foley_Walk", 5) == 77); step(18); const bool up = !l.Crouched(); step(3); Check("habit: and rests before the next time", up && l.Crouched());
    branch(2); l.Step(l.alien); Check("habit: it stands up to attack", !l.Crouched() && !g_on); step(25); Check("habit: and does not go down in an attack", !l.Crouched()); branch(1); step(0.1); Check("habit: but after it", l.Crouched());
    l.alien[kInVent] = 1; l.Step(l.alien); l.alien[kInVent] = 0; l.alien[kCrouched] = 0; step(5); Check("habit: a vent ends it", !l.Crouched() && !g_on); step(18); Check("habit: ... until the next time", l.Crouched());
    Order("{\"do\":\"habit\",\"enabled\":false}"); l.Step(l.alien); Check("habit: turned off, it stands up at once", !l.Crouched()); step(30); Check("habit: and stays up", !l.Crouched());
    Order("{\"do\":\"crawl\"}"); l.Step(l.alien); Order("{\"do\":\"habit\",\"enabled\":true,\"chance\":0}"); Order("{\"do\":\"habit\",\"enabled\":false}"); l.Step(l.alien); Check("habit: an order to crawl is not its business", l.Crouched()); Order("{\"do\":\"stand\"}"); l.Step(l.alien);
    ForgetAlien(); Order("{\"do\":\"habit\",\"enabled\":true,\"chance\":0,\"seconds\":2}"); step(100); Check("habit: with no chance it never does", !l.Crouched() && g_habit.downs == 0 && g_habit.stays >= 4);
    Order("{\"do\":\"habit\",\"chance\":50}"); int before = -1, runs = 0; for (int i = 0; i < 400; i++) { *l.clock += 25; step(0.05); *l.clock += 3; step(0.05); runs += int(g_habit.downs) != before; before = int(g_habit.downs); } const int all = int(g_habit.downs + g_habit.stays); Check("habit: at 50% it is about every other time (" + std::to_string(g_habit.downs) + " of " + std::to_string(all) + ")", all > 300 && g_habit.downs > all * 0.38 && g_habit.downs < all * 0.62 && runs > 50);

    ForgetAlien(); step(0.1); Sense1 s(l); auto senses = [&] { int n = 0; for (int i = 0; i < 8; i++) n += s.Of(i) << i; return n; }; auto of = [&](int sense, int how, int least) { return Call<uint32_t>(kPlace[Notice].at, s.self.data(), 11u, 0u, 0.4f, sense, how, least, 0u, 0u, 0x41200000u); };
    Order("{\"do\":\"habit\",\"enabled\":true,\"chance\":0,\"aware\":0}"); step(0.1); Check("aware: blind while it crawls, but not while it stands", senses() == 0xFF); Order("{\"do\":\"crawl\"}"); step(0.1); Check("aware: blind: it only feels: damage, touch and flame", senses() == 0x38 && Has(Told(), "\"missed\":5"));
    At<void*>(s.owner.data(), 8) = l.player.data(); Check("aware: others see and hear as always", senses() == 0xFF); At<void*>(s.owner.data(), 8) = l.alien.data();
    Order("{\"do\":\"habit\",\"aware\":50}"); of(0, 0, -1); const float half = let_more; of(3, 0, -1); const float hurt = let_more; of(2, 2, 2); const int least = let_least; of(4, 2, 2); Check("aware: half: its senses fill half as fast, and what would alert it makes it suspicious", std::fabs(half - 0.2f) < 1e-6f && hurt == 0.4f && least == 1 && let_least == 2);
    Order("{\"do\":\"habit\",\"aware\":75}"); of(2, 2, 2); Check("aware: more than half: it can still be alerted", let_least == 2 && std::fabs(let_more - 0.3f) < 1e-6f); Order("{\"do\":\"habit\",\"aware\":100}"); of(0, 0, -1); Check("aware: as always", let_more == 0.4f);
    Order("{\"do\":\"habit\",\"aware\":0}"); Order("{\"do\":\"stand\"}"); step(0.1); Check("aware: and all of it when it is up again", senses() == 0xFF); Order("{\"do\":\"crawl\"}"); step(0.1); ForgetAlien(); Check("aware: as always when the host goes away", senses() == 0xFF); step(0.1);
    At<void*>(l.alien.data(), 0x34D4) = nullptr; At<int>(l.alien.data(), kAware) = 1; speed(1.06f); branch(11); sensed = posted = 0;
}

// The X-ray makes a noise
static void Noises(Level& l) {
    sensed = posted = 0; AlienHears(10); for (int i = 0; i < 30; i++) { l.Step(l.player); l.Step(l.alien); } Check("noise: an Alien 5 m away hears it once, and is suspicious", posted == 1 && sensed == 1 && sensed_how == 1 && posted_to == l.alien.data() + kSenses);
    AlienHears(4); for (int i = 0; i < 30; i++) l.Step(l.alien); Check("noise: too far away for this one", posted == 1); l.alien[kBackstage] = 1; AlienHears(10); for (int i = 0; i < 30; i++) l.Step(l.alien); l.alien[kBackstage] = 0; Check("noise: nor out of the level", posted == 1);
    std::vector<uint8_t> two = l.alien; AlienHears(10); for (int i = 0; i < 30; i++) { l.Step(l.alien); l.Step(two); } Check("noise: two Aliens both hear it", posted == 3);
    AlienHears(10); Sleep(1100); l.Step(l.alien); Check("noise: one that comes later does not", posted == 3); sensed = posted = 0;
}

// The Alien against androids
struct Attacks { // an attack search of one character, with one attack for the player, one for people and one for androids
    std::vector<uint8_t> self = std::vector<uint8_t>(0x1D8), brain = std::vector<uint8_t>(0x140), list = std::vector<uint8_t>(0x10), each = std::vector<uint8_t>(3 * 0x84);
    explicit Attacks(void* owner) {
        At<void*>(self.data(), 4) = brain.data(); At<void*>(brain.data(), kOwner) = owner; At<void*>(self.data(), 0x1C0) = list.data(); At<void*>(list.data(), 4) = each.data(); At<int>(list.data(), 8) = 3;
        for (int i = 0; i < 3; i++) { At<int>(each.data(), i * 0x84 + 8) = 1; At<int>(each.data(), i * 0x84 + 0xC) = i == 0 ? 1 : i == 1 ? kNpcTarget : kAndroidTarget; each[i * 0x84 + 0x12] = 1; }
    }
    int Fit(int target) { Call<void>(kPlace[Match].at, self.data(), 1u, 1u, target); int n = 0; for (int i = 0; i < 3; i++) n |= (self[0x20 + i * 0x10] & 4 ? 1 : 0) << i; return n; } // which of the three fit
};
static void Androids(Level& l, const std::string& w) {
    uint32_t(&g)[9] = l.groups; Attacks alien(l.alien.data()), other(l.player.data()), nobody(nullptr); uint32_t all[9]; memcpy(all, g, sizeof(all)); const uint32_t before = g[3]; const int held = held_scores; lines.clear();
    l.Step(l.alien); Check(w + "without the switch the table is left alone, and no attack fits an android but its own", g[3] == before && alien.Fit(4) == 4 && alien.Fit(5) == 2 && alien.Fit(1) == 1);
    Order("{\"do\":\"set\",\"androids\":true}"); l.Step(l.player); uint32_t rest = 0; for (int i = 0; i < 9; i++) if (i != 3) rest |= g[i] ^ all[i];
    Check(w + "with it, androids are its enemies, and nothing else changes", g[3] == (before | 16) && !rest && Has(Told(), "\"androids\":true") && held_scores > held && Said("androids are its enemies"));
    Check(w + "its attacks on people fit an android then, and the others as before", alien.Fit(4) == 2 && alien.Fit(5) == 2 && alien.Fit(1) == 1 && alien.Fit(8) == 0 && Said("looks for an attack on an android"));
    Check(w + "for anybody else an android stays an android", other.Fit(4) == 4 && nobody.Fit(4) == 4);
    g[3] = before; l.Step(l.alien); Check(w + "when a level's script puts the table back, it is changed again", g[3] == (before | 16) && Said("the game had put that back"));
    uint32_t fresh[9]{}; fresh[3] = before; At<void*>(l.globals.data(), kGroups) = fresh; l.Step(l.alien); Check(w + "and in another table too", fresh[3] == (before | 16)); At<void*>(l.globals.data(), kGroups) = g; g[3] = before; l.Step(l.alien);
    Order("{\"do\":\"set\",\"androids\":false}"); l.Step(l.alien); Check(w + "turned off, all is as before", g[3] == before && alien.Fit(4) == 4 && Has(Told(), "\"androids\":false"));
    g[3] = before | 16; Order("{\"do\":\"set\",\"androids\":true}"); l.Step(l.alien); Order("{\"do\":\"set\",\"androids\":false}"); l.Step(l.alien); Check(w + "a level that made them enemies itself keeps that", g[3] == (before | 16)); g[3] = before;
    Order("{\"do\":\"set\",\"androids\":true}"); l.Step(l.alien); ForgetAlien(); l.Step(l.alien); Check(w + "and it ends when the host goes away", g[3] == before && alien.Fit(4) == 4);
    Order("{\"do\":\"set\",\"androids\":true}"); At<void*>(l.globals.data(), kGroups) = nullptr; l.Step(l.alien); At<void*>(l.globals.data(), kGroups) = g; ForgetAlien(); l.Step(l.alien); Check(w + "without a table nothing breaks", g[3] == before);
    Order("{\"do\":\"fight\",\"androids\":true}"); l.Step(l.alien); const bool kept = g[3] == (before | 16) && alien.Fit(4) == 2 && Has(Told(), "\"androids\":false") && Has(Told(), "\"hunts\":true"); Order("{\"do\":\"set\",\"androids\":true}"); Order("{\"do\":\"set\",\"androids\":false}"); l.Step(l.alien); const bool still = g[3] == (before | 16);
    Order("{\"do\":\"set\",\"androids\":true}"); Order("{\"do\":\"fight\",\"androids\":false}"); l.Step(l.alien); Check(w + "the player's setting does the same, and neither switch turns the other off", kept && still && g[3] == (before | 16)); Order("{\"do\":\"set\",\"androids\":false}"); l.Step(l.alien); const bool off = g[3] == before; Order("{\"do\":\"fight\",\"androids\":true}"); l.Step(l.alien); ForgetAlien(); l.Step(l.alien); Check(w + "and it too ends when the host goes away", off && g[3] == before);
}
// The shotgun. The made-up game's gauge and its fall work as the game's own: what waits is added, a full gauge starts the clip and is emptied, and the clip ends by itself or when told
static int shots, save_kind; static void __fastcall MadeShot(uint8_t* self, void*, const uint8_t* hit) { shots++; auto* who = At<uint8_t*>(self, kHitWho); if (auto* g = At<uint8_t*>(who, kStunGauge)) At<float>(g, kComesIn) += *reinterpret_cast<const float*>(hit + 0x30); }
static int __fastcall MadeSaveKind(void*, void*, void*) { return save_kind; }
static void StunRules() {
    using namespace stun; Rules r{EachHit, true, 3}; State s; const double dt = 0.02;
    // How long it lies there, with a made-up game, and how often it falls. always: the gauge is emptied in each step while it lies there, as the real tree does it, or only once at the start. gap: steps between two clips. real: how long the clip really is
    auto falls = [&](double seconds, bool always, int gap, double real) {
        r = {EachHit, false, seconds}; s = {}; double t = 10, clip = -1, from = -1, to = -1; bool full = false; int times = 0, pause = 0, order = Nothing; s.Hit(r, t, true, false);
        for (; t < 60; t += dt) {
            order = s.Step(r, t, clip >= 0); if (order == Fill) full = true; if (order == Drain || order == End) full = false;
            if (clip >= 0 && (order == End || t - clip >= real)) { clip = -1; pause = gap; }
            if (clip >= 0) { if (always) full = false; } else if (pause > 0) pause--; else if (full) { clip = t; full = false; times++; if (from < 0) from = t; to = -1; }
            if (clip < 0 && from >= 0 && to < 0) to = t;
        }
        return std::pair{to - from, times}; };
    bool fits = true; std::string all; for (double want : {1.0, 2.0, 3.0, 4.0, 5.0, 7.0, 10.0, 15.0, 30.0}) { char text[40]; snprintf(text, sizeof(text), " %.0f:", want); all += text; for (int k = 0; k < 8; k++) { const auto [is, times] = falls(want, k & 1, k & 2 ? 3 : 0, k & 4 ? 3.0 : kClip); fits = fits && is > want - kWorth - 0.05 && is < want + 0.1 && times >= 1 && times <= int(std::ceil(want / 3.0)) + 1; snprintf(text, sizeof(text), " %.1f", is); if (k == 1 || k == 7) all += text; } }
    Check("stun rules: it lies there for as long as set, or up to half a second less, whichever way the game does it:" + all, fits);
    r = {EachHit, true, 3}; s = {}; const bool first = s.Hit(r, 1, true, false), more = s.Hit(r, 1.1, true, false); s.Step(r, 1.2, true); const bool lies = s.Hit(r, 2, true, true); s.Step(r, 4.4, false); const bool again = s.Hit(r, 5, true, false); s.Saved(); s.Saved(); const bool saved = s.Hit(r, 6, true, false);
    s.Step(r, 6.1, true); s.Step(r, 9.4, false); Check("stun rules: one, and one more for each save station, never two", first && !more && !lies && !again && saved && !s.Hit(r, 10, true, false) && s.count == 2);
    s.Again(); Check("stun rules: a load gives it back", s.Hit(r, 11, true, false)); int w = Nothing; for (double t = 11; t < 13.1; t += dt) w = s.Step(r, t, false) == Drain ? Drain : w; Check("stun rules: one that could not be used is not lost", w == Drain && !s.waits && s.ready);
    Check("stun rules: none in a vent or a scene, and it uses nothing up", !s.Hit(r, 20, false, false) && s.ready); r.hits = NoHit; const bool never = s.Hit(r, 21, true, false); r.hits = ByGame; Check("stun rules: none when off, or when the game does it", !never && !s.Hit(r, 22, true, false));
}
static void Stuns(Level& l) {
    std::vector<uint8_t> gauge(0x80), part(0x40), hit(0x60); for (int i = 0; i < 6; i++) At<float>(gauge.data(), 4 + i * 4) = float(i ? 50 + i * 10 : 0); At<void*>(l.alien.data(), kStunGauge) = gauge.data(); At<void*>(part.data(), kHitWho) = l.alien.data();
    float &has = At<float>(gauge.data(), kAmount), &in = At<float>(gauge.data(), kComesIn); double fell = -1; int falls = 0; const float full = At<float>(gauge.data(), kFullAt);
    auto frame = [&] { l.Step(l.alien); has = std::clamp(has + in, 0.0f, full); in = 0; auto lies = [&] { return fell >= 0; }; if (lies() && (*l.clock - fell >= 3.2 || (l.action[8] & 6))) { fell = -1; l.action[8] = 0; l.Act(56); At<int>(l.tree.data(), 0x54) = 1; } if (!lies() && has >= full) { fell = *l.clock; falls++; l.Act(kStunned); At<int>(l.tree.data(), 0x54) = 44; } if (lies()) has = 0; };
    auto shot = [&](int ammo, float stuns) { At<uint16_t>(hit.data(), kAmmo) = uint16_t(ammo); At<float>(hit.data(), 0x30) = stuns; Call<void>(kPlace[Shot].at, part.data(), static_cast<const void*>(hit.data())); };
    auto lies = [&](double most = 60) { double t = 0; for (; t < most && fell < 0; t += 0.016) frame(); const double from = *l.clock; for (; t < most && fell >= 0; t += 0.016) frame(); return fell < 0 ? *l.clock - from : -1; }; auto wait = [&](double s) { for (double t = 0; t < s; t += 0.016) frame(); };
    shots = 0; frame(); shot(4, 112); frame(); Check("stun: as always: the game does what it did", shots == 1 && falls == 1); lies(); shot(4, 20); frame(); wait(1); Check("stun: as always: and a weak hit does not", falls == 1 && has == 20); has = 0;
    lines.clear(); held_scores = 0; Order("{\"do\":\"fight\",\"stun\":2}"); shot(4, 112); const bool out = in == 0; frame(); wait(3); Check("stun: off: a shotgun never stuns it", out && falls == 1 && shots == 3 && Said("no stun, as set") && held_scores == 1 && Has(Told(), "\"stun\":2")); shot(9, 112); wait(1); shot(5, 112); wait(1); Check("stun: off: with none of its ammo", falls == 1);
    shot(18, 112); frame(); Check("stun: off: other weapons do as always", falls == 2); lies(); shot(11, 112); frame(); Check("stun: off: and so do other people's shotguns", falls == 3); lies();
    falls = 0; Order("{\"do\":\"fight\",\"stun\":1,\"seconds\":8}"); shot(4, 0); double t = lies(12); Check("stun: on: any hit stuns, for the time that is set (" + std::to_string(t) + " s)", falls == 3 && Said("is stunned")); wait(5); Check("stun: on: and then it is up again", falls == 3 && fell < 0 && has == 0);
    falls = 0; shot(9, 0); frame(); frame(); wait(2.1); const bool told_ = Has(Told(), "\"stunned\":5."); shot(4, 112); shot(4, 112); frame(); double all = 2.1; for (; all < 20 && (fell >= 0 || has > 0 || g_stun.runs); all += 0.016) frame(); Check("stun: on: more hits make it no longer (" + std::to_string(all) + " s)", told_ && std::fabs(all - 8) < 0.7 && falls == 3 && Said("stunned already"));
    Order("{\"do\":\"fight\",\"seconds\":1}"); falls = 0; shot(4, 0); t = lies(5); Check("stun: a short one ends early, the way the game ends it", std::fabs(t - 1) < 0.1 && falls == 1); wait(1);
    Order("{\"do\":\"fight\",\"seconds\":3,\"saves\":true}"); falls = 0; shot(4, 0); lies(5); wait(1); shot(4, 112); wait(3); Check("stun: by saves: one, and then none", falls == 1 && Said("no stun left") && Has(Told(), "\"ready\":false"));
    save_kind = 2; Call<int>(kSaveCall + 5 + At<int32_t>(l.base, kSaveCall + 1), nullptr, static_cast<void*>(nullptr)); wait(0.1); shot(4, 0); wait(3); const bool no = falls == 1; save_kind = 1; for (int i = 0; i < 3; i++) Call<int>(kSaveCall + 5 + At<int32_t>(l.base, kSaveCall + 1), nullptr, static_cast<void*>(nullptr)); wait(0.1);
    const bool ready = Has(Told(), "\"ready\":true"); shot(4, 0); lies(5); wait(1); shot(4, 0); wait(3); Check("stun: by saves: a checkpoint gives none back, a save station gives one, and three of them no more", no && ready && falls == 2);
    *l.clock = 50; wait(0.1); shot(4, 0); lies(5); Check("stun: by saves: a load gives one back", falls == 3); save_kind = 1; Call<int>(kSaveCall + 5 + At<int32_t>(l.base, kSaveCall + 1), nullptr, static_cast<void*>(nullptr)); wait(0.1);
    l.alien[kInVent] = 1; shot(4, 0); wait(2.5); l.alien[kInVent] = 0; l.alien[kCrouched] = 0; const bool vent = falls == 3 && g_stun.ready; l.Act(kPlaysClip); shot(4, 0); wait(0.5); l.Act(56); wait(1); Check("stun: not in a vent or a scene, and that uses none up", vent && falls == 3 && g_stun.ready);
    At<int>(l.tree.data(), 0x54) = 1; Order("{\"do\":\"crawl\"}"); wait(0.1); const bool low = l.Crouched(); shot(4, 0); wait(0.2); Check("stun: a crawl ends with it", low && !l.Crouched() && falls == 4); lies(5);
    save_kind = 1; Call<int>(kSaveCall + 5 + At<int32_t>(l.base, kSaveCall + 1), nullptr, static_cast<void*>(nullptr)); wait(0.1); shot(4, 0); l.Step(l.alien); const bool fills = in > 0; ForgetAlien(); in = 0; l.Step(l.alien); wait(4); Check("stun: when the host goes away, the game's own way is back", fills && falls == 4 && has == 0 && !g_stun.waits); shot(4, 112); frame(); Check("stun: ... for the next hit too", falls == 5); lies(5);
    { Order("{\"do\":\"fight\",\"stun\":1,\"seconds\":10,\"saves\":false}"); falls = 0; shot(4, 0); frame(); frame(); wait(1); std::vector<uint8_t> two = l.alien, act = l.action, other(0x80); memcpy(other.data() + 4, gauge.data() + 4, 24); act[0x1A] = 56; act[8] = 0; At<void*>(two.data(), kAction) = act.data(); At<void*>(two.data(), kStunGauge) = other.data(); At<void*>(part.data(), kHitWho) = two.data();
      shot(4, 0); l.Step(two); const bool first = g_stun.runs && At<float>(other.data(), kComesIn) == 0; for (int i = 0; i < 80; i++) l.Step(two); shot(4, 0); l.Step(two); Check("stun: with two Aliens it is about one at a time, and one that is gone does not keep it", falls == 1 && first && At<float>(other.data(), kComesIn) > full && g_stun.waits); At<void*>(part.data(), kHitWho) = l.alien.data(); g_stun = {}; l.action[8] = 0; fell = -1; has = in = 0; l.Act(56); falls = 5; }
    At<void*>(l.alien.data(), kStunGauge) = nullptr; Order("{\"do\":\"fight\",\"stun\":1}"); shot(4, 0); l.Step(l.alien); Check("stun: without a gauge nothing breaks", falls == 5); ForgetAlien(); At<int>(l.tree.data(), 0x54) = 11; g_stun = {};
}
static void __fastcall MadeMatch(uint8_t* self, void*, uint32_t side, uint32_t stance, int target) { // as the game's own
    auto* list = At<uint8_t*>(self, 0x1C0); auto* each = At<uint8_t*>(list, 4);
    for (int i = 0; i < At<int>(list, 8); i++) { uint8_t* a = each + i * 0x84; self[0x20 + i * 0x10] = At<uint32_t>(a, 8) == stance && (a[0x12] & side) && At<int>(a, 0xC) == target ? 4 : 0; }
}

// Bringing the Alien to the player
static int leaves, homes, placed, idles, locks, calls; static uint32_t called; static void *put_body, *called_on; static float put[3];
static void __fastcall MadeSetBackstage(uint8_t* c, void*, int on) { leaves += !on; c[kBackstage] = uint8_t(on); } static void __fastcall MadeAtHome(void*) { homes++; }
static void __fastcall MadePutBack(void* body, void*, const float* at) { placed++; put_body = body; memcpy(put, at, 12); } static void __fastcall MadeIdle(uint8_t* a) { idles++; a[0x1A] = 1; }
static void __fastcall MadeStayIn(int* out) { *out = 0; }
static void __fastcall MadeLock(void*) { locks++; } static void __fastcall MadeUnlock(void*) { locks--; }
static void __fastcall MadeCall(uint8_t* caller, void*, void** to, const uint32_t* method, uint32_t) { calls += locks == 1 && At<void*>(caller, 0x24) == *to; called = *method; called_on = *to; }
struct Scripts { // a level's scripts: a part for a door, and one for an Alien that is used twice, each with a part and a character thing in it
    std::vector<uint8_t> manager = std::vector<uint8_t>(0x200), pack = std::vector<uint8_t>(0x1000), store = std::vector<uint8_t>(0x4000); uint8_t* next = store.data(); uint8_t* who[2]{}; uint8_t* base;
    uint8_t* New(size_t n) { auto* p = next; next += (n + 15) & ~size_t{15}; return p; }
    uint8_t* Record(void* thing) { auto* r = New(16); At<int>(r, 4) = 1; At<void*>(r, 12) = thing; return r; }
    uint8_t* Array(std::initializer_list<uint8_t*> all) { auto* a = New(16); auto** l = reinterpret_cast<uint8_t**>(New(4 * all.size())); int i = 0; for (auto* p : all) l[i++] = p; At<int>(a, 8) = int(all.size()); At<void*>(a, 12) = l; return a; }
    uint8_t* Thing(uint32_t kind, uint8_t* things = nullptr) { auto* t = New(0x100); At<void*>(t, 0) = base + kind; if (things) At<void*>(t, kThings) = things; return t; }
    explicit Scripts(uint8_t* b) : base(b) {
        for (int i = 0; i < 2; i++) { who[i] = Thing(kCharacterThing); At<int>(who[i], kStage) = 6; At<uint32_t>(who[i], 4) = 1; }
        auto alien = [&](int i) { return Record(Thing(kPartThing, Array({Record(Thing(0x1234)), nullptr, Record(Thing(kPartThing, Array({Record(who[i])})))}))); };
        auto part = [&](int at, const char* name, uint8_t* uses) { At<const char*>(pack.data(), at) = name; At<void*>(pack.data(), at + kUses) = uses; };
        At<uint32_t>(manager.data(), kParts) = 4; At<uint32_t>(manager.data(), kParts + 4) = 4; auto* list = reinterpret_cast<uint32_t*>(pack.data() + 16); list[0] = 0x40; list[1] = ~0u; list[2] = 0x80; list[3] = 0xC0;
        part(0x100, "ARCHETYPES\\DOOR", Array({Record(Thing(kPartThing))})); part(0x200, "ARCHETYPES\\NPCS\\ALIEN\\XENOMORPH_NPC", Array({alien(0), alien(1)})); part(0x300, "ARCHETYPES\\NPCS\\ALIEN\\XENOMORPH_NPC", nullptr);
        manager[kReady] = 1; DWORD old; VirtualProtect(b + kScripts, 8, PAGE_READWRITE, &old); At<void*>(b, kScripts) = manager.data(); At<void*>(b, kPack) = pack.data();
    }
    ~Scripts() { At<void*>(base, kScripts) = At<void*>(base, kPack) = nullptr; }
};
static void Brings(Level& l) {
    bringing = true; wall_ahead = behind = 1e6f; ground = 2.1f; *l.clock = 100; auto* body = l.base + kBodies + 3 * kBodySize; { DWORD old; VirtualProtect(l.base + kBodies, kMostBodies * kBodySize, PAGE_READWRITE, &old); }
    At<int>(l.alien.data(), kBody) = 3; At<void*>(body, 0) = l.alien.data(); body[kBodyReady] = 1; At<float>(l.player.data(), kPosition) = 10; At<float>(l.player.data(), kPosition + 4) = 2; At<float>(l.player.data(), kPosition + 8) = 20; At<float>(l.player.data(), kFacing) = 0; l.Act(56); At<int>(l.tree.data(), 0x54) = 11;
    static void* walks[8]; static void* home = nullptr; for (auto& w : walks) w = (void*)&Level::NoName; walks[7] = (void*)static_cast<void*(__fastcall*)(void*)>([](void*) -> void* { return &home; }); At<void*>(l.alien.data(), 0) = walks;
    bool alive = true; auto step = [&](double seconds) { for (double t = 0; t < seconds; t += 0.016) { l.Step(l.player); if (alive) l.Step(l.alien); Call<void>(kPlace[Settle].at, nullptr); } };
    auto said = [&](const char* t) { return Has(Told(), t); }; rays = ends = placed = idles = leaves = homes = downs = 0; lines.clear();
    step(0.2); Check("bring: nothing happens by itself", !placed && !rays && said("\"bring\":false,\"said\":\"\""));
    const int held = held_scores; Order("{\"do\":\"bring\"}"); const bool on = said("\"bring\":true"); step(0.2);
    Check("bring: it is put 6 m ahead of the player, on the floor, and idle", on && placed == 1 && put_body == body && idles == 1 && Near({put[0], put[1], put[2]}, {10, 2.15f, 26}) && downs == 1 && held_scores > held && said("\"bring\":false,\"said\":\"it is here\""));
    Check("bring: an Alien in the level is not taken out of hiding, and each ray is given back", !leaves && !homes && rays == ends);
    At<float>(l.player.data(), kFacing) = 1.5707963f; Order("{\"do\":\"bring\"}"); step(0.2); Check("bring: ahead is where the player looks", placed == 2 && Near({put[0], put[1], put[2]}, {16, 2.15f, 20}, 0.01f)); At<float>(l.player.data(), kFacing) = 0;
    wall_ahead = 5; Order("{\"do\":\"bring\"}"); step(0.2); Check("bring: before a wall it stands nearer", placed == 3 && std::fabs(put[2] - 23.8f) < 0.01f);
    wall_ahead = 2; Order("{\"do\":\"bring\"}"); step(0.4); Check("bring: without room ahead it comes to a side", placed == 4 && std::fabs(put[0] - 10 - 6 * std::sin(1.2f)) < 0.01f);
    behind = 2; Order("{\"do\":\"bring\"}"); step(0.5); Check("bring: without any room it stays, and says so", placed == 4 && said("no room for it around you")); wall_ahead = behind = 1e6f;
    ground = -100; Order("{\"do\":\"bring\"}"); step(0.8); Check("bring: nor where there is no floor", placed == 4 && said("no room for it around you")); ground = 0.4f; Order("{\"do\":\"bring\"}"); step(0.8); Check("bring: nor down a shaft", placed == 4); ground = 2.1f;
    l.alien[kBackstage] = 1; At<uint16_t>(l.alien.data(), kBackstageMove) = 0x101; l.Act(77); std::vector<uint8_t> mind(0x40); int out[8] = {2}; At<void*>(mind.data(), kWithdraws) = out; At<void*>(l.alien.data(), kMind) = mind.data();
    Order("{\"do\":\"bring\"}"); step(0.2); At<void*>(l.alien.data(), kMind) = nullptr; Check("bring: from out of the level, it comes in first as after a load, and no longer wants to go back", !out[0] && placed == 5 && leaves == 1 && homes == 1 && !l.alien[kBackstage] && !At<uint16_t>(l.alien.data(), kBackstageMove));
    { const int was = placed; l.alien[kBackstage] = 1; Order("{\"do\":\"bring\"}"); step(0.1); l.alien[kBackstage] = 1; step(0.1); const bool back = placed == was + 2 && !l.alien[kBackstage] && said("\"bring\":false,\"said\":\"it is here\""); step(2.5); l.alien[kBackstage] = 1; step(0.2); Check("bring: one that goes straight back out of the level is brought again, for two seconds", back && placed == was + 2 && l.alien[kBackstage] && g_bring.step == NotAsked);
      l.alien[kBackstage] = 0; Order("{\"do\":\"bring\"}"); for (int i = 0; i < 80; i++) { step(0.03); l.alien[kBackstage] = 1; } Check("bring: but not in each frame, and not for ever", placed > was + 9 && placed < was + 19 && g_bring.step == NotAsked && said("went back out of the level: try again")); l.alien[kBackstage] = 0; placed = was; }
    l.Act(65); Order("{\"do\":\"bring\"}"); step(0.3); const int in = placed; l.Act(56); step(0.1); Check("bring: it waits for the end of an attack", in == 5 && placed == 6); l.Act(kPlaysClip); Order("{\"do\":\"bring\"}"); step(0.2); g_bring.since = GetTickCount() - 6000; step(0.05);
    Check("bring: not out of a scene", placed == 6 && g_bring.step == NotAsked && said("in a scene of the level")); l.Act(56); l.alien[kCrouched] = 1; stands = 0; Order("{\"do\":\"bring\"}"); step(0.2); Check("bring: from a vent it stands up", placed == 7 && stands == 1 && !l.alien[kCrouched]);
    body[kBodyReady] = 0; Order("{\"do\":\"bring\"}"); step(0.2); const bool waits = g_bring.step == Moves; body[kBodyReady] = 1; step(0.05); Check("bring: it waits until its body is ready", waits && placed == 8);
    At<void*>(body, 0) = nullptr; Order("{\"do\":\"bring\"}"); step(0.2); g_bring.since = GetTickCount() - 6000; step(0.05); Check("bring: somebody else's body is never moved", placed == 8 && said("its body is not ready")); At<void*>(body, 0) = l.alien.data();
    Order("{\"do\":\"bring\"}"); *l.clock = 5; step(0.05); Check("bring: a load ends it", placed == 8 && g_bring.step == NotAsked && said("a load ended it")); Order("{\"do\":\"bring\"}"); ForgetAlien(); step(0.2); Check("bring: so does the end of the host", placed == 8);

    alive = false; Order("{\"do\":\"bring\"}"); step(1.3); Check("bring: a level without scripts has none", said("this level has no Alien at all") && !calls);
    Scripts s(l.base); Waiting found[8]; Check("scripts: both of the level's Aliens are found, and nothing else", AliensInScripts(found, 8) == 2 && found[0].thing == s.who[0] && found[1].thing == s.who[1] && found[0].active && found[0].stage == 6 && AliensInScripts(found, 1) == 1);
    At<uint32_t>(s.who[0], 4) = 0; Order("{\"do\":\"bring\"}"); step(0.8); const int early = calls; step(0.5); Check("bring: with none about, the level is asked for the one that can come, once", early == 0 && calls == 1 && called == 0x38BD237A && At<void*>(called_on, 0xC) == s.who[1] && locks == 0 && said("asked the level for one"));
    step(3); Check("bring: it is given time", calls == 1 && g_bring.step == Wanted); At<int>(s.who[1], kStage) = kIsHere; alive = true; step(0.2); Check("bring: and when it is there, it comes", placed == 9 && said("it is here") && calls == 1);
    alive = false; At<int>(s.who[1], kStage) = 6; Order("{\"do\":\"bring\"}"); step(10); Check("bring: when it does not come, it says so", calls == 2 && said("did not come when asked"));
    At<uint32_t>(s.who[1], 4) = 0; Order("{\"do\":\"bring\"}"); step(1.3); Check("bring: one that sleeps is left alone", calls == 2 && said("not in this part of the mission")); At<int>(s.who[1], kStage) = kIsHere; Order("{\"do\":\"bring\"}"); step(3); const bool patient = g_bring.step == Wanted; step(3); Check("bring: one that is there is not asked for again", patient && calls == 2 && said("does not answer"));
    s.manager[kEnds] = 1; Check("scripts: a level that ends is left alone", AliensInScripts(found, 8) == 0); s.manager[kEnds] = 0; At<void*>(s.who[0] - 0, 0) = nullptr; At<uint32_t>(s.manager.data(), kParts + 4) = 900; (void)AliensInScripts(found, 8); Check("scripts: broken ones do no harm", true);
    At<void*>(l.alien.data(), 0) = l.table; At<void*>(body, 0) = nullptr; At<float>(l.player.data(), kPosition) = At<float>(l.player.data(), kPosition + 4) = At<float>(l.player.data(), kPosition + 8) = 0; ForgetAlien(); bringing = false; rays = ends = 0; l.alien[kCrouched] = 0; g_said[0] = 0; posted = 0; l.Act(56);
}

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
    { uint8_t* p = base + kPlace[Search].at; const int32_t far_ = 0x100 - 8; memcpy(p + 4, &far_, 4); Bytes(p + 17, "66 89 46 0C 88 46 0E 5E C3"); Bytes(p + 0x100, "32 C0 C3"); }
    { const int32_t far_ = 0x292210 - 0x2A509E; memcpy(base + kDrawCall + 1, &far_, 4); } // asks a function that says no, and then clears what it has
    { const int32_t far_ = 0x4EAA20 - (kSaveCall + 5); memcpy(base + kSaveCall + 1, &far_, 4); }
    HookAlien(base, nullptr); Order("{\"do\":\"crawl\"}"); Check("a game we do not know: no orders, and it says so", !g_on && Has(Told(), "does not know"));
    HookAlien(base, &game::kBuilds[1]); Check("another release: the same", Has(Told(), "Steam release only"));
    for (auto& p : kPlace) { const uint8_t first = base[kPlace[0].at]; base[p.at] ^= 1; HookAlien(base, &game::kBuilds[0]); base[p.at] ^= 1; if (!g_problem || base[kPlace[0].at] != first || !Has(Told(), "in the way")) Check(std::string("something else is there: nothing is changed: ") + p.what, false); }
    HookAlien(base, &game::kBuilds[0]);
    bool in = !g_problem; for (int i = 0; i < kHooks; i++) in = in && base[kPlace[i].at] == 0xE9; Check("the orders can be put in", in);
    Level l(base);
    memset(l.search.data() + 8, 1, 7); Call<void>(kPlace[Search].at, l.search.data()); Check("a function that begins with a call still works when it is moved", l.search[8] == 0 && l.search[14] == 0);
    Check("and so does the call that asks for the kind of a save", base[kSaveCall] == 0xE8 && g_save_before == base + 0x4EAA20 && base[kPlace[Shot].at] == 0xE9); g_before[Shot] = (void*)&MadeShot; g_save_before = (void*)&MadeSaveKind;
    g_before[Step] = (void*)&MadeStep; g_before[Feet] = (void*)&MadeFeet; g_before[Sound] = (void*)&MadeSound; g_before[Ambush] = (void*)&MadeAmbush;
    Check("the call that says where it is drawn goes to us, and we know where it went", base[kDrawCall] == 0xE8 && kDrawCall + 5 + At<int32_t>(base, kDrawCall + 1) == uint32_t(uintptr_t(&OurWhere) - uintptr_t(base)) && g_where_before == base + 0x292210);
    g_before[Draw] = (void*)&MadeDraw; g_before[Notice] = (void*)&MadeNotice; g_before[Match] = (void*)&MadeMatch; g_before[Settle] = (void*)static_cast<void(__cdecl*)()>([] {}); Jump(base + kSetBackstage, (void*)&MadeSetBackstage); Jump(base + kAtHome, (void*)&MadeAtHome); Jump(base + kStayIn, (void*)&MadeStayIn); Jump(base + kPutBack, (void*)&MadePutBack); Jump(base + kIdle, (void*)&MadeIdle); Jump(base + kLock, (void*)&MadeLock); Jump(base + kUnlock, (void*)&MadeUnlock); Jump(base + kCallMethod, (void*)&MadeCall); Jump(base + kForget, (void*)&MadeForget); g_where_before = (void*)&MadeWhere; Jump(base + kRay, (void*)&MadeRay); Jump(base + kRayState, (void*)&MadeState); Jump(base + kRayAnswer, (void*)&MadeAnswer); Jump(base + kRayEnd, (void*)&MadeEnd);
    Jump(base + kCrouch, (void*)&MadeCrouch); Jump(base + kStand, (void*)&MadeStand); Jump(base + kMakeSensed, (void*)&MadeSensed); Jump(base + kPostSensed, (void*)&MadePost);
    Jump(base + kHurt, (void*)&MadeHurt); Jump(base + kOutOfReach, (void*)&MadeReach); Jump(base + kPlayClip, (void*)&MadePlay); Jump(base + kClipSet, (void*)&MadeSet); Jump(base + kSetLoaded, (void*)&MadeSetLoaded); Jump(base + kSetEnd, (void*)&MadeSetEnd); Jump(base + kClipKnown, (void*)&MadeKnown); Jump(base + kClipLoaded, (void*)&MadeLoaded); Jump(base + kLoadClip, (void*)&MadeLoad); Jump(base + kSetFlag, (void*)&MadeFlag);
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

    High(l); Jumps(l); Grabs(l); Notices(l); Habits(l); Noises(l); Androids(l, "androids: "); Stuns(l); Brings(l); *l.clock = 3;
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
    { // its own code makes the matrix the model is drawn with, from the place and turn we give it
        auto* a = static_cast<uint8_t*>(_aligned_malloc(0x4000, 16)); memset(a, 0, 0x4000); uint8_t* anim = a + kAnimation; const cling::Spot p{{10, 2, 5}, {0, 0.70710678f, 0, 0.70710678f}};
        memcpy(anim + kDrawAt, &p.at, 12); memcpy(anim + kDrawTurn, &p.turn, 16); for (int i = 0; i < 4; i++) At<float>(anim, 0x290 + i * 4) = 1;
        for (uint32_t m : {0x10u, 0x50u, 0x90u, 0xD0u, 0x110u, 0x150u, 0x190u, 0x1D0u}) for (int i = 0; i < 4; i++) At<float>(anim, m + i * 20) = 1;
        g_cling = {a, {cling::Ceiling, {0, -1, 0}, -5}, 1}; OurWhere(anim, nullptr, 7); const float* m = &At<float>(anim, 0x10); g_cling = {};
        Check("  its own code draws it upside down under the ceiling, looking the same way", Near({m[12], m[13], m[14]}, {10, 5, 5}) && Near({m[4], m[5], m[6]}, {0, -1, 0}) && Near({m[8], m[9], m[10]}, {1, 0, 0}));
        Check("  our two hooks sit in its last animation step", base[kPlace[Draw].at] == 0xE9 && g_where_before == base + 0x292210); _aligned_free(a); g_moved = nullptr;
        uint32_t none = kNoRay; Check("  its own rays: none is there until asked for", Call<int>(kRayState, &none) == 0);
    }
    { // what is sensed: its own code notes the time of what it lets in, and has its own "invisible"
        Sense1 s(l); auto in = [&] { s.Of(0); return At<float>(s.self.data(), 0x54) == 10; }; const bool all = in(); l.player[0x2D9] = 1; const bool its = in(); l.player[0x2D9] = 0;
        Order("{\"do\":\"set\",\"notice\":2}"); const bool ours_ = in(); ForgetAlien(); Check("  its own code: the player is sensed, but not with its own \"invisible\", nor with ours", all && !its && !ours_ && in());
        static int reset; reset = 0; void* clock[8]; for (auto& t : clock) t = (void*)static_cast<void(__fastcall*)(void*)>([](void*) { reset++; }); // its memory has a clock of its own
        At<void*>(s.memory.data(), 0x94) = clock; s.memory[0xC4] = 1; At<float>(s.memory.data(), 0xB0) = 3; Order("{\"do\":\"set\",\"notice\":2}"); l.Step(l.alien); ForgetAlien();
        Check("  its own code: told that nothing is noticed, it clears its memory", reset == 1 && !s.memory[0xC4] && At<float>(s.memory.data(), 0xB0) == 0); At<void*>(l.alien.data(), kBehaviour + 0xF4) = nullptr;
    }
    { // its own enemy tests and its own search for attacks that fit
        std::vector<uint8_t> joe(0x5000), kind(0x100); At<int>(kind.data(), 4) = 2; At<void*>(joe.data(), 0x64) = kind.data(); At<int>(joe.data(), 0x2E4) = 4; At<int>(l.alien.data(), 0x2E4) = kAlienGroup; At<int>(l.player.data(), 0x2E4) = 1; At<void*>(l.alien.data(), 0x280) = l.alien.data(); At<void*>(joe.data(), 0x280) = joe.data();
        auto hates = [&](std::vector<uint8_t>& a, std::vector<uint8_t>& b) { return (Call<uint32_t>(0x37A790, a.data() + 0x280, static_cast<void*>(b.data())) & 0xFF) != 0 && (Call<uint32_t>(0x37A800, a.data() + 0x280, static_cast<void*>(b.data())) & 0xFF) != 0; };
        { DWORD old; VirtualProtect(base + 0x123EA50, 0x168, PAGE_READWRITE, &old); } Call<void>(0x371F80, nullptr); Call<void>(0x371FD0, l.groups); Check("  its own code: from the start the Alien hates the player and leaves androids alone", hates(l.alien, l.player) && !hates(l.alien, joe));
        Order("{\"do\":\"set\",\"androids\":true}"); l.Step(l.alien); const bool on = hates(l.alien, joe) && hates(l.alien, l.player); const bool back = (Call<uint32_t>(0x37A790, joe.data() + 0x280, static_cast<void*>(l.alien.data())) & 0xFF) != 0;
        Order("{\"do\":\"set\",\"androids\":false}"); l.Step(l.alien); Check("  its own code: with the switch it hates androids, they not it, and after it all is as before", on && !back && !hates(l.alien, joe)); Androids(l, "  its own code: ");
    }
    { // a shot that hits: its own function, with its own sum for the gauge, and its own gauge
        static uint8_t attacker[0x400]; static void* itself[0x20]; for (auto& t : itself) t = (void*)static_cast<void*(__fastcall*)(void*)>([](void* c) { return c; }); auto* before = At<void*>(l.alien.data(), 0);
        ours(0x2545C0, (void*)static_cast<void*(__fastcall*)(void*, void*, const void*)>([](void*, void*, const void*) -> void* { return attacker; })); ours(0x3A0A40, (void*)static_cast<int(__fastcall*)(void*)>([](void*) { return 0; })); ours(0x376ED0, (void*)static_cast<bool(__fastcall*)(void*)>([](void*) { return true; }));
        static int passed; passed = 0; void* table[0x20]; for (auto& t : table) t = (void*)static_cast<void(__fastcall*)(void*, void*, void*, void*, void*, void*)>([](void*, void*, void*, void*, void*, void*) { passed++; });
        std::vector<uint8_t> part(0x40), hit(0x100), ammo(0x200), types(0x300), gauge(0x80); void* list[0x40]{}; list[4] = list[0] = ammo.data(); At<void*>(types.data(), 0x20C) = list; { DWORD old; VirtualProtect(base + 0x12F182C, 4, PAGE_READWRITE, &old); } auto*& known = At<void*>(base, 0x12F182C); known = types.data();
        At<void*>(part.data(), 0) = table; At<void*>(part.data(), kHitWho) = l.alien.data(); At<void*>(l.alien.data(), 0) = itself; At<void*>(attacker, 0) = itself; l.alien_kind[0x1F] = 1; At<float>(ammo.data(), 0x4C + 0x18) = 16; At<int>(hit.data(), 0x24) = 7;
        void* levels[8]; for (auto& t : levels) t = (void*)static_cast<void(__fastcall*)(void*, void*, int)>([](void*, void*, int) {}); At<void*>(gauge.data(), 0) = levels; const float at[] = {0, 1, 25, 75, 87.5f, 100}; memcpy(gauge.data() + 4, at, sizeof(at)); At<void*>(l.alien.data(), kStunGauge) = gauge.data(); float &in = At<float>(gauge.data(), kComesIn), &has = At<float>(gauge.data(), kAmount);
        auto shot = [&](int type) { in = 0; At<uint16_t>(hit.data(), kAmmo) = uint16_t(type); Call<void>(kPlace[Shot].at, part.data(), static_cast<const void*>(hit.data())); return in; }; auto update = [&] { Call<void>(0x2D98E0, gauge.data(), 0.016f); return At<int>(gauge.data(), 0x74); };
        const float always = shot(4); Order("{\"do\":\"fight\",\"stun\":1}"); const float mine = shot(4); const bool noted = g_shot == l.alien.data(); g_shot = nullptr; const float pistol = shot(0); Check("  its own code: seven pellets fill its gauge by 112, with our rules by nothing, and other weapons as always (" + std::to_string(always) + ")", always == 112 && mine == 0 && noted && pistol == 112 && !g_shot && passed == 3);
        in = 0; At<int>(gauge.data(), 0x74) = 0; g_shot = l.alien.data(); l.alien[kInVent] = 0; l.alien[kBackstage] = 0; At<uint16_t>(l.alien.data(), kBackstageMove) = 0; l.Act(56); g_stun = {}; l.Step(l.alien); const bool full = update() == 5 && has == 100 && in == 0; for (int i = 0; i < 150; i++) l.Step(l.alien); const bool none = update() < 5 && has == 0;
        Check("  its own code: we fill its gauge to the top, and empty it when it cannot be stunned", full && none); ForgetAlien(); At<void*>(l.alien.data(), kStunGauge) = nullptr; At<void*>(l.alien.data(), 0) = before; l.alien_kind[0x1F] = 0; g_stun = {};
        Check("  its own code: the call that asks for the kind of a save is where we expect it", g_save_before == base + 0x4EAA20);
    }
    { // bringing it: the parts that run without a whole level
        ours(0x391B00, (void*)static_cast<void(__fastcall*)(void*, void*, int)>([](void*, void*, int) {})); At<uint16_t>(l.alien.data(), kBackstageMove) = 0x101; l.alien[kBackstage] = 1;
        Call<void>(kNotLeaving, l.alien.data()); Call<void>(kSetBackstage, l.alien.data(), 0); Check("  its own code: it comes back into the level", !l.alien[kBackstage] && !At<uint16_t>(l.alien.data(), kBackstageMove));
        { uint8_t out[0x20]{}; At<int>(out, 0) = 2; At<void*>(out, 0x14) = l.alien.data(); out[0x18] = out[0x19] = 1; l.alien[0x423C + 0x13] = 1; Call<void>(kStayIn, static_cast<void*>(out)); Check("  its own code: it no longer withdraws from the level", !At<int>(out, 0) && !out[0x18] && !out[0x19] && !l.alien[0x423C + 0x13]); }
        xray_settled = 0; Call<void>(kPlace[Settle].at, nullptr); Check("  its own code: the pass over the bodies runs from where it was moved to, and the X-ray may take a battery after it", xray_settled == 1);
    }
    { // its own action takes our order for a clip apart
        std::vector<uint8_t> a(0x200); ClipOrder o{}; o.set = kAlienClips.name; o.clip = kJumpUp.name; o.last = 40; o.times = 1; o.speed = 1; o.flags[0] = kGravity | kCollision | kStays; o.flags[1] = kNoIk | kNoFootIk;
        Call<void>(0x2568B0, a.data(), static_cast<const void*>(&o), 0);
        Check("  its own code: our order for the jump is in the action that plays clips", a[0x1A] == kPlaysClip && At<uint32_t>(a.data(), 0x68) == kAlienClips.name && At<uint32_t>(a.data(), 0x6C) == kJumpUp.name && At<int>(a.data(), 0x74) == 40 && At<int>(a.data(), 0x78) == 1 && a[0x98] == 0x58 && a[0x99] == 0x18 && !a[0x9A]);
        o = {}; o.set = kPlayerClips.name; o.clip = kGrab[0].name; o.last = 75; o.times = 1; o.speed = 1; o.blend = 1; o.flags[1] = kNoIk | kNoLayers | kLeadsView; Call<void>(0x2568B0, a.data(), static_cast<const void*>(&o), 0);
        Check("  its own code: and so is the one for the player in a grab", At<uint32_t>(a.data(), 0x68) == kPlayerClips.name && At<uint32_t>(a.data(), 0x6C) == kGrab[0].name && At<float>(a.data(), 0x84) == 1 && !a[0x98] && a[0x99] == 0x68);
        Call<void>(kSetFlag, l.alien.data(), kBreakOut, 1); const bool on = l.alien[0x4245] == 1; Call<void>(kSetFlag, l.alien.data(), kBreakOut, 0); Check("  its own code: the flag to break out goes on and off", on && !l.alien[0x4245]);
        void* set[2]{}; Call<void>(kSetEnd, static_cast<void*>(set)); std::vector<uint8_t> s(0x60); const bool no = !Call<bool>(kSetLoaded, s.data()); At<int>(s.data(), 0x40) = 3; Check("  its own code: a set of clips is loaded when it says 3", no && Call<bool>(kSetLoaded, s.data()));
    }
    alignas(16) uint8_t message[0x50]; memset(message, 0xCC, sizeof(message)); const float at[3]{1, 2, 3}; Call<void>(kMakeSensed, message, 11, 0x1234u, 0x5678u, static_cast<const float*>(at), 1.0f, 0, 2, 7.0f, 0.5f);
    Check("  its own message says what we mean", At<int>(message, 8) == 11 && At<float>(message, 0x18) == 2 && At<uint32_t>(message, 0x20) == 0x1234 && At<uint32_t>(message, 0x24) == 0x5678 && At<float>(message, 0x28) == 1 && At<float>(message, 0x2C) == 7 && At<float>(message, 0x30) == 0.5f && At<int>(message, 0x34) == 2 && !message[0x38] && message[0x40] == 0xCC);
}

int main(int argc, char** argv) {
    Sums(); JumpSums(); GrabSums(); StunRules();
    MadeUp();
    if (argc > 1) RealGame(argv[1]);
    printf("%s\n", bad ? "FAILED" : "ALL PASSED"); return bad;
}
