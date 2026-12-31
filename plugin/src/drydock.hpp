// DryDock plugin: shared declarations. 32-bit, loaded into AI.exe by an ASI loader.
#pragma once
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define UNICODE
#include <windows.h>
#include <cstdint>
#include <string>
#include <vector>

namespace drydock {

inline constexpr char kVersion[] = "0.1.0";

void Log(const char* format, ...);
void Doing(const char* what); // inside the game's frame: what we are busy with, null when done. For the log, if the game stops there
std::wstring DataFolder(); // the DryDock folder beside the plugin
void* PatchImport(const char* dll, const char* name, void* replacement); // returns what was there, or null

struct Config { int toggle_key = VK_F10; bool placeholder = true, read_game = true, save_switch = true, alien_orders = true, start_host = true; };
const Config& GetConfig();

// ---- compositor.cpp: draws the windows on the game's picture
void HookSwapChain(void* swap_chain); // an IDXGISwapChain*

// ---- input.cpp: gives the mouse and keyboard to the windows, or back to the game
void HookInputCalls();
void AttachWindow(HWND window);
void InputFrame(float screen_width, bool announce); // every frame
bool ShowAll(); // false: only the pinned windows
bool WindowsHaveInput();
void SetCursorShape(const std::string& type);

// ---- game.cpp: what the game is doing, for the host
void GameFrame(); // every frame

// ---- saves.cpp: the switch that keeps the game from saving
namespace game { struct Build; }
void HookSaves(uint8_t* base, const game::Build* build); // before the game's own code runs. build: null when it is not known
void SavesOff(const char* why); // instead of that
void HoldSaves(bool hold);
void HookScores(uint8_t* base, const game::Build* build); // the same, for the leaderboards
void HoldScores(); // the game's files are changed, or the Alien was given orders: its scores stay off them until it closes
void TellSaves(); // a host just connected
void SavesFrame(); // every frame

// ---- alien.cpp: orders for the Alien, to try things out
void HookAlien(uint8_t* base, const game::Build* build); // before the game's own code runs
void AlienOff(const char* why); // instead of that
void AlienOrder(const std::string& json);
void TellAlien(); // a host just connected
void ForgetAlien(); // the host went away
void AlienFrame(); // every frame
void AlienHears(float within); // the player made a small noise: an Alien so near, in metres, gets suspicious
bool AlienHooked(); // the X-ray is told of the Alien's bones from there

// ---- xray.cpp: the X-ray, which shows the Alien through walls
namespace xray { struct Picture; }
void HookXray(uint8_t* base, const game::Build* build); // after HookAlien
void XrayOff(const char* why); // instead of that
void XrayOrder(const std::string& json);
void TellXray(); // a host just connected
void ForgetXray(); // the host went away
bool XrayWatches(); // the Alien's bones are wanted
void XrayDrawn(const uint8_t* alien); // they were just worked out
void XraySettle(); // each frame, on the thread of the level's scripts
bool XrayFrame(xray::Picture& picture); // every frame. False: nothing to draw

// ---- link.cpp: the pipe to the host program
void StartLink();
bool HostConnected();
bool HostResponds(); // connected, and heard from in the last three seconds
void SendJson(std::string json);

// ---- windows.cpp: what the host wants drawn
// Places and sizes are in reference pixels: the screen is always 1080 high, whatever the real resolution.
struct SharedFrame { HANDLE handle = nullptr; uint32_t width = 0, height = 0, id = 0; };
struct View { uint32_t id = 0; float x = 0, y = 0, width = 0, height = 0; };

void OnHostJson(const std::string& json);
void SubmitShared(uint32_t window, const SharedFrame& frame);
bool SubmitRect(const uint8_t* data, size_t size);
void ForgetWindows(); // the host went away

std::vector<View> VisibleWindows(float screen_width, bool all); // the last one is on top
bool WindowExists(uint32_t window);
bool WindowAt(float x, float y, float screen_width, View& out); // the topmost one there
bool FindWindowById(uint32_t window, float screen_width, View& out);
void RaiseWindow(uint32_t window);
bool TakeShared(uint32_t window, SharedFrame& out);
// Calls fn(pixels, width, height) if the window has a new picture sent through the pipe.
using PixelsFn = void (*)(void* context, const uint8_t* bgra, uint32_t width, uint32_t height);
void TakePixels(uint32_t window, PixelsFn fn, void* context);
void AckFrame(uint32_t frame_id);
bool TakeScreenRequest(); // a host just connected and needs to know the screen size

} // namespace drydock
