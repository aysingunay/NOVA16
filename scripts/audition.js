// Render the real engine to a small deterministic stereo WAV for listening tests.
import { writeFileSync } from 'node:fs'
import { Engine } from '../src/dsp/engine.js'
import { part } from '../src/presets.js'

const rate = 48000
const beat = rate / 2
const frames = beat * 40
const left = new Float32Array(frames)
const right = left.slice()
const engine = new Engine(rate, [part(0, 16), part(1, 19), part(2, 3), part(3, 8), part(4, 9)])
const events = []
function play(index, notes, start, duration, velocity) {
  for (const key of notes) {
    events.push({ index, key, value: velocity, frame: Math.round(start * beat) })
    events.push({ index, key, value: 0, frame: Math.round((start + duration) * beat) })
  }
}
const chords = [
  [57, 60, 64, 71],
  [53, 57, 60, 67],
  [55, 59, 62, 69],
  [52, 56, 59, 66]
]
for (let bar = 0; bar < 8; bar++) {
  const chord = chords[bar % 4]
  const t = bar * 4
  if (bar < 4) {
    play(0, chord, t, 2.85, 0.86)
    play(0, [chord[2] + 12], t + 2.5, 0.5, 0.74)
    if (bar >= 2) play(1, chord, t, 3.85, 0.55)
  } else {
    play(4, chord.slice(0, 3), t, 3.9, 0.68)
    for (const step of [0, 1.5, 2.5, 3]) play(2, [chord[0] - 12], t + step, 0.42, 0.92)
    play(3, [chord[2] + 12], t, 1.2, 0.85)
    play(3, [chord[3] + 12], t + 1.5, 0.38, 0.7)
    play(3, [chord[1] + 12], t + 2, 1.6, 0.8)
  }
}
play(0, chords[0], 32, 2.8, 0.94)
play(1, chords[0], 32, 2.9, 0.66)
let cursor = 0
for (const { frame, index, key, value } of events.sort((a, b) => a.frame - b.frame)) {
  engine.render(left.subarray(cursor, frame), right.subarray(cursor, frame))
  engine.note(index, key, value)
  cursor = frame
}
engine.render(left.subarray(cursor), right.subarray(cursor))

const data = Buffer.alloc(44 + frames * 4)
data.write('RIFF', 0)
data.writeUInt32LE(data.length - 8, 4)
data.write('WAVEfmt ', 8)
data.writeUInt32LE(16, 16)
data.writeUInt16LE(1, 20)
data.writeUInt16LE(2, 22)
data.writeUInt32LE(rate, 24)
data.writeUInt32LE(rate * 4, 28)
data.writeUInt16LE(4, 32)
data.writeUInt16LE(16, 34)
data.write('data', 36)
data.writeUInt32LE(frames * 4, 40)
let peak = 0
for (let i = 0; i < frames; i++) {
  peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
}
if (!Number.isFinite(peak) || peak <= 0 || peak > 1) throw new Error('Invalid render')
for (let i = 0; i < frames; i++) {
  const gain = (30000 / peak) * Math.min(1, (frames - i) / rate)
  data.writeInt16LE(Math.round(left[i] * gain), 44 + i * 4)
  data.writeInt16LE(Math.round(right[i] * gain), 46 + i * 4)
}
writeFileSync(process.argv[2] ?? 'NOVA16-audition.wav', data, { flag: 'wx' })
