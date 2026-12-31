// Checks the X-ray (plugin/src/xray.cpp, xray_draw.cpp). Usage: xray_test.exe [<empty output folder>] [<the game's AI.exe>] [<a file with the Alien's bones>]
// With a folder it saves what it drew in "pictures". It draws without a graphics card, on Windows' own software one. The bones file is not in
// this repo: 127 times 8 numbers, each bone's place, a zero and its turn. With the real AI.exe, that is loaded into this program's memory, never
// started or changed, and its real code finds, counts and takes made-up batteries.
#include "../plugin/src/xray.cpp"
#include "../plugin/src/xray_draw.cpp"
#include <cstdarg>
#include <string>
using namespace drydock;
static int bad = 0;
static void Check(const std::string& what, bool ok) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); bad += !ok; fflush(stdout); }

// What the rest of the plugin would do
static std::string told; static int held_scores = 0; static bool hooked = true, windows_have_input = false;
namespace drydock {
void Log(const char* format, ...) { char text[600]; va_list a; va_start(a, format); vsnprintf(text, sizeof(text), format, a); va_end(a); printf("     log: %s\n", text); }
bool HostConnected() { return true; }
void SendJson(std::string json) { told = std::move(json); }
static int noises = 0; static float noise_far = 0; void AlienHears(float within) { noises++; noise_far = within; }
void HoldScores() { held_scores++; }
bool AlienHooked() { return hooked; }
bool WindowsHaveInput() { return windows_have_input; }
const Config& GetConfig() { static Config c; return c; }
}
static bool Has(const char* part) { return told.find(part) != told.npos; }

static void TheRules() {
    Rules r; Settings s; s.enabled = true; s.seconds = 10; In in; in.playing = true; in.clock = 50; in.real = 1000; in.batteries = 2; int asked = 0, began = 0; bool time_goes = true, gives = true;
    const auto run = [&](double seconds, bool pressed) { // as the game would: 60 frames a second, and a battery the frame after it was asked for
        for (int i = 0; i < int(seconds * 60 + 0.5); i++) {
            in.real += 1 / 60.0; if (time_goes) in.clock += 1 / 60.0; in.pressed = pressed; in.given = in.refused = false;
            if (r.ask) { asked++; if (gives && in.batteries) { in.batteries--; in.given = true; } else in.refused = true; }
            r.Step(s, in); began += r.began;
        }
    };
    s.enabled = false; run(1, true); Check("rules: turned off, the button does nothing", !r.on && !r.much && !asked); s.enabled = true; run(0.1, false);
    run(1, false); run(1, true); Check("rules: held, it is on, and one battery went in", r.on && r.much == 1 && r.sign == 1 && asked == 1 && in.batteries == 1 && began == 1);
    run(1, false); Check("rules: let go, it goes, and the rest of the battery stays", !r.on && !r.much && !r.sign && r.charge > 8.9 && r.charge < 9.1);
    run(5, false); Check("rules: while it is off nothing is used up", r.charge > 8.9);
    run(3, true); time_goes = false; run(0.2, true); const double paused = r.charge; run(5, true); Check("rules: in the pause menu it hides and uses nothing", !r.on && !r.much && r.charge > paused - 0.05); time_goes = true; run(0.5, true); Check("rules: and comes back after it", r.on && r.much == 1);
    float least = 1; for (int i = 0; i < 60 * 7; i++) { run(1 / 60.0, true); least = std::min(least, r.much); } Check("rules: the next battery goes in without a blink", asked == 2 && in.batteries == 0 && least == 1 && r.on && began == 3);
    run(9, true); Check("rules: with the last one empty it ends, and the sign says that there is none", !r.on && !r.much && r.sign > 0 && r.none && asked == 2); run(3, true); Check("rules: the sign goes, and it does not begin again by itself", !r.sign && !r.none && asked == 2);
    run(0.2, false); run(0.3, true); Check("rules: pressed without a battery: the sign alone", !r.on && !r.much && r.none && r.sign == 1); run(0.1, false); run(3, false);
    s.free = true; run(1, true); Check("rules: without batteries, if the player set it so", r.on && asked == 2 && !r.charge); run(60, true); Check("rules: for as long as it is held", r.on); s.free = false; run(1, false);
    in.batteries = 3; s.hold = false; run(0.1, true); run(2, false); Check("rules: pressed once, it stays", r.on && asked == 3); run(0.1, true); run(1, false); Check("rules: pressed again, it goes", !r.on && !r.much);
    run(0.1, true); run(1, false); const double left = r.charge; in.clock = 10; run(0.1, false); Check("rules: after a load the battery in use is gone too: the save has its own", left > 5 && r.charge != left && r.charge <= 10);
    in.playing = false; run(0.5, false); Check("rules: out of play it ends", !r.on && !r.much); in.playing = true; run(1, false); Check("rules: and stays off", !r.on);
    s.hold = true; Rules fresh; r = fresh; in.batteries = -1; gives = false; run(0.5, true); Check("rules: when the game gives none, it does not come on", !r.on && !r.much && r.none);
    r = fresh; in.batteries = 0; run(2, false); in.look = true; run(1, false); Check("rules: a look at it needs no button and no battery", r.on && r.much == 1); in.look = false; run(0.5, false); Check("rules: and ends by itself", !r.on && !r.much);
}

// ---- A picture without a graphics card
static std::string folder; static ComPtr<ID3D11Device> device; static ComPtr<ID3D11DeviceContext> context;
struct Shot { unsigned w, h; std::vector<uint8_t> px; const uint8_t* At(float x, float y) const { return &px[(std::min(h - 1, unsigned(y)) * size_t(w) + std::min(w - 1, unsigned(x))) * 4]; } int Green(float x, float y) const { return At(x, y)[1]; } };
static Shot Take(const char* name, unsigned w, unsigned h, const Picture& p, bool ok_wanted = true) {
    Shot s{w, h, std::vector<uint8_t>(size_t(w) * h * 4)};
    for (unsigned y = 0; y < h; y++) for (unsigned x = 0; x < w; x++) { const bool tile = (x * 1080 / h / 60 + y * 1080 / h / 60) & 1; uint8_t* o = &s.px[(size_t(y) * w + x) * 4]; o[0] = tile ? 120 : 90; o[1] = tile ? 130 : 100; o[2] = tile ? 150 : 110; o[3] = 255; } // a "game", as blue, green, red
    D3D11_TEXTURE2D_DESC d{w, h, 1, 1, DXGI_FORMAT_B8G8R8A8_UNORM, {1, 0}, D3D11_USAGE_DEFAULT, D3D11_BIND_RENDER_TARGET}; const D3D11_SUBRESOURCE_DATA in{s.px.data(), w * 4};
    ComPtr<ID3D11Texture2D> t, back; ComPtr<ID3D11RenderTargetView> v; device->CreateTexture2D(&d, &in, &t); device->CreateRenderTargetView(t.Get(), nullptr, &v);
    if (Draw(device.Get(), context.Get(), v.Get(), w, h, p) != ok_wanted) Check(std::string("it can be drawn: ") + name, false);
    d.Usage = D3D11_USAGE_STAGING; d.BindFlags = 0; d.CPUAccessFlags = D3D11_CPU_ACCESS_READ; device->CreateTexture2D(&d, nullptr, &back); context->CopyResource(back.Get(), t.Get());
    D3D11_MAPPED_SUBRESOURCE m{}; context->Map(back.Get(), 0, D3D11_MAP_READ, 0, &m); for (unsigned y = 0; y < h; y++) memcpy(&s.px[size_t(y) * w * 4], static_cast<uint8_t*>(m.pData) + size_t(y) * m.RowPitch, w * 4); context->Unmap(back.Get(), 0);
    if (!folder.empty()) { CreateDirectoryA((folder + "\\pictures").c_str(), nullptr); FILE* f = nullptr; fopen_s(&f, (folder + "\\pictures\\" + name + "-" + std::to_string(w) + "x" + std::to_string(h) + ".bgra").c_str(), "wb"); if (f) { fwrite(s.px.data(), 1, s.px.size(), f); fclose(f); } }
    return s;
}
static void Camera(float (&view)[16], float (&projection)[16], V eye, float yaw, float aspect) { // looks along z, turned to the right by yaw. As the game has them: a point is a row
    const float c = std::cos(yaw), s = std::sin(yaw), high = 1 / std::tan(0.4f), n = 0.1f, f = 500;
    const float v[16]{c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, -(eye.x * c - eye.z * s), -eye.y, -(eye.x * s + eye.z * c), 1}, p[16]{high / aspect, 0, 0, 0, 0, high, 0, 0, 0, 0, f / (f - n), 1, 0, 0, -n * f / (f - n), 0};
    memcpy(view, v, 64); memcpy(projection, p, 64);
}
static void Look(Picture& p, V eye, float yaw, float aspect) { float v[16], q[16]; Camera(v, q, eye, yaw, aspect); for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) { p.view_projection[r * 4 + c] = 0; for (int k = 0; k < 4; k++) p.view_projection[r * 4 + c] += v[r * 4 + k] * q[k * 4 + c]; } p.height_scale = q[5]; }

static void Drawing() {
    HRESULT hr = D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &device, nullptr, &context);
    Check("Windows' own software graphics card is there", SUCCEEDED(hr)); if (FAILED(hr)) return;
    std::vector<Capsule> c{{{0, 0.5f, 5}, {0, 1.5f, 5}, 0.3f, 0.3f, Flesh}, {{0, 1.4f, 5}, {0, 1.9f, 5}, 0.2f, 0.2f, Flesh}, {{0, 0.5f, 5}, {0, 1.5f, 5}, 0.05f, 0.05f, Bone}};
    Picture p; p.capsules = &c; p.much = 1; p.sign = 1; p.charge = 0.6f; p.batteries = 3; Look(p, {0, 1, 0}, 0, 16 / 9.0f);
    const Shot s = Take("xray-made-up", 1920, 1080, p); const float scale = p.height_scale / 5 * 540, mid = 960; // pixels for a metre there
    Check("the game's picture gets dark", s.Green(300, 540) < 50 && s.At(300, 540)[2] < 50 && s.Green(300, 540) >= 15);
    const float edge = mid + 0.3f * scale; int best = 0; for (float x = edge - 6; x <= edge + 8; x++) best = std::max(best, s.Green(x, 540));
    Check("the outline is bright green, and where the body ends", best > 200 && s.Green(edge + 30, 540) < 60 && s.Green(edge - 20, 540) < 140);
    Check("the bone is bright, the flesh round it soft", s.Green(mid + 0.045f * scale, 540) > 170 && s.Green(mid + 0.15f * scale, 540) > s.Green(300, 540) + 15 && s.Green(mid + 0.15f * scale, 540) < 140);
    { int odd = 0; for (int x = 200; x < 780; x++) odd = std::max(odd, std::abs(s.Green(float(x), 541) - s.Green(float(x), 545))); for (float x = edge + 40; x < edge + 200; x++) odd = std::max(odd, s.Green(x, 541) - 60); Check("no lines in the dark round it", odd < 12); }
    Check("no line where two pieces of the body meet", s.Green(mid + 0.13f * scale, 540 - 0.45f * scale) < 140);
    Check("the battery is there", s.Green(945, 1012) > 120 && s.Green(980, 1012) < 90 && s.Green(950, 1037) > 100);
    p.much = 0; p.none = true; p.sign = 1; p.charge = 0; p.batteries = 0; p.seconds = 0.3f; const Shot n = Take("xray-none", 1920, 1080, p);
    Check("without a battery only the sign: red, and the game's picture as it was", n.Green(300, 300) == 100 && [&] { for (int x = 920; x < 1000; x++) if (n.At(float(x), 1000)[2] > 180 && n.At(float(x), 1000)[1] < 120) return true; return false; }());
    p = {}; p.capsules = &c; p.much = 1; Look(p, {0, 1, 0}, 3.14159f, 16 / 9.0f); const Shot b = Take("xray-behind", 1920, 1080, p); int most = 0; for (int x = 0; x < 1920; x += 7) for (int y = 0; y < 1080; y += 7) most = std::max(most, b.Green(float(x), float(y))); Check("what is behind the player is not drawn", most < 60);
    Look(p, {0, 1, 4.8f}, 0, 16 / 9.0f); (void)Take("xray-inside", 1920, 1080, p); Check("right in front of the eye it does no harm", !DrawProblem());
    Look(p, {0, 1, -115}, 0, 16 / 9.0f); const Shot f = Take("xray-far", 1920, 1080, p); most = 0; for (int x = 950; x < 970; x++) for (int y = 530; y < 550; y++) most = std::max(most, f.Green(float(x), float(y))); Check("120 m away it is still to be seen", most > 140);
    p.much = 0.5f; Look(p, {0, 1, 0}, 0, 32 / 9.0f); const Shot wide = Take("xray-wide", 3840, 1080, p); Check("a wide screen and half way in", wide.Green(300, 540) > 50 && wide.Green(300, 540) < 90 && wide.Green(1920 + 0.045f * scale, 540) > 100);
    p.much = 1; Look(p, {0, 1, 0}, 0, 16 / 9.0f); const Shot big = Take("xray-4k", 3840, 2160, p); best = 0; for (float x = edge * 2 - 10; x <= edge * 2 + 12; x++) best = std::max(best, big.Green(x, 1080)); Check("on a 4K screen the outline is in the same place", best > 200);
    Dot d[2]; Look(p, {0, 1, 0}, 0, 16 / 9.0f); Check("a piece that is off the screen is left out", !OnScreen({{50, 1, 5}, {51, 1, 5}, 0.1f, 0.1f, Bone}, p, 1920, 1080, d) && OnScreen({{0, 1, 5}, {0, 1, -5}, 0.1f, 0.1f, Bone}, p, 1920, 1080, d) && std::isfinite(d[1].x));
}

// ---- With a made-up game
static uint8_t made_battery[0x40]; static int made_have = 2, made_takes = 0;
static void* __fastcall MadeFind(void*, void*, const char* name, int) { return strcmp(name, "torch_battery") ? nullptr : made_battery; }
static int __fastcall MadeHowMany(void*, void*, void* item) { return item == made_battery ? made_have : 0; }
static bool __fastcall MadeTake(void*, void*, void*, int n) { made_takes++; if (made_have) made_have -= n; return made_have == 0; }
static int __fastcall MadeRuns(void*, void*, int, float* w) { *w = 0; return 1; }
static int key_down = 0, pad_down = 0; static bool in_front = true;
static void Bytes(uint8_t* p, const char* code) { for (; *code; code += 2, code += *code == ' ') { unsigned v = 0; if (*code != '?') (void)sscanf_s(code, "%2x", &v); *p++ = uint8_t(v); } }

struct Level { // a player, and an Alien whose bones we make up
    std::vector<uint8_t> globals = std::vector<uint8_t>(0x100), manager = globals, flow = globals, player = std::vector<uint8_t>(0x5000), alien = player, human = globals, monster = globals, pose = globals, rig = globals, camera = std::vector<uint8_t>(0x200);
    std::vector<int16_t> parents = std::vector<int16_t>(kAlienBones); std::vector<float> whole = std::vector<float>(kAlienBones * 12), local = whole; void* players[1]; void* aliens[1]; double* clock; uint8_t* holder[4]{};
    void Make(uint8_t* b) {
        DWORD old; const auto& k = game::kBuilds[0]; for (uint32_t at : {k.globals, k.clock, kCamera, k.level_names}) VirtualProtect(b + at, 0x40, PAGE_READWRITE, &old);
        At<void*>(b, k.globals) = globals.data(); At<uint8_t>(b, k.globals + 4) = 1; At<void*>(globals.data(), 8) = manager.data(); At<void*>(globals.data(), 0x48) = flow.data(); At<int>(flow.data(), 8) = 4;
        At<void*>(globals.data(), kThings) = globals.data(); At<void*>(globals.data(), kPockets) = globals.data();
        players[0] = player.data(); aliens[0] = alien.data(); At<void*>(manager.data(), 0x80) = players; At<uint32_t>(manager.data(), 0x84) = 1; At<void*>(manager.data(), 0xD0) = aliens; At<uint32_t>(manager.data(), 0xD4) = 1;
        clock = &At<double>(b, k.clock); *clock = 100; At<int>(human.data(), 4) = 3; At<int>(monster.data(), 4) = 1; At<void*>(player.data(), 0x64) = human.data(); At<void*>(alien.data(), 0x64) = monster.data();
        for (int i = 0; i < kAlienBones; i++) { // each bone a little from its parent, and turned a little more
            parents[i] = kAlienParents[i]; float *o = &local[i * 12], *w = &whole[i * 12]; const float a = 0.05f * float(i % 7 - 3); const Q q{std::sin(a), 0, 0, std::cos(a)};
            o[0] = 0.02f * float(i % 5 - 2); o[1] = 0.03f; o[2] = i == 1 ? 1.6f : 0.05f * float(i % 3 - 1); memcpy(o + 4, &q, 16);
            if (parents[i] < 0) { memcpy(w, o, 48); continue; }
            const float* up = &whole[parents[i] * 12]; const Q t{up[4], up[5], up[6], up[7]}; const V at = V{up[0], up[1], up[2]} + Turn(t, {o[0], o[1], o[2]}); const Q r = t * q; memcpy(w, &at, 12); memcpy(w + 4, &r, 16);
        }
        At<void*>(rig.data(), 0x0C) = parents.data(); At<int>(rig.data(), 0x10) = At<int>(rig.data(), 0x1C) = kAlienBones; At<void*>(pose.data(), 0) = rig.data();
        At<void*>(pose.data(), 4) = local.data(); At<int>(pose.data(), 8) = kAlienBones; At<void*>(pose.data(), 0x10) = whole.data(); At<int>(pose.data(), 0x14) = kAlienBones; pose[0x28] = pose[0x29] = 1; At<void*>(alien.data(), kPoses + 4 * kLastPose) = pose.data();
        const float place[16]{1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 2, 0, 6, 1}; memcpy(alien.data() + kPlaceNow, place, 64); // its own up is z, the world's is y
        float v[16], q[16]; Camera(v, q, {2, 1, 0}, 0, 16 / 9.0f); memcpy(camera.data(), v, 64); memcpy(camera.data() + 64, q, 64); holder[2] = camera.data(); At<void*>(b, kCamera) = holder;
        for (int i = 0; i < 3; i++) { At<float>(player.data(), 0x70 + i * 4) = 0; At<float>(alien.data(), 0x70 + i * 4) = float(i * 3); }
    }
};

static void Order(const char* json) { XrayOrder(json); }
static bool Same(const std::vector<Capsule>& a, const std::vector<Capsule>& b) { if (a.size() != b.size()) return false; for (size_t i = 0; i < a.size(); i++) if (std::fabs(a[i].a.x - b[i].a.x) + std::fabs(a[i].a.y - b[i].a.y) + std::fabs(a[i].b.z - b[i].b.z) > 2e-3f) return false; return true; }

static void MadeUp() {
    GameInFront = [] { return in_front; }; Down = [](int k) { return k && k == key_down; }; Pad = [] { return pad_down; };
    auto* base = static_cast<uint8_t*>(VirtualAlloc(nullptr, game::kBuilds[0].image_size, MEM_RESERVE | MEM_COMMIT, PAGE_EXECUTE_READWRITE)); if (!base) return;
    for (auto& p : kPlace) Bytes(base + p.at, p.code);
    HookXray(base, nullptr); Check("a game we do not know: it says so", g_problem && strstr(g_problem, "does not know")); HookXray(base, &game::kBuilds[1]); Check("another release: the same", g_problem && strstr(g_problem, "Steam release only"));
    hooked = false; HookXray(base, &game::kBuilds[0]); Check("without the Alien's orders: the same", g_problem != nullptr); hooked = true;
    for (auto& p : kPlace) { base[p.at] ^= 1; HookXray(base, &game::kBuilds[0]); base[p.at] ^= 1; if (!g_problem || base[kRuns] != 0x55) Check(std::string("something else is there: nothing is changed: ") + p.what, false); }
    static Picture p; TellXray(); Check("before it can be used nothing is drawn, and the app is told why", !XrayFrame(p) && Has("in the way"));
    HookXray(base, &game::kBuilds[0]); Check("it can be put in", !g_problem && base[kRuns] == 0xE9); if (g_problem) return;
    g_runs_before = (void*)&MadeRuns; Jump(base + kFind, (void*)&MadeFind); Jump(base + kHowMany, (void*)&MadeHowMany); Jump(base + kTake, (void*)&MadeTake);
    static Level l; l.Make(base); uint8_t* alien = l.alien.data(); float weight = 5;
    const auto frames = [&](int n) { bool any = false; for (int i = 0; i < n; i++) { *l.clock += 0.016; XraySettle(); if (XrayWatches()) XrayDrawn(alien); any = XrayFrame(p); Sleep(4); } return any; };
    const auto runs = [&](uint8_t* who) { weight = 5; return Call<int>(kRuns, who + kAnimation, 0, &weight); };
    TellXray(); key_down = 'X'; Check("until the host turns it on, the key does nothing", !frames(60) && !XrayWatches() && !made_takes && runs(alien) == 1);
    key_down = 0; Order("{\"cmd\":\"xray\",\"do\":\"set\",\"enabled\":true,\"key\":88,\"pad\":1,\"hold\":true,\"seconds\":20,\"free\":false}"); Check("turned on it waits", !frames(80) && !made_takes); Check("and tells how many batteries there are", (Sleep(220), frames(2), Has("\"batteries\":2")));
    key_down = 'X'; const bool drawn = frames(80); Check("the key: it is drawn, for one battery", drawn && p.much == 1 && made_takes == 1 && made_have == 1 && p.charge > 0.9f && held_scores == 1); Check("it makes one noise when it comes on", noises == 1 && noise_far == 10);
    Check("the Alien is in it, all of its parts", p.capsules->size() == std::size(kAlienParts)); Check("its animation runs out of sight too, that of others as always", runs(alien) == 0 && weight == 1 && runs(l.player.data()) == 1 && weight == 0);
    { const auto& c = (*p.capsules)[0]; const auto& k = kAlienParts[0]; const float* b = &l.whole[k.from * 12]; const V q = V{b[0], b[1], b[2]} + Turn({b[4], b[5], b[6], b[7]}, {k.from_at[0], k.from_at[1], k.from_at[2]}); Check("each part is where its bone is in the world", std::fabs(c.a.x - (q.x + 2)) < 1e-4f && std::fabs(c.a.y - q.z) < 1e-4f && std::fabs(c.a.z - (6 - q.y)) < 1e-4f); }
    { const std::vector<Capsule> before = *p.capsules; l.pose[0x28] = 0; frames(2); Check("when only each bone from its parent is known, it is worked out", Same(before, *p.capsules)); l.pose[0x29] = 0; frames(2); Check("when nothing is known, nothing is drawn of it", p.capsules->empty()); l.pose[0x28] = l.pose[0x29] = 1; }
    alien[kInVent] = 1; const bool tint = frames(3); Check("in a vent: only the tint", tint && p.capsules->empty()); alien[kInVent] = 0; alien[kBackstage] = 1; frames(3); Check("out of the level: the same", p.capsules->empty()); alien[kBackstage] = 0; frames(3); Check("and it is back when it comes out", !p.capsules->empty());
    l.parents[40] = 3; frames(2); Check("another skeleton: lines between its bones", !p.capsules->empty() && p.capsules->size() != std::size(kAlienParts)); l.parents[40] = kAlienParents[40];
    At<void*>(alien, kPoses + 4 * kLastPose) = reinterpret_cast<void*>(0x10); frames(2); Check("a pointer that leads nowhere does no harm", p.capsules->empty()); At<void*>(alien, kPoses + 4 * kLastPose) = l.pose.data();
    l.holder[2] = nullptr; frames(2); Check("no camera: only the tint", p.capsules->empty()); l.holder[2] = l.camera.data();
    if (!folder.empty() && device) { frames(3); (void)Take("xray-whole-way", 1920, 1080, p); }
    windows_have_input = true; Check("while the windows have the keyboard, the key is theirs", !frames(60)); pad_down = 1; Check("the controller always works", frames(60) && p.much == 1); windows_have_input = false; pad_down = 0; key_down = 0; Check("let go, it is gone", !frames(60) && !XrayWatches() && made_takes == 1);
    in_front = false; key_down = 'X'; Check("with another program in front it does nothing", !frames(60)); in_front = true; key_down = 0; frames(3);
    Sleep(220); Order("{\"cmd\":\"xray\",\"do\":\"listen\",\"for\":\"key\"}"); frames(3); Check("it listens for a key", Has("\"listens\":\"key\"")); key_down = 'V'; Sleep(220); frames(60); Check("and hears it", Has("\"listens\":\"\",\"heardKey\":86")); key_down = 0;
    Order("{\"cmd\":\"xray\",\"do\":\"listen\",\"for\":\"key\"}"); key_down = VK_LBUTTON; frames(3); key_down = VK_LSHIFT; frames(3); key_down = VK_F10; frames(3); Check("not the mouse button that clicks, nor DryDock's own key", g_listen == 1); key_down = VK_ESCAPE; frames(3); Check("Esc gives up", !g_listen && !g_heard_key); key_down = 0;
    pad_down = 0x100; Order("{\"cmd\":\"xray\",\"do\":\"listen\",\"for\":\"pad\"}"); frames(3); const bool waits = g_listen == 2; pad_down = 0x100 | 0x20000; frames(3); Check("a button that was down already does not count, the next one does", waits && !g_listen && g_heard_pad == 0x20000); pad_down = 0;
    made_have = 0; Order("{\"cmd\":\"xray\",\"do\":\"set\",\"seconds\":1}"); Sleep(520); frames(3); key_down = 'X'; for (int i = 0; i < 100 && !p.none; i++) frames(20); Check("with none left it ends and says so", p.none && p.much < 1 && !made_have); key_down = 0; frames(3);
    Order("{\"cmd\":\"xray\",\"do\":\"show\",\"seconds\":1}"); const int heard = noises; Check("a look at it without the button, and without a noise", frames(40) && p.much == 1 && noises == heard); Sleep(1200); Check("and it ends", !frames(90));
    Order("{\"cmd\":\"xray\",\"do\":\"set\",\"noise\":0}"); key_down = 'X'; made_have = 3; Sleep(520); frames(40); const bool on = p.much > 0; Check("it can be silent", on && noises == heard); ForgetXray(); Check("when the host goes away it ends", on && !frames(60) && !XrayWatches()); key_down = 0;
    At<void*>(l.globals.data(), kPockets) = reinterpret_cast<void*>(0); Order("{\"cmd\":\"xray\",\"do\":\"set\",\"enabled\":true,\"seconds\":30}"); Sleep(520); frames(3); Check("no pockets yet, as in a menu: nothing happens", g_batteries == -1);
}

static void RealGame(const char* path) {
    auto* base = reinterpret_cast<uint8_t*>(uintptr_t(LoadLibraryExA(path, nullptr, DONT_RESOLVE_DLL_REFERENCES)) & ~uintptr_t{0xFFFF});
    const game::Build* b = base ? game::FindBuild(base) : nullptr; Check("the real AI.exe is a release we know", b != nullptr); if (!b || b != &game::kBuilds[0]) return;
    for (auto& p : kPlace) if (!Looks(base + p.at, p.code)) Check(std::string("  its code begins as we expect: ") + p.what, false);
    ForgetXray(); HookXray(base, b); Check("  it can be put in", !g_problem); if (g_problem) return;
    static Level l; l.Make(base); std::vector<uint8_t> things(0x40), node(0x40), item(0x80), pockets(0x4000); static char name[] = "TORCH_BATTERY";
    At<void*>(l.globals.data(), kThings) = things.data(); At<void*>(l.globals.data(), kPockets) = pockets.data(); At<void*>(things.data(), 4) = node.data(); At<void*>(node.data(), 0) = item.data(); At<void*>(item.data(), 8) = name;
    Check("  its own code: a battery that the player does not have", Batteries(false).have == 0 && !Batteries(true).took);
    At<void*>(pockets.data(), 0x68 + 0x14 * 5) = item.data(); At<int>(pockets.data(), 0x70 + 0x14 * 5) = 2; Counted n = Batteries(false); Check("  its own code: it counts two", n.have == 2 && !n.took);
    n = Batteries(true); Check("  its own code: it takes one", n.have == 1 && n.took && At<int>(pockets.data(), 0x70 + 0x14 * 5) == 1);
    { DWORD old; VirtualProtect(base + 0x1240F27, 1, PAGE_READWRITE, &old); base[0x1240F27] = 0; } // or it also tells a part of the game that is not there
    n = Batteries(true); Check("  its own code: and the last one, whose place is empty then", n.have == 0 && n.took && !At<void*>(pockets.data(), 0x68 + 0x14 * 5)); n = Batteries(true); Check("  its own code: then there is none", n.have == 0 && !n.took);
    g_watches = false; const auto* before = static_cast<uint8_t*>(g_runs_before); Check("  its own test for what is out of sight was moved whole", before[0] == 0x55 && before[3] == 0x83 && before[6] == 0xE9);
}

static void Bones(const char* file) { // the real skeleton, for our own eyes
    FILE* f = nullptr; fopen_s(&f, file, "rb"); static Body b; bool ok = f != nullptr; b.count = kAlienBones; b.known = true;
    for (int i = 0; ok && i < kAlienBones; i++) ok = fread(b.bones[i], 4, 8, f) == 8;
    if (f) fclose(f);
    Check("the bones file can be read", ok); if (!ok || !device) return;
    int n = 0; for (float turn : {0.0f, 1.57f, 0.7f, 2.6f}) for (float far_ : {4.5f, 15.0f}) {
        const float c = std::cos(turn), s = std::sin(turn); const float place[16]{c, 0, s, 0, s, 0, -c, 0, 0, 1, 0, 0, turn == 1.57f ? 0.8f : 0, 0, far_, 1}; memcpy(b.place, place, 64);
        std::vector<Capsule> all; Pieces(b, all); Picture p; p.capsules = &all; p.much = p.sign = 1; p.charge = 0.6f; p.batteries = 3; p.seconds = 2; Look(p, {0, 1.5f, 0}, 0, 16 / 9.0f); (void)Take(("bones-" + std::to_string(++n)).c_str(), 1920, 1080, p);
    }
}

int main(int argc, char** argv) {
    if (argc > 1) folder = argv[1];
    TheRules(); Drawing(); MadeUp();
    if (argc > 2 && strcmp(argv[2], "-")) RealGame(argv[2]);
    if (argc > 3) Bones(argv[3]);
    printf("%s\n", bad ? "FAILED" : "ALL PASSED"); return bad;
}
