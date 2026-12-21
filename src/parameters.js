// A single schema drives the editor, file validation and DSP defaults.
// Parameter IDs retained from the original flat NOVA16 patch format.
export const VERSION = '1.0.0-rc.1'
export const PART_COUNT = 16
export const SLOT_COUNT = 64
export const numbers = (n) => Array.from({ length: n }, (_, i) => i + 1)
const labels = (name, n) => numbers(n).map((i) => name + ' ' + i)
export const sources = [
  'Off',
  ...labels('Envelope', 8),
  ...labels('LFO', 8),
  'Velocity',
  'Key Track',
  'Mod Wheel',
  'Pressure',
  'Pitch Bend',
  ...labels('Macro', 16),
  'Key Pressure'
]
export const targets = [
  'Off',
  'Pitch',
  'Cutoff',
  'Resonance',
  'Volume',
  'Pan',
  'Wavetable',
  'FM',
  'Pulse Width',
  ...labels('Pitch', 4),
  ...labels('Level', 4),
  ...labels('Cutoff', 4)
]
// Compile named routes to contiguous typed-array offsets. Indexed families
// share their first offset with a zero-based oscillator or modulator index.
export const sourceIndex = {
  envelope: sources.indexOf('Envelope 1'),
  lfo: sources.indexOf('LFO 1'),
  velocity: sources.indexOf('Velocity'),
  keyTrack: sources.indexOf('Key Track'),
  wheel: sources.indexOf('Mod Wheel'),
  pressure: sources.indexOf('Pressure'),
  keyPressure: sources.indexOf('Key Pressure'),
  bend: sources.indexOf('Pitch Bend'),
  macro: sources.indexOf('Macro 1')
}
export const targetIndex = {
  pitch: targets.indexOf('Pitch'),
  cutoff: targets.indexOf('Cutoff'),
  resonance: targets.indexOf('Resonance'),
  volume: targets.indexOf('Volume'),
  pan: targets.indexOf('Pan'),
  table: targets.indexOf('Wavetable'),
  fm: targets.indexOf('FM'),
  width: targets.indexOf('Pulse Width'),
  oscillatorPitch: targets.indexOf('Pitch 1'),
  level: targets.indexOf('Level 1'),
  filterCutoff: targets.indexOf('Cutoff 1')
}

export const schema = {}
function dial(id, label, value, min = 0, max = 100, step = 1, unit = '%') {
  schema[id] = { id, label, value, min, max, step, unit }
}
function menu(id, label, options, value = options[0]) {
  schema[id] = { id, label, options, value }
}
const waves = ['sawtooth', 'square', 'triangle', 'sine']
for (const i of numbers(4)) {
  menu('mode' + i, 'Engine', ['Virtual Analog', 'Hypersaw', 'Wavetable', 'FM'])
  menu('wave' + i, 'Wave', waves)
  dial('level' + i, 'Level', i === 1 ? 75 : i === 2 ? 35 : 0)
  dial('pitch' + i, 'Tune', i === 2 ? 12 : 0, -24, 24, 1, 'st')
  dial('fine' + i, 'Fine', 0, -100, 100, 1, 'ct')
  dial('unison' + i, 'Unison', i === 1 ? 7 : 1, 1, 32, 1, '')
  dial('detune' + i, 'Detune', 22, 0, 100, 1, 'ct')
  dial('spread' + i, 'Spread', 80)
  dial('shape' + i, 'Pulse width', 50, 5, 95)
  dial('table' + i, 'Position', 0)
  dial('fm' + i, 'FM index', 0)
  dial('ratio' + i, 'Ratio', 2, 0.25, 12, 0.25, '×')
  dial('blend' + i, 'Side mix', 70)
  menu(
    'ftype' + i,
    'Mode',
    ['Bypass', 'lowpass', 'highpass', 'bandpass', 'notch'],
    i === 1 ? 'lowpass' : 'Bypass'
  )
  dial('cutoff' + i, 'Cutoff', 85)
  dial('res' + i, 'Resonance', 12)
  dial('drive' + i, 'Drive', 0)
  dial('envamt' + i, 'Env 2', 0, -100)
  dial('keytrack' + i, 'Tracking', 0)
}
for (const i of numbers(2)) {
  menu('subwave' + i, 'Wave', waves.slice(1), 'sine')
  dial('sub' + i, 'Level', 0)
  dial('subpitch' + i, 'Tune', -12 * i, -36, 0, 1, 'st')
}
dial('body', 'Level', 0)
dial('ringtime', 'Decay', 2, 0.1, 12, 0.05, 's')
dial('loss', 'Damping', 23)
dial('strike', 'Position', 18, 2, 50, 1, '%')
dial('stiffness', 'Stiffness', 14)
dial('hardness', 'Hardness', 68)
dial('touch', 'Sensitivity', 80)
dial('noise', 'Noise', 0)
dial('ring', 'Ring mod', 0)
dial('volume', 'Volume', 65)
dial('glide', 'Glide', 0, 0, 100, 1, '')
dial('width', 'Width', 100)
dial('transpose', 'Transpose', 0, -24, 24, 1, 'st')
for (const i of numbers(8)) {
  dial('attack' + i, 'Attack', 0.015, 0.005, 5, 0.005, 's')
  dial('decay' + i, 'Decay', 0.3, 0.01, 5, 0.01, 's')
  dial('sustain' + i, 'Sustain', 0.75, 0, 1, 0.01, '')
  dial('release' + i, 'Release', 0.45, 0.01, 8, 0.01, 's')
  dial('curve' + i, 'Curve', 0, -100)
  dial('velocity' + i, 'Velocity', i === 1 ? 65 : 0)
  menu('lfowave' + i, 'Wave', [...waves, 'Sample & Hold'], 'sine')
  dial('lforate' + i, 'Rate', 2, 0.01, 30, 0.01, 'Hz')
  dial('lfodepth' + i, 'Depth', 0)
  dial('lfophase' + i, 'Phase', 0, 0, 360, 1, '°')
  dial('lfodelay' + i, 'Delay', 0, 0, 10, 0.1, 's')
  dial('lfosmooth' + i, 'Smooth', 0)
}
for (const i of numbers(SLOT_COUNT)) {
  menu('source' + i, 'Source', sources)
  menu('dest' + i, 'Destination', targets)
  dial('amount' + i, 'Amount', 0, -100)
}
for (const i of numbers(16)) dial('macro' + i, 'Macro ' + i, 0)
menu('arpmode', 'Pattern', ['Off', 'Up', 'Down', 'Up Down', 'Random', 'As Played'])
menu('division', 'Division', ['1/4', '1/8', '1/8T', '1/16', '1/16T', '1/32'], '1/16')
dial('bpm', 'Tempo', 143, 40, 240, 1, 'bpm')
dial('steps', 'Steps', 16, 1, 128, 1, '')
dial('gate', 'Gate', 65, 1)
dial('swing', 'Swing', 0)
dial('arpoct', 'Octaves', 2, 1, 4, 1, '')
dial('drive', 'Saturation', 0)
dial('bass', 'Low shelf', 0, -12, 12, 0.5, 'dB')
dial('treble', 'High shelf', 0, -12, 12, 0.5, 'dB')
dial('chorusmix', 'Mix', 0)
dial('chorusrate', 'Rate', 0.4, 0.05, 6, 0.05, 'Hz')
dial('chorusdepth', 'Depth', 45)
dial('delaymix', 'Mix', 18)
dial('delaytime', 'Time', 0.315, 0.01, 1.5, 0.005, 's')
dial('feedback', 'Feedback', 32, 0, 85)
dial('delaywidth', 'Crossfeed', 100)
dial('delaytone', 'Tone', 70)
dial('delaymod', 'Modulation', 0)
dial('reverbmix', 'Mix', 18)
dial('size', 'Size', 60)
dial('damping', 'Damping', 40)
dial('predelay', 'Pre-delay', 20, 0, 200, 1, 'ms')
dial('diffusion', 'Diffusion', 70)
dial('revwidth', 'Width', 100)
dial('threshold', 'Threshold', -12, -48, 0, 1, 'dB')
dial('compression', 'Ratio', 2, 1, 12, 0.5, '∶1')
dial('makeup', 'Makeup', 0, 0, 12, 0.5, 'dB')

export const defaults = Object.fromEntries(Object.values(schema).map((c) => [c.id, c.value]))
export const cutoffHz = (value) => 30 * 600 ** (value / 100)
export function normalize(c, value) {
  if (c.options) return c.options.includes(value) ? value : c.value
  if (!Number.isFinite(value)) return c.value
  const stepped = Math.round(value / c.step) * c.step
  return +Math.max(c.min, Math.min(c.max, stepped)).toFixed(5)
}

export const mixControls = {
  channel: { label: 'Channel', min: 1, max: 16, step: 1, unit: '' },
  gain: { label: 'Gain', min: 0, max: 100, step: 1, unit: '%', value: 100 },
  pan: { label: 'Pan', min: -100, max: 100, step: 1, unit: '%', value: 0 },
  shift: { label: 'Transpose', min: -24, max: 24, step: 1, unit: 'st', value: 0 }
}
