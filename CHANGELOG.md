# Release notes

## 1.0.0-rc.1 — Release candidate

### Added

- Moonstone panel finish with indigo controls and mint displays, plus a panel selector that retains the original Graphite finish
- A modular stereo AudioWorklet engine with four main oscillators, two subs, noise, ring modulation, virtual analog waveforms, Hypersaw, wavetable morphing and FM
- Four multimode resonant filters, eight envelopes, eight LFOs, 16 macros and 64 modulation slots per patch
- A per-part rack with saturation, shelving EQ, chorus, cross-feedback delay, reverb and compression
- Sixteen independent parts, audio-clock arpeggiators, Web MIDI input, channel layering, and whole-performance JSON files
- Thirty-two factory programs across Polar, Voltage, Digital and AG Signature, with direct selection through a query such as `?program=D001`
- An optional 16-mode string resonator with strike position, stiffness, damping and velocity-sensitive excitation
- Polyphonic key pressure from MIDI or vertical gestures, with source-key tracking across arpeggiator octaves
- Optional author, category and bank tags for individual sounds and performances, with imported banks available from the preset menu
- A responsive editor, live waveform and spectrum views, offline rendering, automated tests, throughput benchmarks and a listening example

### Changed

- Original keyboard, Hold, Demo, wheels, five programs and patch workflow carry forward. The original standalone instrument remains in [legacy](legacy/index.html).
- Previously inactive controls are either connected to real processing or omitted. The editor exposes mode-specific controls. Migrated 0.x patches bypass the three originally dormant filters.
- The new engine requires a browser with AudioWorklet support and a secure origin or localhost. Existing patches can sound different because oscillator, filter, modulation, effects and gain algorithms changed.

### Known limitations

- A global pool of 32 note voices and 256 oscillator lanes limits dense multitimbral stacks. Heavy patches can trigger stealing or miss deadlines on slower devices.
- The engine uses built-in wavetable frames, two-operator FM per oscillator, an internal arpeggiator clock and one stereo output. Web MIDI support and permissions depend on the browser. There is no external clock sync, MPE or MIDI output.
- Patch replacements and panic clear tails immediately. Abrupt waveform, routing or program changes can introduce discontinuities. Extreme FM and nonlinear processing can alias.
- The browser suite uses headless Chromium and simulated MIDI. Physical devices, additional browser engines, listening tests and long-session performance remain open in the [validation plan](docs/validation.md).

No production release has been published.
