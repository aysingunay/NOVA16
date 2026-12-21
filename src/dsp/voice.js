import { cutoffHz, targetIndex, sourceIndex } from '../parameters.js'
import { Oscillator, clamp } from './oscillator.js'
import { Resonator } from './resonator.js'
import { Modulators } from './modulation.js'

export const QUANTUM = 32
export const buffer = () => new Float64Array(QUANTUM)

// Topology-preserving transform state-variable filter with two integrators
// per channel. Interpolate the warped frequency for fast sweeps.
export class Filter {
  reset() {
    this.g = -1
    this.l1 = this.r1 = this.l2 = this.r2 = 0
  }
  process(l, r, n, type, hz, res, drive, rate) {
    const target = Math.tan(Math.PI * clamp(hz / rate, 10 / rate, 0.45))
    if (this.g < 0) this.g = target
    const step = (target - this.g) / n
    const k = 2 * 0.04 ** res
    const gain = 1 + drive * 0.07
    for (let i = 0; i < n; i++) {
      const g = (this.g += step)
      const a = 1 / (1 + g * (g + k))
      const x = drive ? Math.tanh(gain * l[i]) : l[i]
      const y = drive ? Math.tanh(gain * r[i]) : r[i]
      const bpL = (this.l1 + g * (x - this.l2)) * a
      const bpR = (this.r1 + g * (y - this.r2)) * a
      const lpL = this.l2 + g * bpL
      const lpR = this.r2 + g * bpR
      this.l1 = 2 * bpL - this.l1
      this.r1 = 2 * bpR - this.r1
      this.l2 = 2 * lpL - this.l2
      this.r2 = 2 * lpR - this.r2
      switch (type) {
        case 'lowpass':
          l[i] = lpL
          r[i] = lpR
          break
        case 'highpass':
          l[i] = x - k * bpL - lpL
          r[i] = y - k * bpR - lpR
          break
        case 'bandpass':
          l[i] = bpL
          r[i] = bpR
          break
        case 'notch':
          l[i] = x - k * bpL
          r[i] = y - k * bpR
          break
      }
    }
  }
}

export class Voice {
  oscillators = Array.from({ length: 6 }, () => new Oscillator())
  filters = Array.from({ length: 4 }, () => new Filter())
  mod = new Modulators()
  body = new Resonator()
  left = buffer()
  right = buffer()
  ringL = buffer()
  ringR = buffer()
  active = false
  amp = 0

  start(part, note, velocity, serial, arp, sourceKey) {
    this.part = part
    this.note = note
    this.sourceKey = sourceKey
    this.body.reset(velocity)
    this.arp = arp
    this.serial = serial
    this.active = true
    this.mod.start(note, velocity, serial)
    this.lastL = this.lastR = 0
    this.bend = part.controls.bend
    this.amp = 0
    this.pitch = part.patch.p.glide ? (part.lastNote ?? note) : note
    part.lastNote = note
    for (let i = 0; i < 6; i++) this.oscillators[i].reset((serial * 0.713 + i * 0.354) % 1)
    for (let i = 0; i < 4; i++) this.filters[i].reset()
  }

  render(n, rate) {
    const { part, mod, left: l, right: r } = this
    const { patch, controls } = part
    const p = patch.p
    const dt = n / rate
    if (patch.keyPressure) {
      const index = sourceIndex.keyPressure
      const pressure = mod.released < 0 ? part.pressure[this.sourceKey] : 0
      mod.values[index] += (pressure - mod.values[index]) * (1 - Math.exp(-dt / 0.008))
    }
    const a = mod.advance(patch, controls, dt)
    this.pitch += (this.note - this.pitch) * (p.glide ? 1 - Math.exp(-dt / (p.glide * 0.004)) : 1)
    this.bend += (controls.bend - this.bend) * (1 - Math.exp(-dt / 0.005))
    const pitch = this.pitch + p.transpose + part.shift + this.bend * 2 + a[targetIndex.pitch] * 12
    const base = (440 / rate) * 2 ** ((pitch - 69) / 12)
    l.fill(0)
    r.fill(0)
    for (let i = 0; i < 6; i++) {
      const osc = patch.oscillators[i]
      if (!osc.active) continue
      const level = i < 4 ? clamp(osc.level + a[targetIndex.level + i]) : osc.level
      const frequency =
        i < 4 && a[targetIndex.oscillatorPitch + i] ? base * 2 ** a[targetIndex.oscillatorPitch + i] : base
      if (i === 1 && p.ring) {
        this.ringL.fill(0)
        this.ringR.fill(0)
        this.oscillators[i].add(osc, frequency, level, a, this.ringL, this.ringR, n, rate)
        for (let j = 0; j < n; j++) {
          const mix = p.ring / 100
          l[j] = (1 - mix) * (l[j] + this.ringL[j]) + mix * l[j] * this.ringL[j]
          r[j] = (1 - mix) * (r[j] + this.ringR[j]) + mix * r[j] * this.ringR[j]
        }
      } else this.oscillators[i].add(osc, frequency, level, a, l, r, n, rate)
    }
    if (p.body) this.body.add(p, base, rate, mod.age - dt, l, r, n)
    if (p.noise)
      for (let i = 0; i < n; i++) {
        const sample = mod.random() * p.noise * 0.005
        l[i] += sample
        r[i] += sample
      }
    for (let i = 0; i < 4; i++) {
      const f = patch.filters[i]
      if (f.ftype === 'Bypass') continue
      const octaves =
        (a[targetIndex.cutoff] + a[targetIndex.filterCutoff + i]) * 5 +
        mod.values[sourceIndex.envelope + 1] * f.envamt * 0.05 +
        ((pitch - 60) * f.keytrack) / 1200 +
        (i === 0 ? mod.values[sourceIndex.lfo] : 0)
      this.filters[i].process(
        l,
        r,
        n,
        f.ftype,
        cutoffHz(f.cutoff) * 2 ** octaves,
        clamp(f.res / 100 + a[targetIndex.resonance]),
        f.drive,
        rate
      )
    }
    const target = 0.19 * mod.values[sourceIndex.envelope] * (1 + a[targetIndex.volume])
    const delta = (target - this.amp) / n
    const panL = Math.sqrt(1 - a[targetIndex.pan]),
      panR = Math.sqrt(1 + a[targetIndex.pan])
    for (let i = 0; i < n; i++) {
      this.amp += delta
      const mid = (l[i] + r[i]) * 0.5
      const side = (l[i] - r[i]) * p.width * 0.005
      this.lastL = (mid + side) * this.amp * panL
      this.lastR = (mid - side) * this.amp * panR
      part.left[i] += this.lastL
      part.right[i] += this.lastR
    }
    this.amp = target
    if (mod.released >= patch.env[0].release) this.active = false
  }
}
