# Engine reference

## Ownership and signal flow

NOVA16 has no server-side processing. The browser reads native ES modules. The editor owns the 16 serializable part states and a separate master level. The AudioWorklet owns oscillator phases, envelopes, filter memories, note ownership, scheduling, effects and mixing. The engine can also run without browser globals.

```text
User input / MIDI → app.js → message port → worklet.js → Engine
                                               │
                          ┌────── one part × 16 ┴────────────────┐
                          │ Held keys → optional arp → voice pool│
                          │    ┌────────── one voice ─────────┐  │
                          │    │ OSC 1 × OSC 2 / sum          │  │
                          │    │ + OSC 3–4 + Sub 1–2 + noise  │  │
                          │    │ + optional string body      │  │
                          │    │ → Filter 1 → 2 → 3 → 4       │  │
                          │    │ → ADSR, width and pan        │  │
                          │    └──────────────────────────────┘  │
                          │ Voice sum → FX → part level and pan  │
                          └──────────────────────────────────────┘
                                         ↓
                          Master gain → soft ceiling → analyser → stereo out
```

| File | Responsibility |
| --- | --- |
| `src/parameters.js` | Control ranges, menu values, defaults and modulation indices |
| `src/signature.js` | AG Signature program definitions |
| `src/dsp/resonator.js` | Velocity-sensitive modal string model |
| `src/presets.js` | Program bank, session state, validation and migration |
| `src/app.js`, `src/midi.js` | Local key ownership, MIDI input, patch selection and import/export |
| `src/editor.js`, `src/controls.js` | Editor pages, keyboard-accessible dials and oscillator plots |
| `src/audio.js`, `src/worklet.js` | AudioContext creation, port messages, stereo I/O and analysis |
| `src/dsp/engine.js` | Parts, notes, sustain, voice allocation and output |
| `src/dsp/arp.js` | Held-note ordering, step timing, gate and swing |
| `src/dsp/voice.js`, `src/dsp/oscillator.js` | Oscillator bank, filter cascade and voice amplitude |
| `src/dsp/modulation.js` | Patch compilation, envelopes, LFOs and modulation matrix |
| `src/dsp/effects.js` | Per-part dynamics, tone and spatial processing |

## Render contract

Construct `new Engine(sampleRate, states)` with the result of `session()` or a smaller array of part states for offline work. Call `note(partIndex, midiKey, normalizedVelocity)`. A velocity of zero releases the key. Pass two separate, equally sized Float32Arrays to `render(left, right)`. The engine overwrites the buffers, retains time and state, and accepts variable frame counts. Use `panic()` for immediate silence. The [audition script](../scripts/audition.js) demonstrates sample-indexed events.

The worklet receives compiled snapshots through structured cloning. `preparePart` computes lane tuning and gains, enables connected modulators and compacts nonzero matrix routes on the control thread. Messages apply at audio callback boundaries. A regular update changes the live patch. A replacement clears that part before installing its new sound. MIDI program changes are resolved in the editor to keep the display synchronized.

| Port event | Fields beyond type | Action |
| --- | --- | --- |
| note | index, key, value, midi | Press or release a local or MIDI key |
| keyPressure | index, key, value | Apply normalized pressure to one held source key |
| control | index, key, value | Set bend, mod, pressure, volume, pan or sustain |
| update | index, state, replace | Install a compiled part snapshot |
| master | value | Set a normalized global gain |
| silence | index | Clear one part |
| panic | none | Clear every part |

Each render call processes at most 32 frames between modulation updates. An arpeggiator boundary can shorten the block further. Phase accumulation, filter integration, effect delays and gain interpolation run per sample. Voice, filter, scratch and delay storage are allocated up front. The render loop reuses typed arrays. Unused oscillators, inactive routes and silent effects are skipped. A held silent voice remains eligible for live edits.

The shared pool holds 32 note voices and a budget of 256 active oscillator lanes. One enabled sub costs one lane. A primary costs its unison count, including when a route can raise its level from zero. A voice with four 32-way stacks and both subs costs 130 lanes. The optional string body reserves four additional lanes per voice while enabled. When either budget is exhausted, released voices are stolen first, then the oldest active voices. Stolen contributions decay briefly before effects. The budget applies to all parts together and is rechecked when editing a patch.

## Oscillators and filters

Pitch is referenced to MIDI note 69 at 440 Hz. Note, oscillator pitch, part shift, program transpose, glide, bend and matrix amounts combine in semitone space. Fine tuning and unison detune use cents. Amplitudes are normalized by the square root of summed lane energy. Pan uses square-root gains. Unison oscillators start at staggered phases. For a normalized lane offset x from −1 to +1, Hypersaw uses x(0.4 + 0.6x²) for detuning and adds slow lane-dependent drift. Side Mix preserves the center lane or central pair.

- Saw and variable pulse waves apply polynomial band-limited step corrections at wrap and pulse edges. Pulse generation subtracts the duty-cycle offset.
- Sine lookup uses linear interpolation. Triangle and wavetable generation use 2,048-sample periodic tables with guard samples. Four phase-aligned frames have nine harmonic limits from 1 to 256 partials. Interpolation across frames and adjacent pitch levels reduces timbre jumps.
- FM integrates a sinusoidal modulator into carrier phase. The ratio spans 0.25–12 and full-scale index is 8 radians. The index is reduced at high frequencies using an occupied-bandwidth estimate. Oscillators fade between 0.44 and 0.49 times the sample rate.
- Each serial stereo filter uses a topology-preserving state-variable integrator pair per channel. The frequency mapping is 30 × 600^(control/100) Hz. The final cutoff is clamped between 10 Hz and 45% of sample rate. The warped coefficient interpolates over each block. Input drive uses a hyperbolic tangent. The four outputs derive lowpass, bandpass, highpass and notch responses from the same states.

These techniques reduce aliasing. Nonlinear drive, ring modulation, FM and aggressive high-frequency modulation can still produce folded energy.

## String resonance

`body` defaults to zero, preserving the original signal path. At a positive level a bank of 16 damped complex oscillators adds a centered signal before the serial filters. Each mode follows the voice pitch, including global pitch modulation and bend. Oscillator-specific tuning affects the separate oscillator layers. The excitation models an instantaneous strike. There is no sampled piano, soundboard coupling or sympathetic resonance across keys.

For harmonic index h starting at 1, define B = 0.0012 × (stiffness / 100)². The mode frequency is f₀ × h × √((1 + Bh²) / (1 + B)). This keeps the fundamental in tune. The per-sample radius is 0.001 raised to the power (1 + 0.002 × loss × (h² − 1)) / (sampleRate × ringtime). The oscillator rotates and decays once per sample. Rotations are cached while pitch stays fixed. Modes taper from 0.42 to 0.48 times the sample rate. A mode returning from above that limit enters with its aged amplitude and a short gain ramp.

The strike weight at position p is sin(πhp) / h^slope. The slope ranges from 2.2 to 0.65 as effective hardness increases. Lower velocities soften the strike according to Sensitivity. Weights are normalized by their root sum of squares before the level, touch attenuation and high-frequency taper. The shared amplitude envelope limits every mode. Releasing a key still respects the pedal and voice allocation rules.

## Modulation

Envelope 1 controls the voice lifetime and amplitude. Envelope 2 drives bipolar filter amounts. Attack, decay and release use a curve exponent of 2^(curve/50). Release starts at the current envelope level, including when interrupted during attack. Velocity sensitivity scales each envelope independently. All eight LFOs have key-relative phase, rate, depth, delay and smoothing. Sample and hold uses a seeded generator. LFO 1 also drives filter 1 directly, with the wheel added to its depth.

MIDI polyphonic pressure (0xA0) and upward pointer travel feed Key Pressure. Each part stores pressure by source key. Each voice smooths it with an 8 ms time constant when routed. An arp step retains its source key even when transposed up an octave. Release tails tend to zero pressure. Retrigger, final release and panic clear stored values. Channel pressure (0xD0) remains a separate part-wide source. Two devices on the same channel and key share the key state.

The compiler records active destinations. Voices refresh macros when they start or receive a new patch, then skip empty matrices and clamp only routed destinations.

A route multiplies its source by a bipolar percentage. Contributions add at each destination, then clamp to ±1. Envelopes, velocity, wheel, pressure and macros are unipolar. LFOs and pitch bend are bipolar. Key tracking is relative to C4. The source and target families are declared in `parameters.js`.

| Destination | Full-scale contribution |
| --- | --- |
| Pitch, Pitch 1–4 | ±12 semitones, globally or per primary |
| Cutoff, Cutoff 1–4 | ±5 octaves, globally or per filter |
| Resonance | ±100 percentage points on each filter |
| Volume | Multiply the envelope gain by 0–2 |
| Pan | Left to right within the voice |
| Level 1–4 | ±100 percentage points on one primary |
| Wavetable, FM | Full position or normalized index range for oscillators in the corresponding mode |
| Pulse Width | ±45 percentage points, constrained to 5–95% |

## Timing and effects

The arpeggiator converts tempo and division into fractional sample periods. Each step carries its rounding error forward. Swing adds and subtracts up to half a period on alternating steps. Gate duration is a fraction of the resulting period. Key changes rebuild the ordered note list. Notes above MIDI 127 are omitted. The demo uses UI timers and is separate from the audio-clock arpeggiator.

Each part has a stereo rack. Saturation feeds low and high shelving adjustments around 220 Hz and 4.2 kHz. Chorus uses complementary modulated delay taps. The echo uses interpolated reads, smoothing of time changes, cross-feedback, tone damping and a feedback ceiling of 85%. The reverb uses pre-delay and four unequal feedback delays. Orthogonal rotations control diffusion, with loop gain below one. A stereo-linked compressor uses a peak follower with 3 ms attack and 150 ms release. The final stereo bus soft-limits sample magnitudes above 0.8 towards 0.99. This is a sample ceiling and does not meter intersample peaks.

## Files and compatibility

A patch is a JSON object with `version`, `name` and a flat `params` object. A performance has `version` and exactly 16 `parts`. Each part carries its own name, parameters, MIDI channel (1–16), gain (0–100), pan (−100–100), shift (−24–24) and Boolean mute. Part indices in code are zero-based. MIDI channel labels are one-based. Master volume, transport, performance controllers and running DSP state are transient.

Patches and individual parts support optional `author`, `category` and `bank` strings. The importer trims each value, limits it to 64 UTF-16 code units and discards empty or non-string values. Replacing a patch also replaces its credits. The browser copies parts with a bank name into a temporary preset collection when loading a performance. It groups entries in first-seen bank order and preserves part order within each bank. The copies exclude mixer fields.

The importer builds a new state before committing it. It accepts a recognized subset of parameters, fills absent fields from defaults, clamps and quantizes finite values, and ignores unknown fields. It rejects empty or unrecognized patches and malformed part sets. The UI limits input to 2 MB. Original 0.x patch names and matching controls are accepted. The original source is retained in `legacy/index.html`.
