// A struck, dispersive string. Complex poles keep phase continuous through
// tuning changes. The excitation point selects nodes of the standing wave.
import { clamp } from './oscillator.js'

const MODES = 16
const vector = () => new Float64Array(MODES)
const LOG_FLOOR = Math.log(0.001)

export class Resonator {
  x = vector()
  y = vector()
  real = vector()
  imag = vector()
  trim = vector()
  weight = vector()
  gain = vector()
  ratios = vector()
  radii = vector()

  reset(velocity) {
    this.velocity = velocity
    this.patch = null
    this.base = -1
    this.count = 0
    this.gain.fill(0)
  }

  excite(p, rate, elapsed) {
    const b = 0.0012 * (p.stiffness / 100) ** 2
    const strike = (Math.PI * p.strike) / 100
    const touch = (p.touch / 100) * (1 - this.velocity)
    const brightness = (p.hardness / 100) * (1 - touch)
    const slope = 2.2 - 1.55 * brightness
    const loss = p.loss * 0.002
    let energy = 0
    for (let i = 0; i < MODES; i++) {
      const h = i + 1
      const decay = (LOG_FLOOR * (1 + loss * (h * h - 1))) / p.ringtime
      // Reconstruct the envelope when a held note is edited. Keep its phase.
      if (!this.patch) {
        this.x[i] = 1
        this.y[i] = 0
      } else {
        const radius = Math.hypot(this.x[i], this.y[i]) || 1
        this.x[i] /= radius
        this.y[i] /= radius
      }
      const start = Math.exp(decay * elapsed)
      this.x[i] *= start
      this.y[i] *= start
      this.weight[i] = Math.sin(h * strike) / h ** slope
      energy += this.weight[i] ** 2
      this.ratios[i] = h * Math.sqrt((1 + b * h * h) / (1 + b))
      this.radii[i] = Math.exp(decay / rate)
    }
    this.scale = ((p.body / 100) * (1 - 0.45 * touch)) / Math.sqrt(energy)
    this.patch = p
    this.base = -1
  }

  tune(base, age) {
    const oldCount = this.count
    this.base = base
    this.count = 0
    for (let i = 0; i < MODES; i++) {
      const freq = base * this.ratios[i]
      this.trim[i] = clamp((0.48 - freq) / 0.06) * this.scale * this.weight[i]
      if (freq >= 0.48) break
      // Modes that were above the cutoff must still age during a long bend.
      if (i >= oldCount) {
        this.x[i] = this.radii[i] ** age
        this.y[i] = 0
        this.gain[i] = 0
      }
      const angle = 2 * Math.PI * freq
      this.real[i] = this.radii[i] * Math.cos(angle)
      this.imag[i] = this.radii[i] * Math.sin(angle)
      this.count++
    }
  }

  add(p, base, rate, elapsed, left, right, n) {
    if (this.patch !== p) this.excite(p, rate, elapsed)
    if (base !== this.base) this.tune(base, elapsed * rate)
    for (let i = 0; i < this.count; i++) {
      const a = this.real[i],
        b = this.imag[i]
      let x = this.x[i],
        y = this.y[i],
        g = this.gain[i]
      if (x * x + y * y < 1e-16) continue
      const dg = (this.trim[i] - g) / n
      for (let j = 0; j < n; j++) {
        const value = y * (g += dg)
        left[j] += value
        right[j] += value
        const t = a * x - b * y
        y = b * x + a * y
        x = t
      }
      this.x[i] = x
      this.y[i] = y
      this.gain[i] = this.trim[i]
    }
  }
}
