import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Engine, LANES, VOICES } from '../src/dsp/engine.js'
import { saw, pulse } from '../src/dsp/oscillator.js'
import { Effects } from '../src/dsp/effects.js'
import { compile } from '../src/dsp/modulation.js'
import { part, session, factory, serialize, deserialize } from '../src/presets.js'
import { normalize, schema, sources, targets, VERSION } from '../src/parameters.js'
import { routeMidi } from '../src/midi.js'

const rate = 48000
function render(engine, frames = 4800) {
  const l = new Float32Array(frames),
    r = l.slice()
  engine.render(l, r)
  for (const channel of [l, r])
    assert.ok(
      channel.every((x) => Math.abs(x) <= 1),
      'finite, bounded audio'
    )
  return l
}
const rms = (samples) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
function instrument(params = {}, sampleRate = rate) {
  const state = part(0, 4)
  Object.assign(
    state.params,
    { ftype1: 'Bypass', wave1: 'sine', attack1: 0.005, sustain1: 1, release1: 0.05 },
    params
  )
  return new Engine(sampleRate, [state])
}
function tone(params) {
  const engine = instrument(params)
  engine.note(0, 69, 1)
  return render(engine)
}
function magnitude(buffer, hz) {
  let x = 0,
    y = 0
  for (let i = 0; i < buffer.length; i++) {
    const phase = (2 * Math.PI * i * hz) / rate
    x += buffer[i] * Math.cos(phase)
    y += buffer[i] * Math.sin(phase)
  }
  return (Math.hypot(x, y) * 2) / buffer.length
}

test('factory banks are fully specified, bounded and audible at different sample rates', () => {
  for (const [i, { params }] of factory.entries()) {
    assert.deepEqual(Object.keys(params), Object.keys(schema))
    for (const id in params) assert.equal(normalize(schema[id], params[id]), params[id], id)
    const engine = new Engine([44100, 48000, 96000][i % 3], [part(0, i)])
    engine.note(0, 60, 0.85)
    assert.ok(rms(render(engine, 24000)) > 0.0001, factory[i].name)
  }
})

test('each primary and sub oscillator tunes independently', () => {
  for (let i = 1; i <= 6; i++) {
    const options =
      i <= 4 ? { ['level' + i]: 70, ['pitch' + i]: 12, ['wave' + i]: 'sine' } : { ['sub' + (i - 4)]: 70 }
    const output = tone({ level1: 0, ...options }).slice(2400)
    const peak = i <= 4 ? 880 : i === 5 ? 220 : 110
    assert.ok(magnitude(output, peak) > 0.035)
    assert.ok(magnitude(output, 440) < 0.004)
  }
})

test('discontinuity correction attenuates folded harmonics', () => {
  for (const wave of [saw, pulse]) {
    const sound = Float32Array.from({ length: 4800 }, (_, i) => wave(((i * 7) % 48) / 48, 7 / 48, 0.5))
    assert.ok(magnitude(sound, 7000) > 0.5)
    assert.ok(magnitude(sound, 13000) < 0.03)
  }
})

test('FM produces sidebands, tables morph, and hypersaw decorrelates stereo', () => {
  assert.ok(magnitude(tone({ mode1: 'FM', fm1: 24, ratio1: 3 }).slice(2400), 880) > 0.015)
  assert.ok(magnitude(tone({ mode1: 'Wavetable', table1: 100 }).slice(2400), 2640) > 0.008)
  assert.ok(magnitude(tone({ mode1: 'Wavetable', table1: 0 }).slice(2400), 2640) < 0.001)
  const engine = instrument({ mode1: 'Hypersaw', unison1: 11 })
  engine.note(0, 60, 1)
  const l = new Float32Array(4096),
    r = l.slice()
  engine.render(l, r)
  assert.ok(rms(l.map((x, i) => x - r[i])) > 0.01)
})

test('all filter stages and modes change the signal, including at high resonance', () => {
  for (let i = 1; i <= 4; i++)
    for (const mode of ['lowpass', 'highpass', 'bandpass', 'notch']) {
      const out = tone({ ['ftype' + i]: mode, ['cutoff' + i]: 42, ['res' + i]: 100, ['drive' + i]: 50 })
      assert.notDeepEqual(out, tone({}))
    }
  assert.ok(rms(tone({ ftype1: 'lowpass', cutoff1: 5 })) < 0.005)
})

test('all 64 slots compile and the eighth LFO, eighth envelope and last macro reach audio', () => {
  const options = { lfodepth8: 100, lfowave8: 'square', macro16: 100 }
  for (let i = 1; i <= 64; i++)
    Object.assign(options, {
      ['source' + i]: sources[(i % (sources.length - 1)) + 1],
      ['dest' + i]: targets[(i % (targets.length - 1)) + 1],
      ['amount' + i]: 15
    })
  assert.equal(compile({ ...part(0).params, ...options }).routes.length, 64)
  tone(options)
  for (const source64 of ['LFO 8', 'Envelope 8', 'Macro 16']) {
    const out = tone({
      lfodepth8: 100,
      lfowave8: 'square',
      macro16: 100,
      sustain8: 1,
      source64,
      dest64: 'Pitch',
      amount64: 100
    })
    assert.ok(magnitude(out.slice(2400), 880) > 0.035, source64)
  }
})

test('voice release, sustain, local overlap, all notes off and panic', () => {
  const engine = instrument({ delaymix: 100, reverbmix: 50 })
  const midi = (...data) => routeMidi(engine.parts, data, (event) => engine.dispatch(event))
  midi(144, 69, 100)
  render(engine)
  midi(176, 64, 127)
  midi(144, 69, 0)
  assert.ok(rms(render(engine)) > 0.01)
  engine.note(0, 69, 1)
  midi(176, 64, 0)
  assert.ok(engine.parts[0].held.has(69))
  engine.note(0, 69, 0)
  render(engine)
  assert.ok(!engine.voices.some((v) => v.active))
  midi(144, 60, 88)
  midi(176, 123, 0)
  assert.equal(rms(render(engine)), 0)
  engine.panic()
  assert.equal(rms(render(engine, rate)), 0)
})

test('MIDI fans out across channel layers and isolates other parts', () => {
  const states = session()
  states[15].channel = 1
  const engine = new Engine(rate, states)
  for (const data of [
    [144, 60, 96],
    [224, 127, 127],
    [176, 1, 127],
    [208, 127]
  ]) {
    routeMidi(states, data, (e) => engine.dispatch(e))
  }
  for (const i of [0, 15]) {
    assert.equal(engine.parts[i].held.get(60), 96 / 127)
    for (const key of ['bend', 'mod', 'pressure']) assert.equal(engine.parts[i].controls[key], 1)
  }
  assert.equal(engine.parts[1].held.size, 0)
  assert.equal(engine.parts[1].controls.mod, 0)
  assert.ok(rms(render(engine)) > 0.01)
})

test('16 parts play together and stealing enforces both budgets', () => {
  const engine = new Engine(rate)
  for (let i = 0; i < 16; i++) engine.note(i, 48 + i, 0.9)
  render(engine)
  assert.equal(new Set(engine.voices.filter((v) => v.active).map((v) => v.part)).size, 16)
  for (let i = 0; i < 60; i++) engine.note(1, i, 0.8)
  assert.equal(engine.voices.filter((v) => v.active).length, VOICES)
  const patch = part(1)
  patch.params.unison1 = 32
  engine.update(1, patch)
  assert.ok(engine.voices.reduce((sum, v) => sum + (v.active ? v.part.patch.lanes : 0), 0) <= LANES)
  render(engine)
})

test('arp timing is independent of render blocks, including swing, gate, and octave wraps', () => {
  const engine = instrument({ arpmode: 'Up Down', arpoct: 2, bpm: 120, swing: 50, gate: 50 })
  engine.note(0, 64, 1)
  engine.note(0, 60, 1)
  const events = []
  for (const period of [7500, 4500, 7500, 4500, 7500, 4500]) {
    render(engine, 127)
    events.push(engine.voices.find((v) => v.active && v.mod.released < 0).note)
    render(engine, period - 127)
    assert.ok(!engine.voices.some((v) => v.active && v.mod.released < 0))
  }
  assert.deepEqual(events, [60, 64, 72, 76, 72, 64])
  engine.note(0, 64, 0)
  engine.note(0, 60, 0)
  assert.equal(rms(render(engine).slice(-1000)), 0)
})

test('effects return delayed energy, remain stable and clear on reset', () => {
  for (const mix of ['delaymix', 'reverbmix', 'chorusmix']) {
    const fx = new Effects(rate),
      l = new Float32Array(rate),
      r = l.slice()
    const p = { ...part(0, 4).params, [mix]: 100, feedback: 85, size: 100 }
    l[0] = 1
    fx.process(l, r, rate, p)
    assert.ok(rms(l.slice(200)) > 0.00001, mix)
    assert.ok(l.every((x) => Number.isFinite(x)))
    fx.reset()
    l.fill(0)
    r.fill(0)
    fx.process(l, r, rate, p)
    assert.equal(rms(l) + rms(r), 0)
  }
})

test('legacy patch migration, round trips, and malformed data isolation', () => {
  const states = session()
  states[1].params.unison1 = 9
  const migrated = deserialize(
    JSON.stringify({ version: '0.3', params: { unison1: 999, wave1: 'invalid', grain1: 1 } }),
    states,
    1
  )
  assert.equal(migrated[1].params.unison1, 32)
  assert.equal(migrated[1].params.wave1, 'sawtooth')
  assert.equal(states[1].params.unison1, 9)
  assert.deepEqual(deserialize(serialize(states, 1, true), session(), 0), states)
  assert.deepEqual(deserialize(serialize(states, 1, false), session(), 1), states)
  for (const invalid of ['{}', 'null', '{"parts":[]}', '{"params":{"unknown":1}}'])
    assert.throws(() => deserialize(invalid, states, 0))
})

test('patch credits survive both file formats and clear on uncredited imports', () => {
  const initial = session()
  initial[2].pan = 36
  const patch = { ...factory[0], author: '  İlkay  ', bank: 'North', category: 'Pluck' }
  const states = deserialize(JSON.stringify(patch), initial, 2)
  const json = serialize(states, 2, false)
  assert.deepEqual(JSON.parse(json), { version: VERSION, ...patch, author: 'İlkay' })
  assert.equal(states[2].pan, 36)
  assert.deepEqual(deserialize(serialize(states, 2, true), session(), 0), states)
  assert.deepEqual(deserialize(json, initial, 2), states)
  const [, , next] = deserialize(
    JSON.stringify({ ...factory[1], author: 1, category: ' ', bank: 'x'.repeat(100) }),
    states,
    2
  )
  assert.equal(next.author, undefined)
  assert.equal(next.category, undefined)
  assert.equal(next.bank.length, 64)
  assert.equal(states[2].author, 'İlkay')
})

test('a held silent part wakes on a live edit after the effect tail timeout', () => {
  const engine = instrument({ level1: 0 })
  engine.note(0, 60, 1)
  assert.equal(rms(render(engine, rate)), 0)
  engine.update(0, part(0, 4))
  assert.ok(rms(render(engine)) > 0.01)
})

test('fast filter modulation and nonlinear processing remain bounded under load', () => {
  const params = {
    drive: 100,
    bass: 12,
    treble: 12,
    noise: 80,
    makeup: 12,
    ring: 75,
    level2: 100,
    level3: 100,
    level4: 100,
    sub1: 100,
    sub2: 100,
    unison1: 32,
    lfodepth8: 100,
    lforate8: 30,
    lfowave8: 'square',
    source64: 'LFO 8',
    dest64: 'Cutoff',
    amount64: 100,
    delaymix: 100,
    feedback: 85,
    delaytime: 0.01,
    delaymod: 100,
    chorusmix: 100,
    reverbmix: 100,
    size: 100
  }
  for (let i = 1; i <= 4; i++)
    Object.assign(params, { ['ftype' + i]: 'lowpass', ['res' + i]: 100, ['drive' + i]: 25 })
  const engine = instrument(params)
  for (const key of [0, 30, 55, 100, 127]) engine.note(0, key, 1)
  const l = render(engine, rate)
  assert.ok(rms(l) > 0.0001)
  for (const v of engine.voices.filter((v) => v.active))
    for (const filter of v.filters) assert.ok(Number.isFinite(filter.l2) && Math.abs(filter.l2) < 1e4)
})

test('arp handles every pattern and cancels queued steps after panic', () => {
  for (const [arpmode, first] of [
    ['Up', 60],
    ['Down', 67],
    ['As Played', 64],
    ['Random', 60]
  ]) {
    const engine = instrument({ arpmode, arpoct: 1 })
    for (const note of [64, 67, 60]) engine.note(0, note, 1)
    render(engine, 1)
    assert.equal(engine.voices.find((v) => v.active).note, first)
    engine.panic()
    assert.equal(rms(render(engine, rate)), 0)
  }
})

test('delay timing and stereo cross-feedback match the selected period', () => {
  const fx = new Effects(rate)
  const l = new Float32Array(1200),
    r = l.slice()
  l[0] = 0.2
  fx.process(l, r, l.length, {
    ...part(0, 4).params,
    delaymix: 100,
    feedback: 50,
    delaytime: 0.01,
    delaywidth: 100
  })
  assert.equal(l[479], 0)
  assert.ok(l[480] > 0.05)
  assert.equal(r[959], 0)
  assert.ok(r[960] > 0.015)
})

test('saturation, EQ and compression each process the input', () => {
  const dry = tone({})
  for (const params of [{ drive: 50 }, { bass: 6 }, { treble: -9 }, { threshold: -38, compression: 6 }]) {
    const output = tone(params)
    assert.ok(rms(dry.map((x, i) => x - output[i])) > 0.001)
  }
})

test('legacy inactive filters are bypassed on import', () => {
  const original = {
    version: '0.3',
    params: { ftype1: 'highpass', ftype2: 'lowpass', ftype3: 'lowpass', ftype4: 'lowpass' }
  }
  const [patch] = deserialize(JSON.stringify(original), session(), 0)
  assert.equal(patch.params.ftype1, 'highpass')
  for (let i = 2; i <= 4; i++) assert.equal(patch.params['ftype' + i], 'Bypass')
})

test('fractional delay stays finite when the read cursor rounds to the end of the ring', () => {
  const fx = new Effects(rate)
  const p = { ...part(0, 4).params, delaymix: 100, delaytime: 0.335, feedback: 50 }
  // 0.335 × 48000 is just over 16080. The first read after wrapping
  // with a cursor at 16080 must return the sample at the start of the ring.
  const wrap = Math.ceil(rate * 1.52) + 2
  const l = new Float32Array(wrap + 16080 + 128)
  const r = l.slice()
  l[wrap] = 0.25
  fx.process(l, r, l.length, p)
  assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite))
  assert.ok(l[wrap + 16080] > 0.05)
})
