import { targetIndex } from '../parameters.js'

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const SIZE = 2048
const sine = Float32Array.from({ length: SIZE + 1 }, (_, i) => Math.sin((i * 2 * Math.PI) / SIZE))
function lookup(table, phase) {
  const index = phase * SIZE
  const i = index | 0
  return table[i] + (table[i + 1] - table[i]) * (index - i)
}

// Four phase-aligned frames, with one level per octave. Each higher level adds
// only the new partials. Crossfade before the top harmonic reaches Nyquist.
function buildTables() {
  const tables = []
  const harmonics = [
    (h) => (h === 1 ? 1 : 0),
    (h) => (h % 2 ? (h % 4 === 1 ? 1 : -1) / (h * h) : 0),
    (h) => (h % 2 ? 1 / h : 0),
    (h) => (0.65 + 1.6 * Math.exp(-((h - 6) ** 2) / 6)) / h
  ]
  for (const weight of harmonics) {
    const levels = []
    const buffer = new Float32Array(SIZE + 1)
    for (let h = 1; h <= 256; h++) {
      const amount = weight(h)
      if (amount) for (let i = 0; i < SIZE; i++) buffer[i] += amount * sine[(i * h) & (SIZE - 1)]
      if ((h & (h - 1)) === 0) {
        const peak = Math.max(...buffer)
        levels.push(buffer.map((sample) => sample / peak))
      }
    }
    tables.push(levels)
  }
  return tables
}
const tables = buildTables()

function blep(t, dt) {
  if (t < dt) {
    const a = t / dt - 1
    return -a * a
  }
  if (t > 1 - dt) {
    const a = (t - 1) / dt + 1
    return a * a
  }
  return 0
}

export function saw(phase, dt) {
  return 2 * phase - 1 - blep(phase, dt)
}

export function pulse(phase, dt, width) {
  const d = phase - width
  // Remove the duty-dependent DC offset.
  return 2 * ((d < 0 ? 1 : 0) - width) + blep(phase, dt) - blep(d < 0 ? d + 1 : d, dt)
}

const SAW = 0,
  PULSE = 1,
  SINE = 2,
  TABLE = 3,
  FM = 4
const types = {
  sawtooth: SAW,
  square: PULSE,
  sine: SINE,
  triangle: TABLE,
  Wavetable: TABLE,
  FM,
  Hypersaw: SAW
}

export function configureOscillator(p, i) {
  const sub = i > 4
  const mode = sub ? 'Virtual Analog' : p['mode' + i]
  const wave = sub ? p['subwave' + (i - 4)] : p['wave' + i]
  const hyper = mode === 'Hypersaw'
  const count = sub ? 1 : Math.max(hyper ? 3 : 1, p['unison' + i])
  const level = (sub ? p['sub' + (i - 4)] : p['level' + i]) / 100
  const semitones = sub ? p['subpitch' + (i - 4)] : p['pitch' + i] + p['fine' + i] / 100
  const lanes = []
  let energy = 0
  for (let j = 0; j < count; j++) {
    const position = count === 1 ? 0 : (2 * j) / (count - 1) - 1
    const offset = hyper ? position * (0.4 + 0.6 * position * position) : position
    const pan = sub ? 0 : (position * p['spread' + i]) / 100
    const tune = 2 ** ((semitones + (sub ? 0 : (offset * p['detune' + i]) / 100)) / 12)
    const center = Math.abs(2 * j - (count - 1)) <= 1
    const gain = hyper && !center ? p['blend' + i] / 100 : 1
    energy += gain * gain
    lanes.push({
      tune,
      drift: hyper ? 0.00085 * Math.abs(position) : 0,
      left: gain * Math.sqrt(1 - pan),
      right: gain * Math.sqrt(1 + pan)
    })
  }
  return {
    type: types[mode === 'Virtual Analog' ? wave : mode],
    morph: mode === 'Wavetable',
    position: sub ? 0 : p['table' + i] / 100,
    lanes,
    norm: 1 / Math.sqrt(energy),
    level,
    width: sub ? 0.5 : p['shape' + i] / 100,
    ratio: sub ? 1 : p['ratio' + i],
    index: sub ? 0 : p['fm' + i] / 100
  }
}

// The same band-limited frames drive both the display and the audio path.
export function preview(osc, phase) {
  if (osc.type === SAW) return saw(phase, 0.002)
  if (osc.type === PULSE) return pulse(phase, 0.002, osc.width)
  if (osc.type === SINE) return lookup(sine, phase)
  if (osc.type === FM)
    return Math.sin(2 * Math.PI * phase + osc.index * 8 * Math.sin(2 * Math.PI * phase * osc.ratio))
  const f = osc.morph ? osc.position * 3 : 1
  const a = Math.min(2, Math.floor(f))
  return lookup(tables[a][6], phase) * (1 - f + a) + lookup(tables[a + 1][6], phase) * (f - a)
}

export class Oscillator {
  phase = new Float64Array(32)
  mod = new Float64Array(32)
  reset(seed) {
    this.age = seed * 10
    for (let j = 0; j < 32; j++) {
      this.phase[j] = j ? (seed + j * 0.61803398875) % 1 : 0
      this.mod[j] = 0
    }
  }
  add(osc, base, level, mods, left, right, n, rate) {
    this.age += n / rate
    const gain = level * osc.norm
    const width = clamp(osc.width + mods[targetIndex.width] * 0.45, 0.05, 0.95)
    const pos = osc.morph ? clamp(osc.position + mods[targetIndex.table]) * 3 : 1
    const frame = Math.min(2, Math.floor(pos))
    const mix = pos - frame
    for (let j = 0; j < osc.lanes.length; j++) {
      const lane = osc.lanes[j]
      let dt = base * lane.tune
      if (lane.drift) dt *= 1 + lane.drift * Math.sin(this.age * (1.2 + j * 0.13) + j * 3.7)
      if (dt >= 0.49) continue
      const trim = gain * clamp((0.49 - dt) * 20)
      const l = trim * lane.left,
        r = trim * lane.right
      let t = this.phase[j],
        m = this.mod[j]
      let depth = 0,
        modStep = 0,
        blend = 0,
        a,
        b,
        c,
        d
      if (osc.type === TABLE) {
        const mip = clamp(Math.log2(0.48 / dt), 0, 9)
        const high = Math.min(8, Math.floor(mip))
        const low = Math.max(0, high - 1)
        blend = mip - high
        a = tables[frame][low]
        b = tables[frame][high]
        c = tables[frame + 1][low]
        d = tables[frame + 1][high]
      } else if (osc.type === FM) {
        modStep = dt * osc.ratio
        // Sine-on-sine FM via its integrated phase. Limit the index near
        // Nyquist using the estimated occupied bandwidth (Carson's rule).
        depth =
          clamp((0.48 - dt) / modStep - 1, 0, 8 * clamp(osc.index + mods[targetIndex.fm])) / (2 * Math.PI)
        modStep %= 1
      }
      for (let k = 0; k < n; k++) {
        let y
        switch (osc.type) {
          case SAW:
            y = saw(t, dt)
            break
          case PULSE:
            y = pulse(t, dt, width)
            break
          case SINE:
            y = lookup(sine, t)
            break
          case FM: {
            const phase = t + depth * lookup(sine, m)
            y = lookup(sine, phase - Math.floor(phase))
            m += modStep
            if (m >= 1) m--
            break
          }
          case TABLE: {
            const u = lookup(a, t) * (1 - blend) + lookup(b, t) * blend
            const v = lookup(c, t) * (1 - blend) + lookup(d, t) * blend
            y = u + (v - u) * mix
          }
        }
        left[k] += y * l
        right[k] += y * r
        t += dt
        if (t >= 1) t--
      }
      this.phase[j] = t
      this.mod[j] = m
    }
  }
}
