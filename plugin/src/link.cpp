// The named pipe to the host program. One host at a time.
// Messages, both ways: uint32 type, uint32 length, then the bytes. (The same format as REDnode.)
//   2 JSON   one UTF-8 object
//   4 RECT   (host -> game) window, full width, full height, x, y, width, height, then BGRA pixels
//   5 SHARED (host -> game) window, width, height, frame id, then a uint64 handle to a GPU texture in the host
#include "drydock.hpp"
#include "json.hpp"
#include <atomic>
#include <cstring>
#include <deque>
#include <mutex>
#include <thread>

namespace drydock {
namespace {
constexpr uint32_t kJson = 2, kRect = 4, kShared = 5;
constexpr uint32_t kMaxMessage = 80u << 20;
constexpr size_t kMaxQueued = 512;

std::mutex g_mutex;
std::deque<std::string> g_queue;
HANDLE g_send_event = nullptr;
std::atomic_bool g_connected{false};
std::atomic<DWORD> g_heard{0}; // when the last message came. The host sends one twice a second
HANDLE g_host = nullptr; // only touched by the link thread

void OnShared(const uint8_t* data) {
    uint32_t h[4]; uint64_t handle;
    std::memcpy(h, data, 16); std::memcpy(&handle, data + 16, 8);
    SharedFrame f; f.width = h[1]; f.height = h[2]; f.id = h[3];
    const auto theirs = reinterpret_cast<HANDLE>(static_cast<uintptr_t>(handle)); // handles fit in 32 bits, even from a 64-bit program
    if (!f.width || !f.height || f.width > 4096 || f.height > 4096 || !g_host
        || !DuplicateHandle(g_host, theirs, GetCurrentProcess(), &f.handle, 0, FALSE, DUPLICATE_SAME_ACCESS)) {
        Log("link: could not take over a GPU picture (error %lu); asking for plain ones", GetLastError());
        AckFrame(f.id);
        SendJson("{\"event\":\"shared-failed\"}");
        return;
    }
    SubmitShared(h[0], f);
}

void OnMessage(uint32_t type, const std::vector<uint8_t>& body) {
    g_heard = GetTickCount();
    if (type == kShared && body.size() == 24) OnShared(body.data());
    else if (type == kRect) { if (!SubmitRect(body.data(), body.size())) Log("link: ignored a malformed picture"); }
    else if (type == kJson) {
        const std::string j(body.begin(), body.end());
        if (json::String(j, "cmd") == "host") {
            if (g_host) CloseHandle(g_host);
            g_host = OpenProcess(PROCESS_DUP_HANDLE, FALSE, (DWORD)json::Number(j, "pid"));
            Log("link: host %s connected", json::String(j, "version").c_str());
        }
        OnHostJson(j);
    }
}

bool WriteAll(HANDLE pipe, const std::string& data) {
    size_t done = 0;
    OVERLAPPED ov{}; ov.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    bool ok = true;
    while (ok && done < data.size()) {
        ResetEvent(ov.hEvent);
        DWORD n = 0;
        ok = WriteFile(pipe, data.data() + done, (DWORD)(data.size() - done), nullptr, &ov) || GetLastError() == ERROR_IO_PENDING;
        if (ok && WaitForSingleObject(ov.hEvent, 5000) != WAIT_OBJECT_0) { CancelIoEx(pipe, &ov); ok = false; }
        ok = GetOverlappedResult(pipe, &ov, &n, TRUE) && ok;
        done += n;
    }
    CloseHandle(ov.hEvent);
    return ok;
}

void Serve(HANDLE pipe) {
    std::vector<uint8_t> in, chunk(256 * 1024), body;
    OVERLAPPED ov{}; ov.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    auto start_read = [&] {
        ResetEvent(ov.hEvent);
        return ReadFile(pipe, chunk.data(), (DWORD)chunk.size(), nullptr, &ov) || GetLastError() == ERROR_IO_PENDING;
    };
    bool ok = start_read();
    while (ok) {
        const HANDLE events[] = {ov.hEvent, g_send_event};
        const DWORD which = WaitForMultipleObjects(2, events, FALSE, INFINITE);
        if (which == WAIT_OBJECT_0) {
            DWORD n = 0;
            if (!GetOverlappedResult(pipe, &ov, &n, FALSE) || !n) break;
            in.insert(in.end(), chunk.begin(), chunk.begin() + n);
            size_t at = 0;
            while (in.size() - at >= 8) {
                uint32_t head[2]; std::memcpy(head, &in[at], 8);
                if (head[1] > kMaxMessage) { Log("link: message too large, closing"); ok = false; break; }
                if (in.size() - at - 8 < head[1]) break;
                body.assign(in.begin() + at + 8, in.begin() + at + 8 + head[1]);
                OnMessage(head[0], body);
                at += 8 + head[1];
            }
            in.erase(in.begin(), in.begin() + at);
            if (ok) ok = start_read();
        } else if (which == WAIT_OBJECT_0 + 1) {
            std::deque<std::string> out;
            { std::scoped_lock _{g_mutex}; out.swap(g_queue); }
            for (auto& m : out) {
                const uint32_t head[2]{kJson, (uint32_t)m.size()};
                if (!(ok = WriteAll(pipe, std::string((const char*)head, 8) + m))) break;
            }
        } else break;
    }
    CancelIoEx(pipe, &ov);
    DWORD n = 0; GetOverlappedResult(pipe, &ov, &n, TRUE);
    CloseHandle(ov.hEvent);
}

void Run() {
    wchar_t name[200] = L"\\\\.\\pipe\\drydock-overlay";
    GetEnvironmentVariableW(L"DRYDOCK_PIPE", name, 200); // tests use a pipe of their own
    for (;;) {
        HANDLE pipe = CreateNamedPipeW(name, PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_REJECT_REMOTE_CLIENTS, 1, 256 * 1024, 4 * 1024 * 1024, 0, nullptr);
        if (pipe == INVALID_HANDLE_VALUE) { Log("link: no pipe (error %lu), trying again", GetLastError()); Sleep(3000); continue; }
        OVERLAPPED ov{}; ov.hEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);
        bool ok = ConnectNamedPipe(pipe, &ov) || GetLastError() == ERROR_PIPE_CONNECTED;
        if (!ok && GetLastError() == ERROR_IO_PENDING) { DWORD n; ok = GetOverlappedResult(pipe, &ov, &n, TRUE); }
        CloseHandle(ov.hEvent);
        if (ok) {
            { std::scoped_lock _{g_mutex}; g_queue.clear(); }
            g_heard = GetTickCount();
            g_connected = true;
            SendJson(std::string("{\"event\":\"hello\",\"version\":\"") + kVersion + "\",\"pid\":" + std::to_string(GetCurrentProcessId()) + "}");
            Serve(pipe);
            g_connected = false;
            ForgetWindows();
            ForgetAlien();
            ForgetXray();
            Log("link: host disconnected");
        }
        if (g_host) { CloseHandle(g_host); g_host = nullptr; }
        CloseHandle(pipe);
    }
}
} // namespace

bool HostConnected() { return g_connected; }
bool HostResponds() { return g_connected && GetTickCount() - g_heard < 3000; }

void SendJson(std::string json) {
    if (!g_connected) return;
    { std::scoped_lock _{g_mutex}; if (g_queue.size() >= kMaxQueued) return; g_queue.push_back(std::move(json)); }
    SetEvent(g_send_event);
}

void StartLink() {
    static bool started = false;
    if (started) return;
    started = true;
    g_send_event = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    std::thread(Run).detach();
}
} // namespace drydock
