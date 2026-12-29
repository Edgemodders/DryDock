// Puts our own function in front of one of the game's, in memory. Used by saves.cpp and alien.cpp.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>

namespace drydock {
template <class T> T& At(void* object, uint32_t offset) { return *reinterpret_cast<T*>(static_cast<uint8_t*>(object) + offset); }

// Whether `code` is there: bytes in hex, "??" for one that is different each time.
inline bool Looks(const uint8_t* at, const char* code) {
    for (; *code; at++) {
        if (*code != '?') { unsigned want = 0; if (sscanf_s(code, "%2x", &want) != 1 || *at != want) return false; }
        code += 2; if (*code == ' ') code++;
    }
    return true;
}

inline void Jump(uint8_t* at, const void* to) { const auto far_ = int32_t(uintptr_t(to) - uintptr_t(at) - 5); at[0] = 0xE9; std::memcpy(at + 1, &far_, 4); }

// Puts a jump to our function at the start of the game's. `room` gets the `take` bytes that were there and a jump to the rest: calling it is
// calling the original. None of those bytes may depend on its place, except one call: `call` is where its distance is, and it is put right.
inline bool Detour(uint8_t* at, int take, void* ours, uint8_t* room, void*& before, int call = 0) {
    std::memcpy(room, at, take);
    if (call) { int32_t distance; std::memcpy(&distance, room + call, 4); distance += int32_t(uintptr_t(at) - uintptr_t(room)); std::memcpy(room + call, &distance, 4); }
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

// Makes one call in the game's code go to our function. `before` is where it went.
inline bool Redirect(uint8_t* at, void* ours, void*& before) {
    int32_t far_; std::memcpy(&far_, at + 1, 4); before = at + 5 + far_; // first: the call may be made at once
    DWORD old; if (at[0] != 0xE8 || !VirtualProtect(at, 5, PAGE_EXECUTE_READWRITE, &old)) return false;
    far_ = int32_t(uintptr_t(ours) - uintptr_t(at) - 5); std::memcpy(at + 1, &far_, 4);
    VirtualProtect(at, 5, old, &old); FlushInstructionCache(GetCurrentProcess(), at, 5);
    return true;
}
} // namespace drydock
