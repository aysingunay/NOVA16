import { numbers, sources, targets, SLOT_COUNT, sourceIndex, targetIndex } from '../parameters.js'
import { configureOscillator, clamp } from './oscillator.js'

const indexed = (p, fields, count) =>
  numbers(count).map((i) => Object.fromEntries(fields.split(' ').map((k) => [k, p[k + i]])))

// Compile names and sparse routing once per edit, outside the sample loop.
export function preparePart({ params, channel, gain, pan, shift, mute }) {
  return { patch: compile(params), channel, gain, pan, shift, mute }
}

export function compile(p) {
  const routes = []
  const enabled = new Set([sourceIndex.envelope, sourceIndex.envelope + 1, sourceIndex.lfo])
  const oscillators = numbers(6).map((i) => configureOscillator(p, i))
  let lanes = 0
  for (const i of numbers(SLOT_COUNT)) {
    const source = sources.indexOf(p['source' + i])
    const dest = targets.indexOf(p['dest' + i])
    const gain = p['amount' + i] / 100
    if (source > 0 && dest > 0 && gain) {
      routes.push({ source, dest, gain })
      enabled.add(source)
    }
  }
  for (let i = 0; i < 6; i++) {
    const osc = oscillators[i]
    osc.active = osc.level > 0 || (i < 4 && routes.some((r) => r.dest === i + targetIndex.level))
    if (osc.active) lanes += osc.lanes.length
  }
  const env = indexed(p, 'attack decay sustain release curve velocity', 8)
  const lfo = indexed(p, 'lfowave lforate lfophase lfodelay lfodepth lfosmooth', 8)
  for (let i = 0; i < 8; i++) {
    env[i].active = enabled.has(sourceIndex.envelope + i)
    env[i].exponent = 2 ** (env[i].curve / 50)
    lfo[i].active = enabled.has(sourceIndex.lfo + i)
  }
  // Only send scalar engine/FX fields alongside the compiled data. IDs
  // ending in a number are already represented by the arrays above.
  const params = {}
  for (const key in p) if (!/\d$/.test(key)) params[key] = p[key]
  return {
    p: params,
    routes,
    destinations: [...new Set(routes.map((r) => r.dest))],
    env,
    lfo,
    oscillators,
    lanes: lanes + (p.body ? 4 : 0),
    keyPressure: enabled.has(sourceIndex.keyPressure),
    filters: indexed(p, 'ftype cutoff res drive envamt keytrack', 4),
    macros: numbers(16).map((i) => p['macro' + i] / 100)
  }
}

function wave(type, t, random) {
  switch (type) {
    case 'sine':
      return Math.sin(2 * Math.PI * t)
    case 'sawtooth':
      return 2 * t - 1
    case 'triangle':
      return 1 - 4 * Math.abs(t - 0.5)
    case 'square':
      return t < 0.5 ? 1 : -1
    case 'Sample & Hold':
      return random
  }
}

export function envelope(e, t) {
  if (t < e.attack) return (t / e.attack) ** e.exponent
  return e.sustain + (1 - e.sustain) * Math.max(0, 1 - (t - e.attack) / e.decay) ** e.exponent
}

export class Modulators {
  values = new Float64Array(sources.length)
  amounts = new Float64Array(targets.length)
  releaseStart = new Float64Array(8)
  phases = new Float64Array(8)
  randomValues = new Float64Array(8)

  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 2147483648 - 1
  }
  start(note, velocity, seed) {
    this.seed = seed
    this.age = 0
    this.released = -1
    this.phases.fill(0)
    this.values.fill(0)
    this.patch = null
    for (let i = 0; i < 8; i++) this.randomValues[i] = this.random()
    this.values[sourceIndex.velocity] = velocity
    this.values[sourceIndex.keyTrack] = (note - 60) / 60
  }
  release() {
    if (this.released >= 0) return
    this.released = 0
    for (let i = 0; i < 8; i++) this.releaseStart[i] = this.values[sourceIndex.envelope + i]
  }
  advance(patch, controls, seconds) {
    this.age += seconds
    if (this.released >= 0) this.released += seconds
    const v = this.values
    for (let i = 0; i < 8; i++) {
      const e = patch.env[i]
      if (e.active) {
        v[sourceIndex.envelope + i] =
          this.released < 0
            ? envelope(e, this.age) * (1 - ((1 - v[sourceIndex.velocity]) * e.velocity) / 100)
            : this.releaseStart[i] * Math.max(0, 1 - this.released / e.release) ** e.exponent
      }
      const lfo = patch.lfo[i]
      if (!lfo.active || this.age < lfo.lfodelay) continue
      this.phases[i] += seconds * lfo.lforate
      if (this.phases[i] >= 1) {
        this.phases[i]--
        this.randomValues[i] = this.random()
      }
      const phase = (this.phases[i] + lfo.lfophase / 360) % 1
      const depth = lfo.lfodepth / 100 + (i === 0 ? controls.mod : 0)
      const target = wave(lfo.lfowave, phase, this.randomValues[i]) * depth
      const amount = lfo.lfosmooth ? 1 - Math.exp((-seconds * 500) / lfo.lfosmooth) : 1
      v[sourceIndex.lfo + i] += (target - v[sourceIndex.lfo + i]) * amount
    }
    v[sourceIndex.wheel] = controls.mod
    v[sourceIndex.pressure] = controls.pressure
    v[sourceIndex.bend] = controls.bend
    const a = this.amounts
    if (patch !== this.patch) {
      this.patch = patch
      v.set(patch.macros, sourceIndex.macro)
      a.fill(0)
    }
    if (!patch.routes.length) return a
    a.fill(0)
    for (let i = 0; i < patch.routes.length; i++) {
      const r = patch.routes[i]
      a[r.dest] += v[r.source] * r.gain
    }
    for (let i = 0; i < patch.destinations.length; i++) {
      const dest = patch.destinations[i]
      a[dest] = clamp(a[dest], -1, 1)
    }
    return a
  }
}
