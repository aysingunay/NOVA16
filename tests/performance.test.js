import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine, LANES } from '../src/dsp/engine.js'
import { part, session, deserialize, serialize } from '../src/presets.js'
import { sourceIndex } from '../src/parameters.js'
import { routeMidi } from '../src/midi.js'

function sound(engine, frames) {
  const left = new Float32Array(frames),
    right = left.slice()
  engine.render(left, right)
  for (const ch of [left, right]) assert.ok(ch.every((x) => Number.isFinite(x) && Math.abs(x) <= 1))
  return left
}
function magnitude(samples, hz, sr = 48000) {
  let x = 0,
    y = 0
  for (let j = 0; j < samples.length; j++) {
    const t = j * 2 * Math.PI
    const z = samples[j] * (1 - Math.cos(t / samples.length))
    x += z * Math.cos((t * hz) / sr)
    y += z * Math.sin((t * hz) / sr)
  }
  return Math.hypot(x, y) / samples.length
}
function isolated(params = {}, velocity = 1, sr = 48000) {
  const p = part(0, 4)
  Object.assign(
    p.params,
    {
      level1: 0,
      level2: 0,
      body: 75,
      ftype1: 'Bypass',
      strike: 16,
      stiffness: 0,
      loss: 0,
      attack1: 0.005,
      sustain1: 1,
      velocity1: 0,
      hardness: 97,
      ringtime: 5,
      touch: 100
    },
    params
  )
  const e = new Engine(sr, [p])
  e.note(0, 69, velocity)
  return e
}
test('String resonance tracks A4, including bends, without transposing the fundamental with stiffness', () => {
  for (const sr of [44100, 48000, 96000]) {
    const e = isolated({ stiffness: 100 }, 1, sr)
    const l = sound(e, sr / 4)
    assert.ok(magnitude(l, 440, sr) > 0.01)
    assert.ok(magnitude(l, 440, sr) > 100 * magnitude(l, 460, sr))
    const h = 7,
      stretched = 440 * h * Math.sqrt((1 + 0.0012 * h * h) / 1.0012)
    assert.ok(magnitude(l, stretched, sr) > 15 * magnitude(l, 440 * h, sr))
    e.control(0, 'bend', 1)
    sound(e, 0.1 * sr)
    const bent = sound(e, sr / 5)
    assert.ok(magnitude(bent, 440 * 2 ** (2 / 12), sr) > 50 * magnitude(bent, 440, sr))
  }
})
test('Velocity changes harmonic balance, independently of level, with controllable sensitivity', () => {
  const ratio = (velocity, touch) => {
    const l = sound(isolated({ touch }, velocity), 7200)
    return magnitude(l, 1760) / magnitude(l, 440)
  }
  assert.ok(ratio(1, 100) > 4 * ratio(0.2, 100))
  assert.equal(ratio(1, 0), ratio(0.2, 0))
})
test('Strike position creates nodes and damping shortens higher modes first', () => {
  const l = sound(isolated({ strike: 50 }), 9600)
  assert.ok(magnitude(l, 1320) > 100 * magnitude(l, 880))
  const e = isolated({ loss: 100 })
  const early = sound(e, 4800)
  sound(e, 19200)
  const late = sound(e, 4800)
  assert.ok(
    magnitude(late, 1760) / magnitude(late, 440) < (0.2 * magnitude(early, 1760)) / magnitude(early, 440)
  )
})
test('High modes stay below Nyquist and decay while out of band', () => {
  const e = isolated({ ringtime: 1 })
  e.parts[0].shift = 36
  const l = sound(e, 4800)
  assert.equal(e.voices.find((v) => v.active).body.count, 6)
  assert.ok(magnitude(l, 3520) > 200 * magnitude(l, 48000 - 3520 * 7))
  sound(e, 43200)
  e.parts[0].shift = 0
  const tail = sound(e, 4096)
  assert.equal(e.voices.find((v) => v.active).body.count, 16)
  assert.ok(tail.every((x) => Math.abs(x) < 0.001))
})
test('Poly pressure follows its source key across channel layers and arp octaves', () => {
  const states = [part(0, 24), part(1, 24), part(2, 24)]
  states[1].channel = 1
  Object.assign(states[1].params, { bpm: 120, arpmode: 'Up' })
  const e = new Engine(48000, states)
  const midi = (...data) => routeMidi(states, data, (m) => e.dispatch(m))
  midi(0x90, 60, 110)
  midi(0x90, 64, 91)
  midi(0xa0, 60, 127)
  sound(e, 3100)
  for (let i = 0; i < 3; i++) assert.equal(e.parts[i].pressure[60], i === 2 ? 0 : 1)
  const values = (key) => e.voices.find((v) => v.active && v.note === key && !v.arp).mod.values
  assert.ok(values(60)[sourceIndex.keyPressure] > 0.99)
  assert.equal(values(64)[sourceIndex.keyPressure], 0)
  assert.equal(values(60)[sourceIndex.pressure], 0)
  sound(e, 11000)
  const upper = e.voices.find((v) => v.active && v.note === 72 && v.arp)
  assert.ok(upper.mod.values[sourceIndex.keyPressure] > 0.97)
  midi(0x80, 60, 0)
  midi(0xa0, 60, 100)
  assert.equal(e.parts[0].pressure[60], 0)
  midi(0x90, 60, 90)
  assert.equal(e.parts[0].pressure[60], 0)
  midi(0xa0, 60, 99)
  e.panic()
  assert.ok(e.parts.every((p) => p.pressure.every((v) => v === 0)))
  assert.ok(sound(e, 1024).every((x) => x === 0))
})
test('Signature bank survives round trips and live voice budgeting', () => {
  const parts = session()
  for (let i = 0; i < 8; i++) parts[i] = part(i, 24 + i)
  const restored = deserialize(serialize(parts, 0, true), session(), 0)
  assert.deepEqual(restored, parts)
  const e = new Engine(48000, restored)
  for (let i = 0; i < 32; i++) e.note(i % 8, 45 + i, 0.75)
  const cost = () => e.voices.reduce((sum, v) => sum + (v.active ? v.part.patch.lanes : 0), 0)
  assert.ok(cost() <= LANES)
  sound(e, 4096)
  for (let i = 0; i < 8; i++) {
    restored[i].params.unison1 = 32
    restored[i].params.body = 100
    e.update(i, restored[i])
  }
  assert.ok(cost() <= LANES)
  sound(e, 8192)
})
test('Macro values survive voice reuse and removing a route clears its destination', () => {
  const p = part(0, 4)
  Object.assign(p.params, {
    macro16: 100,
    source64: 'Macro 16',
    dest64: 'Pitch',
    amount64: 100,
    wave1: 'sine'
  })
  const e = new Engine(48000, [p])
  for (let i = 0; i < 2; i++) {
    e.note(0, 69, 1)
    assert.ok(magnitude(sound(e, 4800), 880) > 0.02)
    if (!i) e.panic()
  }
  p.params.amount64 = 0
  e.update(0, p)
  assert.ok(magnitude(sound(e, 4800), 440) > 0.02)
})
