import { signature } from './signature.js'
import { defaults, PART_COUNT, schema, normalize, mixControls, VERSION } from './parameters.js'

// Preserve the original bank and derive every program from a clean patch.
const polar = {
  lead: {
    name: 'A001 · Sunrise Lead',
    level1: 80,
    level2: 30,
    pitch2: 12,
    unison1: 7,
    unison2: 3,
    detune1: 28,
    cutoff1: 85,
    attack1: 0.015,
    sustain1: 0.8,
    release1: 0.45,
    delaymix: 22,
    reverbmix: 22
  },
  pad: {
    name: 'A002 · Polar Atmosphere',
    level1: 65,
    level2: 45,
    pitch2: 0,
    unison1: 9,
    unison2: 5,
    detune1: 40,
    cutoff1: 65,
    attack1: 1.1,
    sustain1: 0.85,
    release1: 2.5,
    delaymix: 25,
    reverbmix: 45
  },
  bass: {
    name: 'A003 · Rolling Bass',
    level1: 85,
    level2: 0,
    sub1: 40,
    unison1: 1,
    cutoff1: 45,
    res1: 25,
    attack1: 0.005,
    decay1: 0.15,
    sustain1: 0.35,
    release1: 0.08,
    delaymix: 0,
    reverbmix: 0
  },
  pluck: {
    name: 'A004 · Trance Pluck',
    level1: 75,
    level2: 20,

    unison1: 5,
    detune1: 15,
    cutoff1: 70,
    attack1: 0.005,
    decay1: 0.2,
    sustain1: 0.05,
    release1: 0.3,
    delaymix: 35,
    reverbmix: 25
  },
  init: {
    name: 'A005 · Init Patch',
    level1: 75,
    level2: 0,
    unison1: 1,
    cutoff1: 100,
    delaymix: 0,
    reverbmix: 0
  }
}
const single = { ...polar.init, cutoff1: 80, attack1: 0.01, release1: 0.35 }
const programs = [
  ...Object.values(polar),
  {
    ...single,
    name: 'A006 · Silver Reed',
    wave1: 'square',
    shape1: 34,
    lfodepth1: 10,
    lforate1: 5,
    chorusmix: 28,
    drive: 25
  },
  {
    ...single,
    name: 'A007 · Glass Organ',
    wave1: 'sine',
    wave2: 'sine',
    level2: 46,
    level3: 24,
    wave3: 'sine',
    pitch3: 19,
    wave4: 'sine',
    pitch4: 24,
    level4: 15,
    sub1: 28,
    chorusmix: 38,
    reverbmix: 24
  },
  {
    ...single,
    name: 'A008 · Tidal Strings',
    wave1: 'triangle',
    level2: 34,
    pitch2: 0,
    unison2: 6,
    attack1: 0.44,
    release1: 1.4,
    lfodepth2: 70,
    lforate2: 0.22,
    source1: 'LFO 2',
    dest1: 'Pan',
    amount1: 70,
    reverbmix: 36
  },
  {
    ...polar.lead,
    name: 'B001 · Horizon Stack',
    mode1: 'Hypersaw',
    unison1: 11,
    detune1: 40,
    level2: 25,
    pitch2: 7,
    chorusmix: 16,
    drive: 16
  },
  {
    ...single,
    name: 'B002 · Night Transit',
    mode1: 'Hypersaw',
    unison1: 7,
    detune1: 16,
    cutoff1: 35,
    envamt1: 62,
    sustain2: 0,
    decay2: 0.22,
    sub1: 30,
    arpmode: 'Up Down',
    delaymix: 28
  },
  {
    ...single,
    name: 'B003 · Copper Pulse',
    wave1: 'square',
    shape1: 22,
    unison1: 3,
    detune1: 9,
    lfodepth3: 80,
    lforate3: 0.6,
    source1: 'LFO 3',
    dest1: 'Pulse Width',
    amount1: 40,
    chorusmix: 30,
    delaymix: 25
  },
  {
    ...polar.bass,
    name: 'B004 · Reactor',
    mode1: 'Hypersaw',
    unison1: 5,
    detune1: 11,
    drive1: 26,
    drive: 32,
    envamt1: 25,
    sustain2: 0,
    decay2: 0.13,
    res1: 42,
    sub2: 12
  },
  {
    ...polar.pad,
    name: 'B005 · Cirrus',
    mode1: 'Hypersaw',
    unison1: 13,
    wave2: 'triangle',
    pitch2: 7,
    cutoff1: 55,
    envamt1: 26,
    attack2: 2.3,
    lfodepth1: 36,
    lforate1: 0.12
  },
  {
    ...polar.pluck,
    name: 'B006 · Afterimage',
    mode1: 'Hypersaw',
    unison1: 9,
    delaytime: 0.25,
    bpm: 120,
    delaymod: 23,
    feedback: 52,
    arpmode: 'As Played',
    division: '1/8'
  },
  {
    ...single,
    name: 'B007 · Hard Syncopation',
    level2: 60,
    pitch2: 19,
    ring: 76,
    ftype2: 'highpass',
    cutoff2: 32,
    res1: 45,
    glide: 18,
    delaymix: 21,
    drive: 20
  },
  {
    ...single,
    name: 'B008 · Acid Steps',
    arpmode: 'Up',
    gate: 45,
    swing: 40,
    cutoff1: 34,
    res1: 66,
    drive1: 45,
    envamt1: 72,
    sustain2: 0,
    decay2: 0.16,
    release1: 0.1,
    delaymix: 19
  },
  {
    ...single,
    name: 'C001 · Electric Tines',
    mode1: 'FM',
    fm1: 13,
    ratio1: 3,
    source1: 'Envelope 3',
    dest1: 'FM',
    amount1: 42,
    decay3: 0.23,
    sustain3: 0,
    sustain1: 0.22,
    decay1: 1.3,
    release1: 0.6,
    chorusmix: 24,
    reverbmix: 20
  },
  {
    ...single,
    name: 'C002 · Arc Bell',
    mode1: 'FM',
    fm1: 37,
    ratio1: 3.5,
    release1: 2.3,
    decay1: 2.1,
    sustain1: 0,
    reverbmix: 42,
    delaymix: 15
  },
  {
    ...polar.bass,
    name: 'C003 · Phase Bass',
    mode1: 'FM',
    fm1: 46,
    ratio1: 1,
    cutoff1: 62,
    drive: 23,
    bass: 2
  },
  {
    ...single,
    name: 'C004 · Prism',
    mode1: 'Wavetable',
    table1: 50,
    lfodepth2: 100,
    lforate2: 0.23,
    source1: 'LFO 2',
    dest1: 'Wavetable',
    amount1: 50,
    unison1: 4,
    reverbmix: 34,
    chorusmix: 16
  },
  {
    ...polar.pad,
    name: 'C005 · Aurora Choir',
    mode1: 'Wavetable',
    table1: 30,
    mode2: 'FM',
    fm2: 12,
    source1: 'Envelope 4',
    dest1: 'Wavetable',
    amount1: 64,
    attack4: 3,
    release4: 3,
    chorusmix: 20
  },
  {
    ...single,
    name: 'C006 · Byte Stream',
    mode1: 'Wavetable',
    table1: 70,
    arpmode: 'Down',
    division: '1/8T',
    delaymix: 27,
    lfowave8: 'Sample & Hold',
    lfodepth8: 96,
    lforate8: 7,
    source8: 'LFO 8',
    dest8: 'Cutoff',
    amount8: 32,
    cutoff1: 55,
    release1: 0.13
  },
  {
    ...single,
    name: 'C007 · Air Column',
    wave1: 'sine',
    noise: 36,
    ftype1: 'bandpass',
    cutoff1: 42,
    res1: 45,
    keytrack1: 100,
    attack1: 0.09,
    reverbmix: 30
  },
  {
    ...single,
    name: 'C008 · Orbit',
    mode1: 'Wavetable',
    table1: 84,
    mode2: 'FM',
    fm2: 33,
    level2: 24,
    pitch2: 7,
    lfodepth4: 85,
    lforate4: 0.45,
    source1: 'LFO 4',
    dest1: 'Pan',
    amount1: 88,
    source2: 'Mod Wheel',
    dest2: 'FM',
    amount2: 50,
    delaymix: 36,
    feedback: 48
  }
]

export const banks = ['Polar', 'Voltage', 'Digital', 'AG Signature']
export const factory = [
  ...programs.map(({ name, ...values }) => ({ name, params: { ...defaults, ...values } })),
  ...signature.map(({ name, category, ...values }) => ({
    name,
    category,
    bank: 'AG Signature',
    author: 'Aysin Gunay',
    params: { ...defaults, ...values }
  }))
]
export function part(index, program = 0) {
  const { params, ...metadata } = factory[program]
  return { ...metadata, params: { ...params }, channel: index + 1, gain: 100, pan: 0, shift: 0, mute: false }
}
export const session = () => Array.from({ length: PART_COUNT }, (_, i) => part(i, i ? 4 : 0))

export const patchTags = ['bank', 'category', 'author']

// Keep the destination mixer, but never carry its attribution to a different sound.
export function applyPatch(previous, source) {
  const patch = { ...previous, name: source.name, params: { ...source.params } }
  for (const key of patchTags) {
    const text = typeof source[key] === 'string' ? source[key].trim().slice(0, 64) : ''
    if (text) patch[key] = text
    else delete patch[key]
  }
  return patch
}

export function serialize(parts, selected, multi) {
  const data = multi ? { parts } : applyPatch({}, parts[selected])
  return JSON.stringify({ version: VERSION, ...data }, null, 2)
}

function readPatch(data, previous, legacy = false) {
  if (!data?.params || !Object.keys(data.params).some((id) => Object.hasOwn(schema, id)))
    throw new Error('Invalid NOVA16 patch')
  const params = { ...defaults }
  for (const id in schema) {
    if (Object.hasOwn(data.params, id)) params[id] = normalize(schema[id], data.params[id])
  }
  for (let i = 1; i <= 4; i++) {
    if (params['mode' + i] === 'Hypersaw') params['unison' + i] = Math.max(3, params['unison' + i])
    // Original files saved inactive filter controls as enabled lowpasses.
    if (legacy && i > 1) params['ftype' + i] = 'Bypass'
  }
  const name =
    typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 64) : 'User Patch'
  return applyPatch(previous, { ...data, name, params })
}

export function deserialize(text, current, selected) {
  const data = JSON.parse(text)
  if (data?.parts) {
    if (!Array.isArray(data.parts) || data.parts.length !== PART_COUNT) throw new Error('Expected 16 parts')
    return data.parts.map((entry, i) => {
      const patch = readPatch(entry, part(i))
      for (const key in mixControls) {
        if (Number.isFinite(entry[key])) patch[key] = normalize(mixControls[key], entry[key])
      }
      patch.mute = entry.mute === true
      return patch
    })
  }
  const copy = current.slice()
  copy[selected] = readPatch(data, current[selected], /^0\./.test(data.version))
  return copy
}
