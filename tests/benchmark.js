import { Engine } from '../src/dsp/engine.js'
import { session, part } from '../src/presets.js'

const rate = 48000,
  block = 128
const left = new Float32Array(block),
  right = left.slice()
for (const [name, notes, parts, program] of [
  ['Sunrise Lead', 8, 1, 0],
  ['Prism', 16, 1, 19],
  ['Layered banks', 16, 16, null],
  ['Unison stress', 32, 1, 4],
  ['AG Solstice II', 8, 1, 24],
  ['AG Felt', 16, 1, 27]
]) {
  const states = session()
  for (let i = 0; i < parts; i++) states[i] = part(i, program ?? i + 5)
  if (notes === 32) states[0].params.unison1 = 32
  const engine = new Engine(rate, states)
  for (let i = 0; i < notes; i++) engine.note(i % parts, 48 + i, 0.9)
  function render() {
    const start = performance.now()
    for (let i = 0; i < rate / block; i++) {
      // Re-strike each key so the benchmark includes the attack and upper modes.
      if (program >= 24 && i % 20 === 0) {
        const key = 48 + ((i / 20) % notes)
        engine.note(0, key, 0)
        engine.note(0, key, 0.9)
      }
      engine.render(left, right)
    }
    return performance.now() - start
  }
  render()
  const times = Array.from({ length: 5 }, render).sort((a, b) => a - b)
  console.log(name, times[2].toFixed(1), 'ms median per second,', times[4].toFixed(1), 'ms slowest')
}
