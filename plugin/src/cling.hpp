// Where to draw a character that holds on to a ceiling or a wall: only sums, nothing of the game. Used by alien.cpp.
#pragma once
#include <algorithm>
#include <cmath>
#include <iterator>

namespace drydock::cling {
struct V { float x = 0, y = 0, z = 0; };
inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline float Dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V Cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float Length(V a) { return std::sqrt(Dot(a, a)); }
inline V Unit(V a, V otherwise) { const float l = Length(a); return l > 1e-3f ? a * (1 / l) : otherwise; }

struct Q { float x = 0, y = 0, z = 0, w = 1; };
inline V Turn(Q q, V v) { const V u{q.x, q.y, q.z}, t = Cross(u, v) * 2; return v + t * q.w + Cross(u, t); }
inline Q FromAxes(V x, V y, V z) { // where the three axes end up
    Q q; const float sum = x.x + y.y + z.z;
    if (sum > 0) { const float s = std::sqrt(sum + 1) * 2; q = {(y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, s / 4}; }
    else if (x.x > y.y && x.x > z.z) { const float s = std::sqrt(1 + x.x - y.y - z.z) * 2; q = {s / 4, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s}; }
    else if (y.y > z.z) { const float s = std::sqrt(1 + y.y - x.x - z.z) * 2; q = {(y.x + x.y) / s, s / 4, (z.y + y.z) / s, (z.x - x.z) / s}; }
    else { const float s = std::sqrt(1 + z.z - x.x - y.y) * 2; q = {(z.x + x.z) / s, (z.y + y.z) / s, s / 4, (x.y - y.x) / s}; }
    return q;
}
inline Q Between(Q a, Q b, float t) {
    float c = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
    if (c < 0) { b = {-b.x, -b.y, -b.z, -b.w}; c = -c; }
    float ka = 1 - t, kb = t;
    if (c < 0.9995f) { const float angle = std::acos(c), s = std::sin(angle); ka = std::sin(ka * angle) / s; kb = std::sin(kb * angle) / s; }
    Q q{a.x * ka + b.x * kb, a.y * ka + b.y * kb, a.z * ka + b.z * kb, a.w * ka + b.w * kb};
    const float l = std::sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); return {q.x / l, q.y / l, q.z / l, q.w / l};
}

enum { Floor, Ceiling, Wall };
struct Spot { V at; Q turn; };
struct Surface { int kind = Floor; V out{0, -1, 0}; float far_ = 0; }; // a flat surface: `out` points into the room, far_ = out . (any point on it)
constexpr float kWallHeight = 1.4f; // how high its middle is on a wall

// The game has it at `p`, on the floor. How it is drawn when it is `much` (0 to 1) of the way to the surface. Its own z is forward, its own y up.
inline Spot Hold(const Spot& p, const Surface& s, float much) {
    if (s.kind == Floor || much <= 0) return p;
    const V up{0, 1, 0}, ahead = Turn(p.turn, {0, 0, 1}); const float into = Dot(ahead, s.out);
    V along = ahead - s.out * into;
    if (s.kind == Wall) along = along + up * std::fabs(into); // where it would walk into the wall, it goes up it
    along = Unit(along - s.out * Dot(along, s.out), s.kind == Wall ? up : V{1, 0, 0});
    V at = p.at - s.out * (Dot(p.at, s.out) - s.far_);
    if (s.kind == Wall) at.y = p.at.y + kWallHeight;
    much = std::min(much, 1.0f);
    return {p.at + (at - p.at) * much, Between(p.turn, FromAxes(Cross(s.out, along), s.out, along), much)};
}

// How far along it is, from the part of the time that went by: it goes up softly, and comes down as a thing falls
inline float Up(float t) { return t * t * (3 - 2 * t); }
inline float Down(float t) { return 1 - (1 - t) * (1 - t); }
inline float UpTime(float much) { return 0.5f - std::sin(std::asin(std::clamp(1 - 2 * much, -1.0f, 1.0f)) / 3); } // the other way round
inline float DownTime(float much) { return 1 - std::sqrt(std::max(0.0f, 1 - much)); }
// The jump from the floor to the ceiling. The game's clip of the jump up into a vent (3 m) is played on the spot, and we draw the Alien along the way it
// goes in that clip: where it is after so many of its frames (30 in a second). x is to its side, y up, z ahead. It leaves the floor at frame 25.
constexpr float kFrames = 30, kLeaves = 25;
struct Key { float frame; V at; };
constexpr Key kLeap[] = {{0, {0, 0, 0}}, {4, {-0.08f, 0, 0.07f}}, {8, {-0.22f, 0, 0.21f}}, {12, {-0.3f, 0, 0.36f}}, {16, {-0.27f, 0, 0.5f}}, {20, {-0.2f, 0, 0.62f}}, {22, {-0.14f, 0, 0.64f}}, {25, {0.02f, 0, 0.57f}}, {26, {0.08f, 0.07f, 0.53f}},
    {27, {0.15f, 0.26f, 0.49f}}, {28, {0.21f, 0.54f, 0.44f}}, {29, {0.27f, 0.86f, 0.4f}}, {30, {0.32f, 1.18f, 0.37f}}, {31, {0.35f, 1.48f, 0.34f}}, {32, {0.36f, 1.71f, 0.33f}}, {34, {0.33f, 2.05f, 0.34f}}, {37, {0.23f, 2.48f, 0.34f}}, {41, {0.13f, 2.99f, 0.35f}}, {47, {0.13f, 3.7f, 0.35f}}};
constexpr float kLow = 2.2f, kHigh = 5.2f, kReachUp = 1.5f; // the ceilings it can jump to; how far below one it is when its hands are there
struct Leaping { V lift; float much; }; // how far from its place it is drawn, turned as it is, and how much of the way over to the ceiling
inline V Leap(float frame) {
    const Key* k = kLeap; if (frame <= 0) return k->at;
    for (const Key* end = std::end(kLeap); k + 1 < end; k++) if (frame < k[1].frame) return k->at + (k[1].at - k->at) * ((frame - k->frame) / (k[1].frame - k->frame));
    return k->at;
}
inline float Farther(float high) { return std::clamp((high - kReachUp) / kReachUp, 0.4f, 2.5f); } // than in the clip, whose vent is 3 m up
inline float LeapEnds(float high) { return kLeaves + 15 * std::sqrt(std::max(1.0f, Farther(high))); } // a longer way takes longer
inline Leaping LeapAt(float frame, float high) {
    const float far_ = Farther(high), slow = std::sqrt(std::max(1.0f, far_)); if (frame > kLeaves) frame = kLeaves + (frame - kLeaves) / slow;
    V v = Leap(frame); v.y = std::min(v.y * far_, std::max(0.0f, high - kReachUp));
    const float much = Up(std::clamp((frame - 29) / (kLeaves + 15 - 29), 0.0f, 1.0f)); v.x *= 1 - much; v.z *= 1 - much;
    return {v, much};
}
inline Spot Lift(const Spot& p, V lift) { return {p.at + Turn(p.turn, lift), p.turn}; }

// The grab from the ceiling. In a vent, the game plays two clips from one place, one on the Alien and one on the player: it hangs 4 to 5 m up, where
// nobody sees it, while the player looks up for a second or two; then it drops head first, and pulls the player up. Our Alien is on the ceiling already,
// so it crawls over the player in that time and joins its clip at the drop. It hangs head down there as it does here, so only its hips have to meet.
constexpr float kGrabLow = 2.4f, kHipsUp = 0.8f, kFall = 8; // the lowest ceiling for it; how high its hips are when it crawls; the frames after the drop in which they get to where the clip has them
struct HeadAt { float frame, up; };
struct Way { float drop, frames; V hips[int(kFall) + 1]; HeadAt head[8]; }; // hips: from the drop on, one for each frame. head: the player's, on the way up
constexpr Way kGrabs[] = {
    {32, 94, {{-0.06f, 2.99f, 0.65f}, {-0.12f, 2.8f, 0.74f}, {-0.11f, 2.58f, 0.79f}, {-0.11f, 2.54f, 0.78f}, {-0.12f, 2.44f, 0.75f}, {-0.14f, 2.3f, 0.71f}, {-0.16f, 2.15f, 0.67f}, {-0.17f, 1.96f, 0.62f}, {-0.18f, 1.78f, 0.57f}},
        {{52, 0.68f}, {56, 1.49f}, {60, 2.0f}, {64, 2.44f}, {68, 2.93f}, {72, 3.35f}, {80, 3.87f}, {92, 4.26f}}},
    {52, 110, {{-0.06f, 2.99f, 0.66f}, {-0.12f, 2.8f, 0.74f}, {-0.14f, 2.71f, 0.76f}, {-0.15f, 2.67f, 0.76f}, {-0.16f, 2.63f, 0.77f}, {-0.16f, 2.62f, 0.77f}, {-0.16f, 2.61f, 0.76f}, {-0.16f, 2.6f, 0.76f}, {-0.16f, 2.6f, 0.76f}},
        {{76, 1.18f}, {80, 1.51f}, {84, 1.87f}, {90, 2.36f}, {94, 2.65f}, {98, 3.0f}, {105, 3.85f}, {108, 4.12f}}}};
inline float GrabEnds(const Way& w, float high) { // the frame in which the player's eyes come to the ceiling: a vent has a hole there, a ceiling has none
    const float up = high - 0.35f; const HeadAt* h = w.head;
    for (; h + 1 < std::end(w.head); h++) if (up < h[1].up) return h->frame + (h[1].frame - h->frame) * std::clamp((up - h->up) / (h[1].up - h->up), 0.0f, 1.0f);
    return h->frame;
}
// Where it is drawn in the grab. from: where it would be drawn without one. over: the player's place and turn. high: the ceiling, from there.
inline Spot GrabAt(const Spot& from, const Spot& over, float high, const Way& w, float frame) {
    if (frame < w.drop) {
        const Spot there = Hold(over, {Ceiling, {0, -1, 0}, -(over.at.y + high)}, 1); const float much = Up(std::clamp(frame / (w.drop - 2), 0.0f, 1.0f));
        return {from.at + (there.at - from.at) * much, Between(from.turn, there.turn, much)};
    }
    const float t = std::min(frame - w.drop, kFall); const int i = std::min(int(t), int(kFall) - 1);
    const V hips = w.hips[i] + (w.hips[i + 1] - w.hips[i]) * (t - i), up{0, high - kHipsUp, 0};
    const V to{hips.x, std::min(hips.y, std::max(up.y, w.hips[int(kFall)].y)), hips.z}; // under a low ceiling it does not go up first
    return Lift(over, up + (to - up) * Up(t / kFall) - hips);
}
} // namespace drydock::cling
