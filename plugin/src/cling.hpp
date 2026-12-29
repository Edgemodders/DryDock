// Where to draw a character that holds on to a ceiling or a wall: only sums, nothing of the game. Used by alien.cpp.
#pragma once
#include <algorithm>
#include <cmath>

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
} // namespace drydock::cling
