// When a shotgun hit stuns the Alien, and for how long. Only the rules: alien.cpp asks each frame what is to be done, and does it. Tested in tests/alien.cpp.
//
// The game's stun is one clip of 3.2 seconds. Its behaviour tree starts it when the gauge is full, and empties the gauge in each step while the Alien
// lies there. So for a longer one we keep filling the gauge around the end of the clip: when that is over, the tree finds a full gauge and starts it again.
#pragma once
#include <cmath>

namespace drydock::stun {
enum { ByGame, EachHit, NoHit }; // how the game has it: enough pellets from near by; each hit; no hit
enum { Nothing, Fill, Drain, End }; // what is to be done now: fill its stun gauge, so that it falls over; empty the gauge again; end the clip it plays, and empty the gauge
constexpr double kClip = 3.2, kBefore = 0.8, kAfter = 0.4, kWorth = 0.5, kWait = 2, kGap = 1, kCalm = 0.2; // seconds: how long the clip is; when the gauge is filled, before and after its end; what is too short to play it again for; how long a stun may take to begin, and to begin again; how long the gauge is kept empty at the end

struct Rules { int hits = ByGame; bool saves = false; double seconds = 3; }; // saves: one stun, and one more for each save station that was used
struct State {
    bool ready = true; // a stun is there to be used, when they go by saves. Never more than one
    bool waits = false, runs = false, lay = false; // asked for; it is stunned; it lay there in the last frame
    double since = 0, until = 0, clip = 0, seen = 0, calm = 0; // when it was asked for, when it is over, when a clip began, when it last lay there, until when the gauge is kept empty
    unsigned count = 0;

    void Saved() { ready = true; }
    void Again() { const unsigned n = count; *this = {}; count = n; } // another level, or a save was loaded
    void Gone() { waits = runs = lay = false; calm = 0; } // the one that lay there is no longer in the level
    bool Busy() const { return waits || runs || calm > 0; }
    // It was hit. False: this one does nothing. can: it is in the level, on its feet or hands, and in no scene; stunned: it lies there already
    bool Hit(const Rules& r, double now, bool can, bool stunned) {
        if (r.hits != EachHit || waits || runs || stunned || !can || (r.saves && !ready)) return false;
        waits = true; since = now; if (r.saves) ready = false;
        return true;
    }
    int Step(const Rules& r, double now, bool stunned) { // each frame. stunned: it plays the clip
        if (waits) {
            if (stunned) { waits = false; runs = lay = true; clip = seen = now; until = now + r.seconds; calm = 0; count++; return Nothing; }
            if (r.hits == EachHit && now - since <= kWait) return Fill;
            waits = false; ready = true; calm = now + kCalm; return Drain; // it could not be stunned just now: this one is not lost
        }
        if (runs) {
            const bool more = until - now > kWorth;
            if (stunned) {
                if (!lay) clip = now;
                lay = true; seen = now;
                if (now >= until) { runs = false; calm = now + kCalm; return End; }
                const double part = std::fmod(now - clip, kClip); // where in the clip it is, if each began when the last one ended
                return more && (part > kClip - kBefore || (part < kAfter && now - clip > kClip)) ? Fill : Nothing;
            }
            lay = false;
            if (more && now - seen < kGap) return Fill;
            runs = false; calm = now + kCalm;
        }
        if (calm > 0) { if (now < calm) return Drain; calm = 0; }
        return Nothing;
    }
    double Left(double now) const { return runs && until > now ? until - now : 0; }
};
} // namespace drydock::stun
