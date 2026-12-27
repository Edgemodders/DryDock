// Checks game_read.hpp against a made-up AI.exe in memory: right values, and no crash on bad pointers. Usage: game_test.exe
#define NOMINMAX
#include "../plugin/src/game_read.hpp"
#include <cstdio>
#include <cstring>
#include <limits>
#include <vector>
using namespace drydock;
static int bad = 0;
static void Check(const char* what, bool ok) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); bad += !ok; }

struct Fake {
    uint8_t* base; const game::Build& b;
    std::vector<std::vector<uint8_t>> keep; std::vector<uint8_t*> parts;
    explicit Fake(const game::Build& build) : b(build) {
        base = static_cast<uint8_t*>(VirtualAlloc(nullptr, b.image_size, MEM_RESERVE | MEM_COMMIT, PAGE_READWRITE));
        reinterpret_cast<IMAGE_DOS_HEADER*>(base)->e_lfanew = 0x100;
        auto* nt = reinterpret_cast<IMAGE_NT_HEADERS32*>(base + 0x100); nt->FileHeader.TimeDateStamp = b.stamp; nt->OptionalHeader.SizeOfImage = b.image_size;
    }
    ~Fake() { VirtualFree(base, 0, MEM_RELEASE); }
    uint8_t* New(size_t size) { keep.emplace_back(size); return keep.back().data(); }
    template <class T> static void Put(uint8_t* p, uint32_t at, T v) { memcpy(p + at, &v, sizeof(v)); }
    uint8_t* Character(int kind, float x, float y, float z) { auto* c = New(0x4400); auto* k = New(16); Put(k, 4, kind); Put(c, 0x64, k); Put(c, 0x70, x); Put(c, 0x74, y); Put(c, 0x78, z); return c; }
};

int main() {
    for (auto& b : game::kBuilds) {
        Fake f(b); auto put = [](auto* p, uint32_t at, auto v) { Fake::Put(p, at, v); };
        Check(b.name, game::FindBuild(f.base) == &b);
        auto n = game::Read(f.base, b);
        Check("  nothing there yet: nothing is said", n.state == -1 && !n.player && !n.alien && !n.level[0]);

        auto *globals = f.New(0x100), *flow = f.New(16), *manager = f.New(0x60), *current = f.New(16), *names = f.New(0x2BD0), *holder = f.New(16), *people = f.New(0x100), *players = f.New(16), *alive = f.New(80);
        put(f.base, b.globals, globals); put(globals, 0x48, flow); put(flow, 8, 4); put(globals, 0x3C, manager); put(manager, 0x40, current); put(current, 4, 2);
        put(f.base, b.level_names, holder); put(holder, 0, names); put(names, 0x2BC0, 5); strcpy_s(reinterpret_cast<char*>(names + 2 * 0x46), 0x46, "PRODUCTION\\BSP_\"TORRENS");
        put(f.base, b.clock, 123.5); put(f.base, b.clock + 0x20, 0.5);
        n = game::Read(f.base, b);
        Check("  level, state and clock", n.state == 4 && !strcmp(n.level, "PRODUCTION/BSP_?TORRENS") && n.time == 123.5 && n.speed == 1 && !n.player);
        put(f.base, b.clock + 0x30, uint8_t{1}); Check("  slowed-down time", game::Read(f.base, b).speed == 0.5);

        auto* me = f.Character(0, 1, 2, 3); put(me, 0x33C, uint16_t{75}); put(me, 0x33E, uint16_t{100}); put(me, 0x2AF, uint8_t{1}); put(me, 0x423C + 13, uint8_t{1});
        auto* meter = f.New(0xA0); put(meter, 0x98, 1); put(me, 0x42A0, meter);
        auto *far_ = f.Character(1, 1, 2, 103), *near_ = f.Character(1, 4, 6, 3), *man = f.Character(4, 1, 2, 4); put(near_, 0x2DA, uint8_t{1});
        auto *menace = f.New(0x200), *gauge = f.New(0x80); put(near_, 0x34D0, menace); put(menace, 0x1E0, gauge); put(gauge, 0x68, 0.25f);
        put(globals, 8, people); put(people, 0x80, players); put(people, 0x84, 1); put(players, 0, me); put(people, 0xD0, alive); put(people, 0xD4, 4); put(alive, 0, far_); put(alive, 4, near_); put(alive, 12, man);
        Check("  characters are left alone until the game says they are ready", !game::Read(f.base, b).player);
        put(f.base, b.globals + 4, uint8_t{1}); n = game::Read(f.base, b);
        Check("  the player", n.player && n.position[0] == 1 && n.position[2] == 3 && n.health == 75 && n.health_max == 100 && n.crouched && n.hiding && !n.in_vent && !n.torch && n.light == 1 && n.others == 3);
        Check("  the nearest alien", n.alien && n.alien_distance == 5 && n.alien_in_vents && n.menace == 0.25f);

        put(alive, 0, uintptr_t{0xDEAD0000}); n = game::Read(f.base, b);
        Check("  a pointer to nowhere: no crash, the level is still known", !n.player && !n.alien && n.state == 4);
        put(alive, 0, far_); put(people, 0xD4, 0xFFFFFFFFu); Check("  an absurd count: no crash", game::Read(f.base, b).others == 3); put(people, 0xD4, 4);
        put(me, 0x74, std::numeric_limits<float>::quiet_NaN()); Check("  a number that is not one: nothing is said", !game::Read(f.base, b).player);
        put(f.base, b.globals, uintptr_t{0x10}); n = game::Read(f.base, b); Check("  bad globals: no crash", n.state == -1 && !n.player);
        reinterpret_cast<IMAGE_NT_HEADERS32*>(f.base + 0x100)->FileHeader.TimeDateStamp++; Check("  another version of the game is not read", !game::FindBuild(f.base));
    }
    printf("%s\n", bad ? "FAILED" : "ALL PASSED"); return bad;
}
