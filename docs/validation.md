# Validation report · 1.0.0-rc.1

The reference checkout started at `4552ef8` on `v0.2-polar`. The AG Signature revision was exercised on Linux with Node.js 24.22.3, Playwright 1.61.1 and headless Chromium 156.0.8078.79.

## Automated checks

| Command | Local result |
| --- | --- |
| `npm test` | 27 tests passed, including preset rendering at 44.1, 48 and 96 kHz across the bank, frequency checks, folded harmonics, FM sidebands, filters, the full matrix, note lifecycle, voice allocation, timing, effects, JSON compatibility, modal tuning, velocity response, high-frequency limits, damping, polyphonic pressure and macro reuse |
| `CHROMIUM=/usr/bin/chromium npm run test:browser` | All seven editor pages passed horizontal overflow checks at eight viewport sizes. The test observed real AudioWorklet output, silence after panic, local keys, Hold, demo cancellation, spectrum selection, live edits, save/load, program change and simulated channel 16 MIDI, key pressure, pointer velocity and program links |
| `node scripts/audition.js` | 20 seconds, 48 kHz stereo, signed 16-bit PCM. Two renders matched byte for byte. Peak after export normalization was −0.8 dBFS |
| `git diff --check -C --find-copies-harder v0.2-polar...HEAD` | No whitespace errors with copy detection. The unmodified Polar archive retains its original whitespace. |

Browser viewports in pixels were 1440×900, 1280×720, 1024×768, 768×1024, 390×844, 320×640, 844×390 and 568×320. The test serves local modules on a temporary loopback port. Omit `CHROMIUM` to use Playwright's installed Chromium. Set `CAPTURE` to an existing directory to save screenshots.

The listening example starts with FM electric piano, introduces a moving wavetable layer, then combines an arpeggio, pluck and stacked lead before returning to the opening sounds. File output includes peak normalization and a final fade. Measure raw engine levels in the Node tests before drawing gain-staging conclusions.

## Performance

`npm run bench` renders 128-frame stereo buffers at 48 kHz. Each case warms up for one second of audio and then renders five one-second trials. The table reports wall-clock milliseconds per second of audio in one reference run.

| Workload | Median | Slowest trial |
| --- | ---: | ---: |
| Sunrise Lead, eight keys | 54.7 | 61.5 |
| Prism, 16 keys | 98.6 | 102.5 |
| 16 different parts, one held key each | 229.6 | 259.7 |
| 32 requests at 32-way unison, capped at 256 lanes | 96.8 | 115.2 |
| AG Solstice II, eight keys with repeated strikes | 152.4 | 159.6 |
| AG Felt, 16 keys with repeated strikes | 154.9 | 166.9 |

Each AG case re-strikes one key every 20 buffers, including voice releases and initial excitation. In a separate comparison with `445ca97`, the 24 previous programs produced identical Float32 samples for a 540-block two-note sequence with pitch bend, channel pressure and releases per program. Sample rates rotated through 44.1, 48 and 96 kHz. Other articulations and live edits need further coverage.

These offline timings depend on host load, JIT compilation and processor speed. They exclude browser scheduling and device I/O. The slowest one-second trial cannot establish a worst-case audio callback deadline. At 48 kHz a 128-frame callback has about 2.67 ms. Use a performance trace and an audio recording to check underruns on each target device.

## Checks before a production release

- [ ] Audition all 32 programs on speakers and headphones. Review timbre, level matching, stereo collapse, voice stealing, patch switches, fast parameter edits and long reverb tails.
- [ ] Record a sustained 16-part performance on desktop and mobile hardware. Monitor audio deadlines, memory growth, thermal throttling and dropouts at device-native sample rates.
- [ ] Test additional browser engines, physical touch input, orientation changes, interrupted audio sessions and background/foreground recovery.
- [ ] Verify physical MIDI channel layers, sustain, bend, pressure, hot-plug, permission denial and reconnect behavior.
- [ ] Load user-created Polar patches, compare against the archived instrument, and recheck exported performances after a reload.
- [ ] Complete accessibility review with keyboard-only operation and screen readers.

Keep the candidate untagged and unpublished pending validation.
