// What the game is doing now: the level, the player, the nearest alien. Reads only: nothing in the game is changed.
//
// Where things are in memory comes from OpenCAGE's RuntimeUtils (MIT, Copyright (c) 2020 Matt Filer,
// https://github.com/MattFiler/OpenCAGE); the code is DryDock's. See THIRD-PARTY-NOTICES.md.
//
// Every read is guarded: while a level loads or unloads, a pointer may lead nowhere, and that part then says "nothing".
#pragma once
#include <windows.h>
#include <cmath>
#include <cstdint>
#include <iterator>

namespace drydock::game {

// The three releases have the same code in different places. Any other AI.exe is left unread.
struct Build { const char* name; uint32_t stamp, image_size; uint32_t globals, clock, level_names; };
inline constexpr Build kBuilds[] = {
    {"Steam", 0x54E3199D, 0x01F81000, 0x012F0C88, 0x012410A8, 0x017E1C4C},
    {"GOG",   0x62952F34, 0x01F9D000, 0x0130AEC8, 0x0125B0A8, 0x017FBE8C},
    {"Epic",  0x5FD25676, 0x01F9F000, 0x0130D1A8, 0x0125D068, 0x017F1DEC},
};

inline const Build* FindBuild(const uint8_t* base) {
    auto* nt = reinterpret_cast<const IMAGE_NT_HEADERS32*>(base + reinterpret_cast<const IMAGE_DOS_HEADER*>(base)->e_lfanew);
    for (auto& b : kBuilds) if (nt->FileHeader.TimeDateStamp == b.stamp && nt->OptionalHeader.SizeOfImage == b.image_size) return &b;
    return nullptr;
}

struct Now {
    int state = -1; // an index into kStates; -1: not known
    char level[51]{};
    double time = 0, speed = 1;
    bool player = false; // the rest of this group only counts when this is true
    float position[3]{}; int health = 0, health_max = 0, light = -1; // light: 0 dark, 1 partly lit, 2 fully lit; -1: no meter
    bool crouched = false, hiding = false, in_vent = false, torch = false;
    int others = 0; // living characters that are not the player
    bool alien = false; float alien_distance = 0, menace = -1; bool alien_in_vents = false; // menace: 0 to 1; -1: not known
};
inline constexpr const char* kStates[] = {"starting", "starting", "menu", "loading", "playing", "game over", "restarting", "leaving"};

namespace detail {
template <class T> T At(const uint8_t* p, uint32_t offset) { return *reinterpret_cast<const volatile T*>(p + offset); }
inline const uint8_t* Ptr(const uint8_t* p, uint32_t offset) { return p ? At<const uint8_t*>(p, offset) : nullptr; }

constexpr uint32_t kMaxCharacters = 18; // the game's own limit for each list
constexpr int kAlienClass = 1;

inline void ReadLevel(const uint8_t* base, const Build& b, Now& n) {
    const auto* globals = Ptr(base, b.globals);
    if (const auto* flow = Ptr(globals, 0x48)) { const int s = At<int>(flow, 0x08); if (s >= 0 && s < int(std::size(kStates))) n.state = s; }
    n.time = At<double>(base, b.clock);
    n.speed = At<uint8_t>(base, b.clock + 0x30) ? At<double>(base, b.clock + 0x20) : 1;
    const auto* current = Ptr(Ptr(globals, 0x3C), 0x40);
    const auto* names = Ptr(base, b.level_names); names = Ptr(names, 0);
    if (!current || !names) return;
    const uint32_t index = At<uint32_t>(current, 0x04), count = At<uint32_t>(names, 0x2BC0);
    if (index >= count || index >= 160) return;
    const auto* text = reinterpret_cast<const char*>(names + index * 0x46);
    for (int i = 0; i < 50 && text[i]; i++) n.level[i] = text[i] == '\\' ? '/' : text[i] < 32 || text[i] > 126 || text[i] == '"' ? '?' : text[i]; // fit for JSON
}

inline void ReadCharacters(const uint8_t* base, const Build& b, Now& n) {
    if (!At<uint8_t>(base, b.globals + 4)) return; // set while the characters can be read
    const auto* manager = Ptr(Ptr(base, b.globals), 0x08);
    const auto* players = Ptr(manager, 0x80);
    const auto* me = players && At<uint32_t>(manager, 0x84) ? Ptr(players, 0) : nullptr;
    if (!me) return;
    for (int i = 0; i < 3; i++) n.position[i] = At<float>(me, 0x70 + i * 4);
    n.health = At<uint16_t>(me, 0x33C); n.health_max = At<uint16_t>(me, 0x33E);
    n.crouched = At<uint8_t>(me, 0x2AF); n.in_vent = At<uint8_t>(me, 0x2B4); n.torch = At<uint8_t>(me, 0x2BA);
    n.hiding = At<uint8_t>(me, 0x423C + 13);
    if (const auto* meter = Ptr(me, 0x42A0)) { const int l = At<int>(meter, 0x98); if (l >= 0 && l <= 2) n.light = l; }

    const auto* list = Ptr(manager, 0xD0);
    const uint32_t count = list ? At<uint32_t>(manager, 0xD4) : 0;
    for (uint32_t i = 0; i < count && i < kMaxCharacters; i++) {
        const auto* c = Ptr(list, i * 4);
        if (!c) continue;
        n.others++;
        const auto* kind = Ptr(c, 0x64);
        if (!kind || At<int>(kind, 0x04) != kAlienClass) continue;
        float sum = 0;
        for (int k = 0; k < 3; k++) { const float d = At<float>(c, 0x70 + k * 4) - n.position[k]; sum += d * d; }
        const float distance = std::sqrt(sum);
        if (n.alien && distance >= n.alien_distance) continue;
        n.alien = true; n.alien_distance = distance; n.alien_in_vents = At<uint8_t>(c, 0x2DA); n.menace = -1;
        if (const auto* gauge = Ptr(Ptr(c, 0x34D0), 0x1E0)) n.menace = At<float>(gauge, 0x68);
    }
    n.player = true;
}

using Part = void (*)(const uint8_t*, const Build&, Now&);
inline bool Guarded(Part part, const uint8_t* base, const Build& b, Now& n) {
    __try { part(base, b, n); return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
inline bool Fine(double v) { return std::isfinite(v) && std::fabs(v) < 1e9; }
} // namespace detail

inline bool IsAlien(const uint8_t* c) {
    __try { const auto* kind = detail::Ptr(c, 0x64); return kind && detail::At<int>(kind, 4) == detail::kAlienClass; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}

inline Now Read(const uint8_t* base, const Build& b) {
    Now n;
    if (!detail::Guarded(detail::ReadLevel, base, b, n) || !detail::Fine(n.time) || !detail::Fine(n.speed)) n = Now{};
    Now c = n;
    if (detail::Guarded(detail::ReadCharacters, base, b, c) && detail::Fine(c.position[0]) && detail::Fine(c.position[1]) && detail::Fine(c.position[2])
        && detail::Fine(c.alien_distance) && detail::Fine(c.menace)) n = c;
    return n;
}
} // namespace drydock::game
