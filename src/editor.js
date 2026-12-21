import { $, el, icon, knob, pad, select } from './controls.js'
import { numbers, PART_COUNT, schema, mixControls } from './parameters.js'
import { configureOscillator, preview } from './dsp/oscillator.js'

const pages = ['Synth', 'Filters', 'Modulation', 'Matrix', 'Effects', 'Arp', 'Multi']
export function editor(model) {
  let page = 'Synth',
    slotPage = 0
  const root = $('panels')
  const selected = () => model.parts[model.index]
  const values = () => selected().params

  function menu(id, group) {
    const c = schema[id]
    return select(group + ' ' + c.label, c.options, values()[id], (value) => {
      change(id, value)
      if (page === 'Synth') render()
    })
  }
  function change(id, value) {
    if (value === 'Hypersaw') {
      const unison = 'unison' + id.slice(-1)
      if (values()[unison] < 3) values()[unison] = 7
    }
    values()[id] = value
    model.update(model.index)
    if (page === 'Synth') drawWaves()
  }
  function create(title, extra = '', active = true) {
    const card = el('article', 'panel ' + extra)
    const head = el('h2', '', title)
    const body = el('div', 'controls')
    card.append(head, body)
    card.classList.toggle('lit', active)
    root.append(card)
    return { card, head, body, title }
  }
  function dials(panel, ids, index = '') {
    for (const name of ids.split(' ')) {
      const id = name + index
      const config =
        name === 'unison' && values()['mode' + index] === 'Hypersaw'
          ? { ...schema[id], min: 3, value: 7 }
          : schema[id]
      panel.body.append(knob(config, values()[id], (value) => change(id, value), panel.title))
    }
  }
  function section(title, ids, index = '', selector = '') {
    const panel = create(title)
    if (selector) panel.head.append(menu(selector + index, title))
    dials(panel, ids, index)
    return panel
  }

  // Render the oscillator's actual shape at a reference pitch and phase.
  function drawWaves() {
    const trace = getComputedStyle(root).getPropertyValue('--trace').trim()
    const p = values()
    for (let i = 1; i <= 6; i++) {
      const osc = configureOscillator(p, i)
      const canvas = $('waveform' + i)
      const active = osc.level > 0
      canvas.closest('article').classList.toggle('lit', active)
      const ctx = canvas.getContext('2d'),
        { width: w, height: h } = canvas
      ctx.clearRect(0, 0, w, h)
      ctx.lineWidth = 3
      ctx.strokeStyle = active ? trace : '#96a1aa'
      ctx.beginPath()
      const scale = osc.type === 1 ? 0.25 : 0.36
      for (let x = 0; x < w; x++) {
        const phase = ((x / w) * 2 + 0.25) % 1
        ctx.lineTo(x, h * (0.5 - preview(osc, phase) * scale))
      }
      ctx.stroke()
    }
  }

  function synth() {
    const p = values()
    for (const i of numbers(6)) {
      const sub = i > 4
      const title = sub ? 'Sub ' + (i - 4) : 'Osc ' + i
      const panel = create(title, sub ? 'sub' : 'primary')
      const canvas = el('canvas')
      canvas.id = 'waveform' + i
      canvas.width = 360
      canvas.height = 108
      const screen = el('div', 'wave')
      screen.append(canvas)
      if (sub) {
        panel.head.append(menu('subwave' + (i - 4), title))
        panel.body.append(screen)
        dials(panel, 'sub subpitch', i - 4)
        continue
      }
      panel.head.append(menu('mode' + i, title))
      panel.card.insertBefore(screen, panel.body)
      const mode = p['mode' + i]
      if (mode === 'Virtual Analog') {
        screen.prepend(menu('wave' + i, title))
        if (p['wave' + i] === 'square') dials({ body: screen, title }, 'shape', i)
      } else {
        const fields = mode === 'FM' ? 'fm ratio' : mode === 'Wavetable' ? 'table' : 'blend'
        dials({ body: screen, title }, fields, i)
      }
      dials(panel, 'level pitch fine unison detune spread', i)
    }
    section('Mixer', 'noise ring width')
    section('Voice', 'volume glide transpose')
    drawWaves()
  }

  function matrix() {
    const bar = el('div', 'pages')
    bar.append(el('h2', '', 'Modulation slots'))
    for (let i = 0; i < 8; i++) {
      const b = el('button', slotPage === i ? 'active' : '', pad(i * 8 + 1) + '–' + pad(i * 8 + 8))
      b.onclick = () => {
        slotPage = i
        render(true)
      }
      bar.append(b)
    }
    root.append(bar)
    for (const n of numbers(8)) {
      const i = n + slotPage * 8
      const panel = create('Slot ' + pad(i))
      for (const id of ['source', 'dest']) {
        const label = el('label', 'label', schema[id + i].label)
        label.append(menu(id + i, panel.title))
        panel.body.append(label)
      }
      dials(panel, 'amount', i)
    }
  }

  function multi() {
    for (const n of numbers(PART_COUNT)) {
      const i = n - 1,
        part = model.parts[i]
      const panel = create('Part ' + pad(n), '', !part.mute)
      const edit = el('button', i === model.index ? 'active' : '', part.name)
      edit.title = 'Edit ' + part.name
      edit.onclick = () => {
        model.select(i)
        show('Synth')
      }
      const mute = el('button', part.mute ? 'active' : '', 'Mute')
      mute.setAttribute('aria-pressed', part.mute)
      mute.onclick = () => {
        part.mute = !part.mute
        model.update(i, true)
        render()
      }
      panel.head.append(mute)
      panel.card.insertBefore(edit, panel.body)
      for (const id in mixControls) {
        const c = { value: n, ...mixControls[id] }
        panel.body.append(
          knob(
            c,
            part[id],
            (value) => {
              part[id] = value
              model.update(i, id === 'channel')
            },
            panel.title
          )
        )
      }
    }
  }

  function render(reset = false) {
    const top = reset ? 0 : root.scrollTop
    root.replaceChildren()
    root.className = page.toLowerCase()
    switch (page) {
      case 'Synth':
        synth()
        break
      case 'Filters':
        for (const i of numbers(4)) section('Filter ' + i, 'cutoff res drive envamt keytrack', i, 'ftype')
        section('Filter envelope · 2', 'attack decay sustain release curve velocity', 2)
        section('Cutoff LFO · 1', 'lforate lfodepth lfophase lfodelay lfosmooth', 1, 'lfowave')
        section('String body', 'body ringtime loss')
        section('Excitation', 'strike hardness touch stiffness')
        break
      case 'Modulation':
        for (const i of numbers(8))
          section(
            'Envelope ' + i + (i === 1 ? ' · Amp' : i === 2 ? ' · Filter' : ''),
            'attack decay sustain release curve velocity',
            i
          )
        for (const i of numbers(8))
          section('LFO ' + i, 'lforate lfodepth lfophase lfodelay lfosmooth', i, 'lfowave')
        break
      case 'Matrix':
        matrix()
        break
      case 'Effects':
        section('Saturation & EQ', 'drive bass treble')
        section('Chorus', 'chorusmix chorusrate chorusdepth')
        section('Stereo delay', 'delaymix delaytime feedback delaywidth delaytone delaymod')
        section('Reverb', 'reverbmix size damping predelay diffusion revwidth')
        section('Compressor', 'threshold compression makeup')
        break
      case 'Arp': {
        const arp = create('Arpeggiator')
        arp.head.append(menu('arpmode', 'Arpeggiator'))
        const division = el('label', 'label', 'Division')
        division.append(menu('division', 'Arpeggiator'))
        arp.body.append(division)
        dials(arp, 'bpm steps gate swing arpoct')
        for (const i of numbers(4)) {
          const panel = create('Macros ' + (4 * i - 3) + '–' + 4 * i)
          dials(
            panel,
            numbers(4)
              .map((j) => 'macro' + (4 * i - 4 + j))
              .join(' ')
          )
        }
        break
      }
      case 'Multi':
        multi()
        break
    }
    root.scrollTop = top
  }
  function show(name) {
    page = name
    for (const button of $('tabs').children) {
      button.setAttribute('aria-pressed', button.textContent === page)
    }
    render(true)
  }
  for (const name of pages) {
    const b = el('button', '', name)
    b.prepend(icon(name.toLowerCase()))
    b.onclick = () => show(name)
    $('tabs').append(b)
  }
  $('tempo').onclick = () => show('Arp')
  show(page)
  return render
}
