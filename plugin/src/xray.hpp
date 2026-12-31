// The X-ray: what its files share. xray.cpp decides when it shows and where the Alien's bones are, xray_draw.cpp draws it.
#pragma once
#include "xray_body.hpp"
#include <algorithm>
#include <cmath>
#include <vector>

struct ID3D11Device; struct ID3D11DeviceContext; struct ID3D11RenderTargetView;

namespace drydock::xray {
struct V { float x = 0, y = 0, z = 0; };
struct Q { float x = 0, y = 0, z = 0, w = 1; };
inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V Turn(Q q, V v) { // v, turned by q
    const V t{2 * (q.y * v.z - q.z * v.y), 2 * (q.z * v.x - q.x * v.z), 2 * (q.x * v.y - q.y * v.x)};
    return {v.x + q.w * t.x + q.y * t.z - q.z * t.y, v.y + q.w * t.y + q.z * t.x - q.x * t.z, v.z + q.w * t.z + q.x * t.y - q.y * t.x};
}
inline Q operator*(Q a, Q b) { return {a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z}; }

// A round piece of the body in the world, in metres: from a to b, thicker or thinner along the way
struct Capsule { V a, b; float a_radius, b_radius; Kind kind; };

// ---- When it shows, and what that costs. No Windows and no game in here, so that a test can play it through.
struct Settings { bool enabled = false; int key = 'X', pad = 0x0001; bool hold = true; float seconds = 30; bool free = false; float noise = 10; }; // seconds: what one battery lasts. noise: how far away the Alien hears it come on, in metres
struct In { bool pressed = false, playing = false; double clock = 0, real = 0; int batteries = -1; bool given = false, refused = false, look = false; }; // clock: the game's. batteries: -1 not known. given, refused: the answer to `ask`. look: on, whatever the button and the battery say
struct Rules {
    double charge = 0; // seconds left of the battery in use
    float much = 0, sign = 0; // how much of the picture and of the battery sign is there, 0 to 1
    bool on = false, none = false, ask = false, began = false; // none: pressed without a battery. ask: takes one from the player, please. began: it came on just now

    void Step(const Settings& s, const In& in) {
        const double real = std::clamp(in.real - real_, 0.0, 0.1), went = in.clock - clock_; const bool dark = !on && much <= 0;
        if (in.clock != clock_) moved_ = in.real;
        if (went < 0) { charge = 0; ask = false; } // a save was loaded, and it has its own batteries
        real_ = in.real; clock_ = in.clock;
        if (in.given) { charge += s.seconds; ask = false; }
        if (in.refused) { ask = false; Refuse(in.real); }

        const bool edge = in.pressed && !was_; was_ = in.pressed;
        if (!s.enabled || !in.playing) held_ = false;
        else if (s.hold) held_ = in.pressed && (held_ || edge);
        else if (edge) held_ = !held_;
        const bool runs = in.real - moved_ < 0.25; // not in the pause menu
        const bool free = s.free || in.look;
        if (on && !free && went > 0) charge = std::max(0.0, charge - std::min(went, 0.25));
        on = (held_ || (in.look && in.playing)) && runs;
        if (on && !free && charge <= 0) {
            if (in.batteries == 0) Refuse(in.real);
            else if (!ask) { ask = true; asked_ = in.real; }
            on = false;
        }
        if (!held_ || free) ask = false;
        began = on && dark; // not from one battery to the next
        none = in.real < none_until_ && s.enabled && in.playing;
        // While the next battery goes in it stays as it is: no blink between two batteries
        if (!(ask && much > 0 && runs && in.real - asked_ < 0.5)) much = To(much, on, real);
        sign = To(sign, on || none, real);
    }

private:
    double clock_ = 0, moved_ = -1, real_ = 0, none_until_ = -1, asked_ = 0; bool was_ = false, held_ = false;
    void Refuse(double real) { held_ = on = false; none_until_ = real + 1.6; }
    static float To(float now, bool there, double dt) { return std::clamp(now + float(dt / 0.12) * (there ? 1 : -1), 0.0f, 1.0f); }
};

// ---- xray_draw.cpp
struct Picture {
    float view_projection[16]{}; // rows, for points written as a row: clip = point * this
    float height_scale = 1; // how high one metre is at one metre away, as a part of half the screen
    const std::vector<Capsule>* capsules = nullptr;
    float much = 0, sign = 0, charge = 0, seconds = 0; // charge: 0 to 1 of the battery in use
    int batteries = 0; bool none = false, free = false;
};
struct Dot { float x, y, radius, kind; }; // on the mask, in its pixels. kind: of flesh how thick it is, in metres; -1 a bone, -2 a rib
bool OnScreen(const Capsule& c, const Picture& p, float width, float height, Dot out[2]); // false: nothing of it can be seen
bool Draw(ID3D11Device* device, ID3D11DeviceContext* context, ID3D11RenderTargetView* target, unsigned width, unsigned height, const Picture& picture); // changes the context's settings
void ForgetDevice();
const char* DrawProblem(); // null: none
} // namespace drydock::xray
