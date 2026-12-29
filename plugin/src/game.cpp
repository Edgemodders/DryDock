// Tells the host what the game is doing, four times a second. Runs as a frame is shown: the game has finished updating then.
#include "drydock.hpp"
#include "game_read.hpp"
#include <cstdio>

namespace drydock {
void GameFrame() {
    SavesFrame();
    AlienFrame();
    static const auto* base = reinterpret_cast<const uint8_t*>(GetModuleHandleW(nullptr));
    static const game::Build* build = [] {
        const auto* b = GetConfig().read_game ? game::FindBuild(base) : nullptr;
        Log(b ? "game: %s release, reading what it is doing" : GetConfig().read_game ? "game: not a release DryDock knows, so nothing is read from it" : "game: reading is off in drydock.ini", b ? b->name : "");
        return b;
    }();
    static DWORD last = 0;
    const DWORD now = GetTickCount();
    if (!build || !HostConnected() || now - last < 250) return;
    last = now;

    const auto n = game::Read(base, *build);
    char text[600];
    int at = snprintf(text, sizeof(text), "{\"event\":\"game\",\"game\":{\"release\":\"%s\",\"state\":\"%s\",\"level\":\"%s\",\"time\":%.2f,\"speed\":%.3f", build->name,
                      n.state < 0 ? "unknown" : game::kStates[n.state], n.level, n.time, n.speed);
    const auto yes = [](bool b) { return b ? "true" : "false"; };
    if (n.player)
        at += snprintf(text + at, sizeof(text) - at, ",\"player\":{\"x\":%.2f,\"y\":%.2f,\"z\":%.2f,\"health\":%d,\"healthMax\":%d,\"light\":%d,\"crouched\":%s,\"hiding\":%s,\"inVent\":%s,\"torch\":%s},\"others\":%d",
                       n.position[0], n.position[1], n.position[2], n.health, n.health_max, n.light, yes(n.crouched), yes(n.hiding), yes(n.in_vent), yes(n.torch), n.others);
    if (n.player && n.alien) at += snprintf(text + at, sizeof(text) - at, ",\"alien\":{\"distance\":%.1f,\"inVents\":%s,\"menace\":%.3f}", n.alien_distance, yes(n.alien_in_vents), n.menace);
    snprintf(text + at, sizeof(text) - at, "}}");
    SendJson(text);
}
} // namespace drydock
