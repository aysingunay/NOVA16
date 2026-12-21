# NOVA16

**v1.0.0-rc.1 · Release candidate**

NOVA16 is an open-source hybrid synthesizer for sound design and performance. Play a single patch from the keyboard or address 16 independent parts over MIDI. The audio engine runs in an AudioWorklet. The same DSP modules render offline in Node.js.

![NOVA16 showing the Sunrise Lead factory program](docs/instrument.png)

## Play

Serve the repository over HTTPS or localhost. With Python 3 installed, run this command from the project root.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

Open [localhost:3000](http://localhost:3000) in a browser with Web Audio and AudioWorklet support. Start at a low listening level. Press **Power**, then **Demo**, or play **A W S E D F T G Y H U J K**. Press **Escape** to stop all sound.

No build step or runtime package installation is required. Direct file URLs lack the secure context and module loading required by the new engine. The [standalone Polar instrument](legacy/index.html) remains available, unchanged from `v0.2-polar` at `4552ef8`.

Try [AG Solstice II](http://localhost:3000/?program=D001) for a layered trance pluck or [AG Felt](http://localhost:3000/?program=D004) for a struck string. Click near the front edge of a key for a brighter attack and drag up while holding a note for key pressure.

The **Panel finish** selector at the right of the editor tabs switches between Moonstone and the original Graphite finish. On smaller screens, tap the circular swatch. NOVA16 stores this preference locally when browser storage is available. The finish has no effect on audio or patch files.

## Instrument

- Four primary oscillators with virtual analog, Hypersaw, wavetable and FM engines, plus two sub-oscillators, noise and ring modulation
- Up to 32 unison lanes per primary oscillator, four serial resonant filters, eight envelopes, eight LFOs, 16 macros and 64 modulation slots per patch
- Independent arpeggiators, saturation, shelving EQ, chorus, stereo delay, reverb and compression for each part
- An optional velocity-sensitive string resonator, MIDI polyphonic key pressure and per-key touch gestures
- Four banks of eight factory programs, JSON patch and performance files, and optional Web MIDI input

Read the [player guide](docs/guide.md) for patch recipes and MIDI controls. The [technical reference](docs/architecture.md) covers DSP, scheduling and file formats. See the [release notes](CHANGELOG.md) and [validation plan](docs/validation.md) before using the candidate in a live set.

## Development

Use Node.js 20 or later. The offline tests and benchmark use only built-in modules. Playwright and Prettier are development dependencies.

```sh
npm ci
npm test
npm run bench
npx playwright install chromium
npm run test:browser
node scripts/audition.js
```

The last command writes a 20-second stereo example to `NOVA16-audition.wav`. Pass a different path to keep a previous render. Use Semantic Versioning and Conventional Commits. Include a regression test for changes to signal processing or event handling.

## License

NOVA16 is distributed under the [GNU General Public License v3](LICENSE). Original instrument design by Aysin Gunay.
