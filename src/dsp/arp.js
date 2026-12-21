const beats = { '1/4': 1, '1/8': 0.5, '1/8T': 1 / 3, '1/16': 0.25, '1/16T': 1 / 6, '1/32': 0.125 }

export class Arpeggiator {
  notes = new Uint8Array(128 * 4)
  keys = new Uint8Array(128 * 4)
  velocities = new Float32Array(128 * 4)

  constructor() {
    this.reset()
  }
  reset() {
    this.length = 0
    this.index = this.untilStep = this.error = 0
    this.parity = 1
    this.untilOff = Infinity
    this.seed = 123
  }

  rebuild(held, p) {
    let n = 0
    if (p.arpmode !== 'Off') {
      const keys = Array.from(held.keys())
      if (p.arpmode !== 'As Played') keys.sort((a, b) => a - b)
      for (let o = 0; o < p.arpoct; o++)
        for (const key of keys) {
          if (key + 12 * o > 127) continue
          this.keys[n] = key
          this.notes[n] = key + 12 * o
          this.velocities[n++] = held.get(key)
        }
    }
    if (!n) this.reset()
    this.length = n
  }

  // Called on the render thread. Keep the fractional error across steps so
  // non-integral periods and swung pairs stay locked to the audio clock.
  tick(engine, part) {
    if (!this.length) return Infinity
    if (this.untilOff <= 0) {
      engine.stopArp(part)
      this.untilOff = Infinity
    }
    if (this.untilStep <= 0) {
      const p = part.patch.p,
        n = this.length
      let i = this.index % n
      switch (p.arpmode) {
        case 'Down':
          i = n - i - 1
          break
        case 'Up Down':
          if (n > 1) i = n - 1 - Math.abs((this.index % (2 * n - 2)) - (n - 1))
          break
        case 'Random':
          this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
          i = Math.floor((this.seed / 4294967296) * n)
          break
      }
      engine.trigger(part, this.notes[i], this.velocities[i], true, this.keys[i])
      const frames =
        ((engine.rate * 60) / p.bpm) * beats[p.division] * (1 + this.parity * p.swing * 0.005) + this.error
      this.untilStep = Math.round(frames)
      this.error = frames - this.untilStep
      this.untilOff = Math.round((this.untilStep * p.gate) / 100)
      this.index = (this.index + 1) % p.steps
      this.parity = this.parity === 1 ? -1 : 1
    }
    return Math.min(this.untilStep, this.untilOff)
  }
  advance(frames) {
    if (!this.length) return
    this.untilStep -= frames
    this.untilOff -= frames
  }
}
