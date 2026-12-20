import { clamp } from './oscillator.js'

class DelayLine {
  constructor(length) {
    this.data = new Float32Array(Math.ceil(length) + 2)
    this.reset()
  }
  reset() {
    // Mark old samples unreadable without clearing seconds of audio on panic.
    this.cursor = 0
    this.valid = 0
  }
  write(x) {
    this.data[this.cursor++] = x
    if (this.cursor === this.data.length) this.cursor = 0
    if (this.valid < this.data.length) this.valid++
  }
  read(samples) {
    if (samples > this.valid) return 0
    let index = this.cursor - samples
    if (index < 0) index += this.data.length
    // Tiny negative offsets can round up to exactly the ring length.
    if (index === this.data.length) index = 0
    const i = Math.floor(index)
    const next = i + 1 === this.data.length ? 0 : i + 1
    return this.data[i] + (this.data[next] - this.data[i]) * (index - i)
  }
}

// Four decorrelated delays with orthogonal feedback. Two rotation stages
// control diffusion independently of decay and high-frequency absorption.
class Reverb {
  constructor(rate) {
    this.lines = [0.0297, 0.0371, 0.0411, 0.0437].map((t) => new DelayLine(t * rate))
    this.lengths = this.lines.map((line) => line.data.length - 2)
    this.pre = new DelayLine(0.2 * rate)
    this.reset()
  }
  reset() {
    this.pre.reset()
    for (let i = 0; i < 4; i++) this.lines[i].reset()
    this.a = this.b = this.c = this.d = 0
  }
  process(l, r, n, p, rate) {
    const gain = 0.52 + 0.0045 * p.size
    const tone = 1 - p.damping * 0.0095
    const sin = Math.sin((Math.PI * p.diffusion) / 400)
    const cos = Math.cos((Math.PI * p.diffusion) / 400)
    const delay = p.predelay * 0.001 * rate
    const width = p.revwidth * 0.01
    const mix = p.reverbmix * 0.005
    const lines = this.lines,
      len = this.lengths
    for (let i = 0; i < n; i++) {
      const input = (l[i] + r[i]) * 0.5
      const x = delay ? this.pre.read(delay) : input
      this.pre.write(input)
      const a = (this.a += tone * (lines[0].read(len[0]) - this.a))
      const b = (this.b += tone * (lines[1].read(len[1]) - this.b))
      const c = (this.c += tone * (lines[2].read(len[2]) - this.c))
      const d = (this.d += tone * (lines[3].read(len[3]) - this.d))
      const u = a * cos - b * sin,
        v = a * sin + b * cos
      const w = c * cos - d * sin,
        z = c * sin + d * cos
      lines[0].write(x + gain * (u * cos - w * sin))
      lines[1].write(x + gain * (v * cos - z * sin))
      lines[2].write(-x + gain * (u * sin + w * cos))
      lines[3].write(x + gain * (v * sin + z * cos))
      const mid = (a + b - c + d) * 0.5
      const side = (a - b + c + d) * width * 0.5
      l[i] += mix * (mid + side)
      r[i] += mix * (mid - side)
    }
  }
}

export class Effects {
  constructor(rate) {
    this.rate = rate
    this.chorusL = new DelayLine(rate * 0.04)
    this.chorusR = new DelayLine(rate * 0.04)
    this.delayL = new DelayLine(rate * 1.52)
    this.delayR = new DelayLine(rate * 1.52)
    this.reverb = new Reverb(rate)
    this.low = 1 - Math.exp((-2 * Math.PI * 220) / rate)
    this.high = 1 - Math.exp((-2 * Math.PI * 4200) / rate)
    this.attack = 1 - Math.exp(-1 / (rate * 0.003))
    this.release = 1 - Math.exp(-1 / (rate * 0.15))
    this.reset()
  }
  reset() {
    this.chorusL.reset()
    this.chorusR.reset()
    this.delayL.reset()
    this.delayR.reset()
    this.reverb.reset()
    this.phase = this.wow = this.envelope = this.time = 0
    this.bassL = this.bassR = this.highL = this.highR = this.echoL = this.echoR = 0
    this.quiet = 0
  }
  process(l, r, n, p) {
    const rate = this.rate
    if (p.drive || p.bass || p.treble) {
      const low = 10 ** (p.bass / 20) - 1,
        high = 10 ** (p.treble / 20) - 1
      const drive = 1 + p.drive * 0.09
      for (let i = 0; i < n; i++) {
        const x = p.drive ? Math.tanh(l[i] * drive) / Math.sqrt(drive) : l[i]
        const y = p.drive ? Math.tanh(r[i] * drive) / Math.sqrt(drive) : r[i]
        this.bassL += this.low * (x - this.bassL)
        this.bassR += this.low * (y - this.bassR)
        this.highL += this.high * (x - this.highL)
        this.highR += this.high * (y - this.highR)
        l[i] = x + low * this.bassL + high * (x - this.highL)
        r[i] = y + low * this.bassR + high * (y - this.highR)
      }
    }
    if (p.chorusmix) {
      const mix = p.chorusmix * 0.005
      for (let i = 0; i < n; i++) {
        const t = Math.sin(this.phase) * p.chorusdepth * 0.000075
        this.phase = (this.phase + (2 * Math.PI * p.chorusrate) / rate) % (2 * Math.PI)
        this.chorusL.write(l[i])
        this.chorusR.write(r[i])
        l[i] += mix * (this.chorusL.read((0.014 + t) * rate) - l[i])
        r[i] += mix * (this.chorusR.read((0.015 - t) * rate) - r[i])
      }
    }
    if (p.delaymix) {
      const cross = p.delaywidth * 0.01,
        mix = p.delaymix * 0.01,
        feedback = p.feedback * 0.01
      const tone = 1 - Math.exp((-2 * Math.PI * 500 * 32 ** (p.delaytone * 0.01)) / rate)
      if (!this.time) this.time = p.delaytime
      for (let i = 0; i < n; i++) {
        this.time += ((p.delaytime - this.time) * 30) / rate
        const t = Math.sin(this.wow) * p.delaymod * 0.00003
        this.wow = (this.wow + (2 * Math.PI * 0.57) / rate) % (2 * Math.PI)
        this.echoL += tone * (this.delayL.read((this.time + t) * rate) - this.echoL)
        this.echoR += tone * (this.delayR.read((this.time - t) * rate) - this.echoR)
        this.delayL.write(l[i] + feedback * (this.echoL * (1 - cross) + this.echoR * cross))
        this.delayR.write(r[i] + feedback * (this.echoR * (1 - cross) + this.echoL * cross))
        l[i] += mix * this.echoL
        r[i] += mix * this.echoR
      }
    }
    if (p.reverbmix) this.reverb.process(l, r, n, p, rate)
    const threshold = 10 ** (p.threshold / 20),
      makeup = 10 ** (p.makeup / 20)
    const exponent = 1 / p.compression - 1
    let peak = 0
    for (let i = 0; i < n; i++) {
      const detector = Math.max(Math.abs(l[i]), Math.abs(r[i]))
      this.envelope += (detector - this.envelope) * (detector > this.envelope ? this.attack : this.release)
      const gain = this.envelope > threshold ? makeup * (this.envelope / threshold) ** exponent : makeup
      l[i] *= gain
      r[i] *= gain
      peak = Math.max(peak, detector)
    }
    this.quiet = peak < 0.000005 ? this.quiet + n : 0
    return this.quiet < rate * (p.delaymix ? 1.6 : 0.32)
  }
}
