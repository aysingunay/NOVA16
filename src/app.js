import { $, el, icon, pad, knob } from './controls.js'
import { VERSION } from './parameters.js'
import { factory, session, banks, serialize, deserialize, applyPatch, patchTags } from './presets.js'
import { editor } from './editor.js'
import { audio } from './audio.js'
import { routeMidi } from './midi.js'

const model = { parts: session(), index: 0, master: 0.8, update, select: selectPart, panic, syncWheels }
const current = () => model.parts[model.index]
const status = (text) => {
  $('status').textContent = text
}
const finish = $('finish')
function applyFinish() {
  document.documentElement.dataset.finish = finish.value
  document.querySelector('meta[name="theme-color"]').content =
    finish.value === 'moonstone' ? '#d9def2' : '#1a1c20'
}
try {
  if (localStorage.getItem('nova16.finish') === 'graphite') finish.value = 'graphite'
} catch {
  // Storage may be disabled in private or embedded sessions.
}
applyFinish()
const { start, send, running, refreshScope } = audio(model, status)
finish.onchange = () => {
  applyFinish()
  refreshScope()
  render()
  try {
    localStorage.setItem('nova16.finish', finish.value)
  } catch {
    // The current session still uses the selected finish.
  }
}
const voices = new Map(),
  midiNotes = new Set()
const wheels = model.parts.map(() => ({ bend: 0, mod: 0 }))
let holding = false,
  octave = 0,
  demoTimer,
  midiAccess
const keymap = 'awsedftgyhujkolp;'
for (const button of document.querySelectorAll('[data-icon]')) {
  button.prepend(icon(button.dataset.icon))
}
$('version').textContent = 'v' + VERSION
$('master').append(
  knob({ label: 'Master', value: 80, min: 0, max: 100, step: 1, unit: '%' }, 80, (n) => {
    model.master = n / 100
    send({ type: 'master', value: model.master })
  })
)

const programs = [...factory]
const slots = new WeakMap()
const tagInput = (key) => $(key === 'bank' ? 'bankName' : key)

function refresh() {
  const { name, params, mute, category, author, bank } = current()
  const slot = slots.get(current())
  const matches = (p) => p?.name === name && patchTags.every((key) => p[key] === current()[key])
  const id = matches(programs[slot]) ? slot : programs.findIndex(matches)
  const isFactory = id >= 0 && id < factory.length
  $('part').value = model.index
  $('preset').value = id
  const label = isFactory ? [name.slice(0, 4), banks[id >> 3]] : [category || bank || 'User patch', author]
  $('bank').textContent = (mute ? 'Muted · ' : '') + label.filter(Boolean).join(' / ')
  $('patchName').textContent = isFactory ? name.slice(7) : name
  $('preset').title = [bank, name, category, author].filter(Boolean).join(' · ')
  $('tempo').textContent = params.bpm + ' BPM'
  $('bend').value = wheels[model.index].bend * 200
  $('mod').value = wheels[model.index].mod * 100
}
function update(index, replace = false) {
  if (replace) {
    if (index === model.index) clearKeys()
    wheels[index] = { bend: 0, mod: 0 }
  }
  send({ type: 'update', index, state: model.parts[index], replace })
  if (index === model.index) refresh()
}
function selectPart(index) {
  clearKeys()
  model.index = index
  refresh()
  render(true)
}
function program(index, id) {
  const patch = programs[id]
  if (!patch) return
  model.parts[index] = applyPatch(model.parts[index], patch)
  slots.set(model.parts[index], id)
  update(index, true)
  if (index === model.index || $('panels').className === 'multi') render()
}
for (const [i, bank] of banks.entries()) {
  const group = el('optgroup')
  group.label = bank
  for (let j = i * 8; j < i * 8 + 8; j++) group.append(new Option(factory[j].name, j))
  $('preset').append(group)
}

// Keep a snapshot of the named banks in the last performance, independent of live edits.
function loadBanks(parts) {
  programs.length = factory.length
  $('preset')
    .querySelectorAll('.imported')
    .forEach((group) => group.remove())
  const groups = new Map()
  for (const patch of parts) {
    if (!patch.bank) continue
    if (!groups.has(patch.bank)) groups.set(patch.bank, [])
    groups.get(patch.bank).push(patch)
  }
  for (const [bank, patches] of groups) {
    const group = el('optgroup', 'imported')
    group.label = bank
    for (const patch of patches) {
      const label = [patch.name, patch.author].filter(Boolean).join(' · ')
      group.append(new Option(label, programs.length))
      slots.set(patch, programs.length)
      programs.push(applyPatch({}, patch))
    }
    $('preset').append(group)
  }
}

model.parts.forEach((_, i) => $('part').add(new Option('Part ' + pad(i + 1), i)))
$('part').onchange = (e) => selectPart(+e.target.value)
$('preset').onchange = (e) => program(model.index, +e.target.value)
$('prev').onclick = () => program(model.index, (+$('preset').value + programs.length - 1) % programs.length)
$('next').onclick = () => program(model.index, ($('preset').selectedIndex + 1) % programs.length)
$('save').onclick = () => {
  $('name').value = current().name
  for (const key of patchTags) tagInput(key).value = current()[key] || ''
  $('saveDialog').returnValue = 'cancel'
  $('saveDialog').showModal()
}
$('saveDialog').onclose = () => {
  const mode = $('saveDialog').returnValue
  if (mode !== 'patch' && mode !== 'multi') return
  current().name = $('name').value.trim() || 'User Patch'
  for (const key of patchTags) {
    const text = tagInput(key).value.trim()
    if (text) current()[key] = text
    else delete current()[key]
  }
  refresh()
  render()
  const json = serialize(model.parts, model.index, mode === 'multi')
  const link = el('a')
  link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  link.download = 'NOVA16-' + mode + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
$('load').onclick = () => $('file').click()
$('file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > 2000000) throw new Error()
    const text = await file.text()
    const previous = model.parts
    model.parts = deserialize(text, previous, model.index)
    if (model.parts.every((part, i) => part !== previous[i])) loadBanks(model.parts)
    model.parts.forEach((p, i) => {
      if (p !== previous[i]) update(i, true)
    })
    render()
    status('Loaded ' + file.name)
  } catch {
    status('Invalid patch file')
  }
}

function mark(note) {
  const key = $('key' + note)
  if (!key) return
  const down = midiNotes.has(note) || [...voices.values()].some((v) => v.note === note)
  key.classList.toggle('playing', down)
}
async function press(id, note, velocity = 0.9) {
  if (current().mute || voices.has(id)) return
  const v = { note, index: model.index }
  voices.set(id, v)
  mark(note)
  if (!(await start())) {
    release(id, true)
    return
  }
  if (voices.get(id) === v) send({ type: 'note', index: v.index, key: note, value: velocity })
}
function release(id, force = false) {
  const v = voices.get(id)
  if (!v) return
  if (holding && !force) {
    voices.delete(id)
    voices.set('hold' + v.note, v)
    return
  }
  voices.delete(id)
  if (![...voices.values()].some((other) => other.note === v.note)) {
    send({ type: 'note', index: v.index, key: v.note, value: 0 })
  }
  mark(v.note)
}
function stopDemo() {
  clearTimeout(demoTimer)
  demoTimer = null
  $('demo').setAttribute('aria-pressed', false)
  release('demo', true)
}
function clearKeys() {
  stopDemo()
  for (const id of voices.keys()) release(id, true)
  midiNotes.clear()
  for (const key of document.querySelectorAll('.playing')) key.classList.remove('playing')
  holding = false
  $('hold').setAttribute('aria-pressed', false)
}
function panic() {
  clearKeys()
  wheels.forEach((w) => {
    w.bend = w.mod = 0
  })
  refresh()
  send({ type: 'panic' })
}
$('panic').onclick = panic
window.addEventListener('blur', panic)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) panic()
})
$('hold').onclick = () => {
  holding = !holding
  $('hold').setAttribute('aria-pressed', holding)
  if (!holding) for (const id of voices.keys()) if (String(id).startsWith('hold')) release(id, true)
}
$('demo').onclick = async () => {
  if (demoTimer) return stopDemo()
  const melody = [60, 67, 72, 67, 63, 70, 75, 70, 65, 72, 77, 72, 67, 74, 79, 74]
  let i = 0
  const next = () => {
    if (i === melody.length) return stopDemo()
    const beat = 30000 / current().params.bpm
    press('demo', melody[i++])
    demoTimer = setTimeout(() => {
      release('demo', true)
      demoTimer = setTimeout(next, beat * 0.2)
    }, beat * 0.8)
  }
  $('demo').setAttribute('aria-pressed', true)
  demoTimer = -1
  if (!(await start())) return stopDemo()
  if (demoTimer) next()
}

function buildKeyboard() {
  clearKeys()
  const root = $('keyboard')
  root.replaceChildren()
  $('octave').textContent = 'Oct ' + (octave > 0 ? '+' : '') + octave
  $('down').disabled = octave === -2
  $('up').disabled = octave === 3
  const startNote = 48 + octave * 12
  const octaves = compact.matches ? 2 : 3
  const count = 7 * octaves + 1
  root.style.setProperty('--keys', count)
  let whites = 0
  for (let i = 0; i <= octaves * 12; i++) {
    const note = startNote + i
    const black = [1, 3, 6, 8, 10].includes(note % 12)
    const key = el('div', 'key' + (black ? ' black' : ''))
    key.id = 'key' + note
    key.title = 'Play near the front for a stronger attack. Drag up for key pressure.'
    if (black) key.style.left = (whites / count) * 100 + '%'
    else whites++
    if (note % 12 === 0) key.append(el('span', '', 'C' + (note / 12 - 1)))
    const letter = keymap[note - startNote - 12]
    if (letter) key.append(el('b', '', letter))
    key.onpointerdown = (e) => {
      e.preventDefault()
      key.setPointerCapture(e.pointerId)
      const { top, height } = key.getBoundingClientRect()
      const depth = Math.max(0, Math.min(1, (e.clientY - top) / height))
      press(e.pointerId, note, 0.3 + depth * 0.7)
      const v = voices.get(e.pointerId)
      if (v) v.origin = e.clientY
    }
    key.onpointermove = (e) => {
      const v = voices.get(e.pointerId)
      if (!v || v.note !== note || v.origin == null) return
      const value = Math.max(0, Math.min(1, (v.origin - e.clientY) / 64))
      send({ type: 'keyPressure', index: v.index, key: note, value })
    }
    key.onpointerup = key.onpointercancel = key.onlostpointercapture = (e) => release(e.pointerId)
    root.append(key)
  }
}
const compact = matchMedia('(max-width:600px)')
compact.addEventListener('change', buildKeyboard)
$('up').onclick = () => {
  octave++
  buildKeyboard()
}
$('down').onclick = () => {
  octave--
  buildKeyboard()
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') panic()
  if (
    e.repeat ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.target.matches('input:not([type=range]), textarea, select:focus-visible') ||
    $('saveDialog').open
  )
    return
  const i = keymap.indexOf(e.key.toLowerCase())
  if (i >= 0) press(e.code, 60 + octave * 12 + i)
})
document.addEventListener('keyup', (e) => release(e.code))

function syncWheels() {
  for (const key of ['bend', 'mod'])
    send({ type: 'control', key, index: model.index, value: wheels[model.index][key] })
}
$('bend').oninput = () => {
  wheels[model.index].bend = +$('bend').value / 200
  syncWheels()
}
$('bend').onpointerup = $('bend').onpointercancel = () => {
  $('bend').value = 0
  $('bend').oninput()
}
$('mod').oninput = () => {
  wheels[model.index].mod = +$('mod').value / 100
  syncWheels()
}

function incoming(message) {
  if (!running()) return
  routeMidi(model.parts, message.data, (event) => {
    const { type, index, key, value } = event
    if (type === 'program') return value < factory.length && program(index, value)
    if (type === 'control' && (key === 'bend' || key === 'mod')) {
      wheels[index][key] = value
      if (index === model.index) $(key).value = value * (key === 'bend' ? 200 : 100)
    }
    if (type === 'note' && index === model.index && !current().mute) {
      if (value) midiNotes.add(key)
      else midiNotes.delete(key)
      mark(key)
    }
    if (type === 'silence') {
      wheels[index] = { bend: 0, mod: 0 }
      if (index === model.index) {
        clearKeys()
        refresh()
      }
    }
    send(event)
  })
}
function connectMidi(e) {
  if (e?.port.type === 'input' && e.port.state === 'disconnected') panic()
  for (const input of midiAccess.inputs.values()) input.onmidimessage = incoming
  status('MIDI inputs · ' + midiAccess.inputs.size)
}
$('midi').onclick = async () => {
  if (midiAccess) {
    midiAccess.onstatechange = null
    for (const input of midiAccess.inputs.values()) input.onmidimessage = null
    midiAccess = null
    panic()
    $('midi').setAttribute('aria-pressed', false)
    status('MIDI disconnected')
    return
  }
  if (!navigator.requestMIDIAccess) return status('Web MIDI unavailable')
  if (!(await start())) return
  try {
    midiAccess = await navigator.requestMIDIAccess()
    midiAccess.onstatechange = connectMidi
    connectMidi()
    $('midi').setAttribute('aria-pressed', true)
  } catch {
    status('MIDI access denied')
  }
}

// Pointer selection should return keyboard playing focus to the instrument.
document.addEventListener('change', (e) => {
  if (e.target.matches('select') && !e.target.matches(':focus-visible')) e.target.blur()
})

const render = editor(model)
refresh()
buildKeyboard()

// Share direct links to factory programs without changing the default startup patch.
const requested = new URLSearchParams(location.search).get('program')
const initial = factory.findIndex((patch) => patch.name.slice(0, 4) === requested)
if (initial >= 0) program(0, initial)
