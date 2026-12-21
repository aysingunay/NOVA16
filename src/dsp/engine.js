import { Voice, QUANTUM, buffer } from './voice.js'
import { compile } from './modulation.js'
import { Effects } from './effects.js'
import { Arpeggiator } from './arp.js'
import { session } from '../presets.js'
import { clamp } from './oscillator.js'

export const VOICES = 32
export const LANES = 256
const neutral = () => ({ bend: 0, mod: 0, pressure: 0, sustain: false, volume: 1, pan: 0 })

class Part {
  left = buffer()
  right = buffer()
  arp = new Arpeggiator()
  held = new Map()
  local = new Map()
  midi = new Map()
  sustained = new Set()
  pressure = new Float32Array(128)
  controls = neutral()
  running = false
  tailL = 0
  tailR = 0
  sounding = false
  gainL = 0
  gainR = 0

  constructor(state, rate) {
    this.fx = new Effects(rate)
    this.patch = state.patch ?? compile(state.params)
    this.mix(state)
  }
  mix(state) {
    this.gain = state.gain
    this.pan = state.pan
    this.shift = state.shift
    this.channel = state.channel
    this.mute = state.mute
  }
  clear() {
    this.held.clear()
    this.local.clear()
    this.midi.clear()
    this.sustained.clear()
    this.pressure.fill(0)
    this.controls = neutral()
    this.arp.reset()
    this.lastNote = null
    this.tailL = this.tailR = 0
    this.running = false
    this.fx.reset()
  }
  sum(l, r, offset, n, rate) {
    const p = this.patch.p
    // Smooth the last pre-effects sample from a stolen voice into silence.
    if (this.tailL || this.tailR) {
      const decay = Math.exp(-1 / (rate * 0.0006))
      for (let i = 0; i < n; i++) {
        this.left[i] += this.tailL
        this.right[i] += this.tailR
        this.tailL *= decay
        this.tailR *= decay
      }
      if (Math.abs(this.tailL) + Math.abs(this.tailR) < 1e-7) this.tailL = this.tailR = 0
    }
    this.running = this.fx.process(this.left, this.right, n, p) || this.sounding
    if (!this.running) this.fx.reset()
    const pan = clamp(this.pan * 0.01 + this.controls.pan, -1, 1)
    const level = p.volume * this.gain * 0.0001 * this.controls.volume
    const left = level * Math.sqrt(1 - pan),
      right = level * Math.sqrt(1 + pan)
    for (let i = 0; i < n; i++) {
      this.gainL += (left - this.gainL) * Math.min(1, 500 / rate)
      this.gainR += (right - this.gainR) * Math.min(1, 500 / rate)
      l[offset + i] += this.left[i] * this.gainL
      r[offset + i] += this.right[i] * this.gainR
    }
  }
}

// Transparent below the knee, bounded for large layered chords.
function limit(x) {
  const a = Math.abs(x)
  return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19))
}

export class Engine {
  voices = Array.from({ length: VOICES }, () => new Voice())
  serial = 0
  master = 0.8
  gain = 0.8
  constructor(rate, states = session()) {
    this.rate = rate
    this.parts = states.map((state) => new Part(state, rate))
  }

  silence(part) {
    for (const v of this.voices) if (v.part === part) v.active = false
    part.clear()
  }
  panic() {
    for (const part of this.parts) this.silence(part)
  }
  update(index, state, replace = false) {
    const part = this.parts[index]
    if (replace || part.channel !== state.channel || part.mute !== state.mute) this.silence(part)
    part.mix(state)
    const old = part.patch.p
    part.patch = state.patch ?? compile(state.params)
    const p = part.patch.p
    if (old.arpmode !== p.arpmode) {
      for (const v of this.voices) if (v.active && v.part === part) v.mod.release()
      part.arp.reset()
      if (p.arpmode === 'Off')
        for (const [key, velocity] of part.held) this.trigger(part, key, velocity, false)
    }
    if (old.arpoct !== p.arpoct || old.arpmode !== p.arpmode) part.arp.rebuild(part.held, p)
    if (!p.delaymix && old.delaymix) {
      part.fx.delayL.reset()
      part.fx.delayR.reset()
      part.fx.echoL = part.fx.echoR = 0
    }
    if (!p.reverbmix && old.reverbmix) part.fx.reverb.reset()
    if (!p.chorusmix && old.chorusmix) {
      part.fx.chorusL.reset()
      part.fx.chorusR.reset()
    }
    this.reserve(0)
  }

  // Reuse released voices first, then steal oldest. Bound work even when a
  // held patch changes from one oscillator to four 32-way unison stacks.
  reserve(extra) {
    let free
    while (true) {
      let victim,
        used = 0
      for (let i = 0; i < VOICES; i++) {
        const v = this.voices[i]
        if (!v.active) {
          free = v
          continue
        }
        used += v.part.patch.lanes
        if (
          !victim ||
          (v.mod.released >= 0 && victim.mod.released < 0) ||
          (v.mod.released >= 0 === victim.mod.released >= 0 && v.serial < victim.serial)
        )
          victim = v
      }
      if (used + extra <= LANES && (free || !extra)) return free
      victim.part.tailL += victim.lastL
      victim.part.tailR += victim.lastR
      victim.active = false
      free = victim
    }
  }
  trigger(part, note, velocity, arp, sourceKey = note) {
    const voice = this.reserve(Math.max(1, part.patch.lanes))
    voice.start(part, note, velocity, ++this.serial, arp, sourceKey)
    part.running = true
  }
  stopArp(part) {
    for (let i = 0; i < VOICES; i++) {
      const v = this.voices[i]
      if (v.active && v.part === part && v.arp) v.mod.release()
    }
  }
  note(index, key, velocity, midi = false) {
    const part = this.parts[index]
    if (part.mute || key < 0 || key > 127) return
    const keys = midi ? part.midi : part.local
    const p = part.patch.p
    if (velocity > 0) {
      part.pressure[key] = 0
      keys.set(key, velocity)
      if (midi) part.sustained.delete(key)
      part.held.set(key, velocity)
      if (p.arpmode === 'Off') {
        this.releaseKey(part, key)
        this.trigger(part, key, velocity, false)
      } else part.arp.rebuild(part.held, p)
    } else {
      if (!keys.delete(key)) return
      if (midi && part.controls.sustain) part.sustained.add(key)
      this.unhold(part, key)
    }
  }
  unhold(part, key) {
    if (part.local.has(key) || part.midi.has(key) || part.sustained.has(key)) return
    part.held.delete(key)
    part.pressure[key] = 0
    if (part.patch.p.arpmode === 'Off') this.releaseKey(part, key)
    else {
      part.arp.rebuild(part.held, part.patch.p)
      if (!part.arp.length) this.stopArp(part)
    }
  }
  releaseKey(part, key) {
    for (const v of this.voices) if (v.active && v.part === part && !v.arp && v.note === key) v.mod.release()
  }
  control(index, key, value) {
    const part = this.parts[index]
    if (key === 'sustain' && !value) {
      for (const note of part.sustained) {
        part.sustained.delete(note)
        this.unhold(part, note)
      }
    }
    part.controls[key] = value
  }

  dispatch(event) {
    const { type, index, key, value } = event
    switch (type) {
      case 'note':
        this.note(index, key, value, event.midi)
        break
      case 'keyPressure': {
        const part = this.parts[index]
        if (part.held.has(key)) part.pressure[key] = clamp(value)
        break
      }
      case 'control':
        this.control(index, key, value)
        break
      case 'update':
        this.update(index, event.state, event.replace)
        break
      case 'master':
        this.master = value
        break
      case 'silence':
        this.silence(this.parts[index])
        break
      case 'panic':
        this.panic()
        break
    }
  }

  render(l, r) {
    l.fill(0)
    r.fill(0)
    let offset = 0
    while (offset < l.length) {
      let n = Math.min(QUANTUM, l.length - offset)
      for (let i = 0; i < this.parts.length; i++) {
        const part = this.parts[i]
        if (part.arp.length) n = Math.min(n, part.arp.tick(this, part))
        if (!part.running) continue
        part.sounding = false
        part.left.fill(0)
        part.right.fill(0)
      }
      for (let i = 0; i < VOICES; i++) {
        const voice = this.voices[i]
        if (voice.active) {
          voice.render(n, this.rate)
          voice.part.sounding = true
        }
      }
      for (let i = 0; i < this.parts.length; i++) {
        const part = this.parts[i]
        part.arp.advance(n)
        if (part.running) part.sum(l, r, offset, n, this.rate)
      }
      for (let i = offset; i < offset + n; i++) {
        this.gain += ((this.master - this.gain) * 300) / this.rate
        l[i] = limit(l[i] * this.gain)
        r[i] = limit(r[i] * this.gain)
      }
      offset += n
    }
  }
}
