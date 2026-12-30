// Entry point: loads the settings and waits for the game to create its Direct3D 11 device.
#include "drydock.hpp"
#include "game_read.hpp"
#include <d3d11.h>
#include <atomic>
#include <cstdarg>
#include <cstdio>
#include <mutex>
#include <thread>

namespace drydock {
namespace {
std::wstring g_folder;
Config g_config;
using CreateFn = decltype(&D3D11CreateDeviceAndSwapChain);
CreateFn g_create = nullptr;
std::atomic<const char*> g_doing{nullptr}; // what we are doing inside the game's frame, or null while the game is on its own
std::atomic<DWORD> g_last_frame{0};

// Evidence for when the game stops: this says whether it stopped drawing, and whether that was inside our code.
void Watch() {
    for (bool said = false;; Sleep(1000)) {
        const DWORD last = g_last_frame, quiet = GetTickCount() - last;
        if (!last || quiet < 4000) { if (said) Log("watch: the game draws again"); said = false; continue; }
        if (said) continue;
        said = true;
        const char* what = g_doing;
        Log("watch: no new picture from the game for %lu ms; DryDock was %s", quiet, what ? what : "not doing anything in it");
    }
}

// The first few serious faults in the game's process, whoever causes and catches them. Only written down: the game's own handling goes on.
LONG CALLBACK OnFault(EXCEPTION_POINTERS* e) {
    static std::atomic_int left{8};
    const DWORD code = e->ExceptionRecord->ExceptionCode;
    if (code != EXCEPTION_ACCESS_VIOLATION && code != EXCEPTION_ILLEGAL_INSTRUCTION && code != EXCEPTION_PRIV_INSTRUCTION && code != EXCEPTION_INT_DIVIDE_BY_ZERO) return EXCEPTION_CONTINUE_SEARCH;
    if (left-- <= 0) { left = 0; return EXCEPTION_CONTINUE_SEARCH; }
    HMODULE module = nullptr; char name[MAX_PATH] = "unknown code";
    const auto at = reinterpret_cast<uintptr_t>(e->ExceptionRecord->ExceptionAddress);
    if (GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, reinterpret_cast<LPCWSTR>(at), &module)) GetModuleFileNameA(module, name, MAX_PATH);
    const char* file = strrchr(name, '\\');
    Log("fault 0x%08lX in %s+0x%zX", code, file ? file + 1 : name, at - reinterpret_cast<uintptr_t>(module));
    return EXCEPTION_CONTINUE_SEARCH;
}

// The host comes with the player's download, in DryDock\host\ beside the plugin. It closes when the game does.
void StartHost() {
    const std::wstring folder = g_folder + L"host\\", exe = folder + L"DryDock.exe";
    if (!g_config.start_host || GetFileAttributesW(exe.c_str()) == INVALID_FILE_ATTRIBUTES) { Log("host: not started from here"); return; }
    std::wstring line = L"\"" + exe + L"\" --from-game";
    STARTUPINFOW si{sizeof(si)}; PROCESS_INFORMATION pi{};
    if (!CreateProcessW(exe.c_str(), line.data(), nullptr, nullptr, FALSE, 0, nullptr, folder.c_str(), &si, &pi)) { Log("host: could not be started (error %lu)", GetLastError()); return; }
    CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
    Log("host: started");
}

HRESULT WINAPI HookedCreate(IDXGIAdapter* adapter, D3D_DRIVER_TYPE type, HMODULE software, UINT flags, const D3D_FEATURE_LEVEL* levels, UINT count,
                            UINT sdk, const DXGI_SWAP_CHAIN_DESC* desc, IDXGISwapChain** chain, ID3D11Device** device, D3D_FEATURE_LEVEL* level, ID3D11DeviceContext** context) {
    const HRESULT hr = g_create(adapter, type, software, flags, levels, count, sdk, desc, chain, device, level, context);
    Log("game created its Direct3D device (0x%08lX)%s", (unsigned long)hr, chain && *chain ? "" : ", without a swap chain");
    if (SUCCEEDED(hr) && chain && *chain) { StartLink(); static bool once = (StartHost(), std::thread(Watch).detach(), true); (void)once; HookSwapChain(*chain); if (desc) AttachWindow(desc->OutputWindow); }
    return hr;
}

void Start(HMODULE self) {
    wchar_t path[MAX_PATH]{};
    GetModuleFileNameW(self, path, MAX_PATH);
    g_folder = path;
    g_folder = g_folder.substr(0, g_folder.find_last_of(L"\\/") + 1) + L"DryDock\\";
    CreateDirectoryW(g_folder.c_str(), nullptr);
    MoveFileExW((g_folder + L"drydock.log").c_str(), (g_folder + L"drydock-previous.log").c_str(), MOVEFILE_REPLACE_EXISTING); // the last start may have gone wrong
    const std::wstring ini = g_folder + L"drydock.ini";
    g_config.toggle_key = GetPrivateProfileIntW(L"Overlay", L"ToggleKey", VK_F10, ini.c_str());
    g_config.placeholder = GetPrivateProfileIntW(L"Overlay", L"Placeholder", 1, ini.c_str()) != 0;
    g_config.read_game = GetPrivateProfileIntW(L"Game", L"Read", 1, ini.c_str()) != 0;
    g_config.save_switch = GetPrivateProfileIntW(L"Game", L"SaveSwitch", 1, ini.c_str()) != 0;
    g_config.alien_orders = GetPrivateProfileIntW(L"Game", L"AlienOrders", 1, ini.c_str()) != 0;
    g_config.start_host = GetPrivateProfileIntW(L"Host", L"Start", 1, ini.c_str()) != 0;
    Log("DryDock %s loaded", kVersion);
    g_create = reinterpret_cast<CreateFn>(PatchImport("d3d11.dll", "D3D11CreateDeviceAndSwapChain", reinterpret_cast<void*>(&HookedCreate)));
    Log(g_create ? "waiting for the game's Direct3D device" : "this program does not create a Direct3D 11 device the way Alien: Isolation does: doing nothing");
    if (!g_create) return;
    HookInputCalls();
    auto* base = reinterpret_cast<uint8_t*>(GetModuleHandleW(nullptr));
    if (g_config.save_switch) { HookSaves(base, game::FindBuild(base)); HookScores(base, game::FindBuild(base)); } else SavesOff("It is turned off in drydock.ini.");
    if (g_config.alien_orders) HookAlien(base, game::FindBuild(base)); else AlienOff("It is turned off in drydock.ini.");
    HookXray(base, game::FindBuild(base));
    AddVectoredExceptionHandler(0, OnFault);
}
} // namespace

// Replaces one imported function of the game's exe. Returns what was there before.
void* PatchImport(const char* dll, const char* name, void* replacement) {
    auto* base = reinterpret_cast<uint8_t*>(GetModuleHandleW(nullptr));
    auto* nt = reinterpret_cast<IMAGE_NT_HEADERS*>(base + reinterpret_cast<IMAGE_DOS_HEADER*>(base)->e_lfanew);
    const auto& dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
    if (!dir.VirtualAddress) return nullptr;
    for (auto* d = reinterpret_cast<IMAGE_IMPORT_DESCRIPTOR*>(base + dir.VirtualAddress); d->Name; d++) {
        if (_stricmp(reinterpret_cast<const char*>(base + d->Name), dll) || !d->OriginalFirstThunk) continue;
        auto* names = reinterpret_cast<IMAGE_THUNK_DATA*>(base + d->OriginalFirstThunk);
        auto* slots = reinterpret_cast<IMAGE_THUNK_DATA*>(base + d->FirstThunk);
        for (; names->u1.AddressOfData; names++, slots++) {
            if (IMAGE_SNAP_BY_ORDINAL(names->u1.Ordinal)) continue;
            if (strcmp(reinterpret_cast<IMAGE_IMPORT_BY_NAME*>(base + names->u1.AddressOfData)->Name, name)) continue;
            void* before = reinterpret_cast<void*>(slots->u1.Function);
            DWORD old;
            if (!VirtualProtect(&slots->u1.Function, sizeof(void*), PAGE_READWRITE, &old)) return nullptr;
            slots->u1.Function = reinterpret_cast<uintptr_t>(replacement);
            VirtualProtect(&slots->u1.Function, sizeof(void*), old, &old);
            return before;
        }
    }
    return nullptr;
}

void Doing(const char* what) { g_doing = what; if (!what) g_last_frame = GetTickCount(); }

const Config& GetConfig() { return g_config; }
std::wstring DataFolder() { return g_folder; }

void Log(const char* format, ...) {
    static std::mutex mutex;
    char text[1024];
    va_list args; va_start(args, format); vsnprintf(text, sizeof(text), format, args); va_end(args);
    SYSTEMTIME t; GetLocalTime(&t);
    std::unique_lock lock{mutex, std::try_to_lock}; // a thread that was ended or that faulted may still hold it: then write anyway
    for (int i = 0; !lock && i < 50; i++) { Sleep(1); (void)lock.try_lock(); }
    if (FILE* f = _wfsopen((g_folder + L"drydock.log").c_str(), L"a", _SH_DENYNO)) {
        fprintf(f, "%02d:%02d:%02d.%03d  %s\n", t.wHour, t.wMinute, t.wSecond, t.wMilliseconds, text);
        fclose(f);
    }
}
} // namespace drydock

BOOL WINAPI DllMain(HMODULE self, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) { DisableThreadLibraryCalls(self); drydock::Start(self); }
    // Without this line at the end of the log, something ended the game from outside, or it crashed.
    else if (reason == DLL_PROCESS_DETACH) drydock::Log("the game closed");
    return TRUE;
}
