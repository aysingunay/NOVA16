import { normalize, cutoffHz } from './parameters.js'
export const $ = (id) => document.getElementById(id)
export function el(tag, classes = '', content = '') {
  const node = document.createElement(tag)
  node.className = classes
  node.textContent = content
  return node
}

const icons = {
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3z M3 11h18',
  save: 'M4 4h13l3 3v13H4z M8 4v6h8V4 M8 20v-6h8v6',
  midi: 'M12 2a10 10 0 1 0 .01 0 M10 21v-3h4v3 M6 12h.4 M8 8h.4 M12 6.5h.4 M16 8h.4 M18 12h.4',
  power: 'M12 2v10 M6 5.5a9 9 0 1 0 12 0',
  synth: 'M2 17 9 6v11l7-11v11l6-10',
  filters: 'M2 7h7q4-7 6 1t7 10',
  modulation: 'M2 12q5-16 10 0t10 0',
  matrix: 'M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z',
  effects: 'M3 10v4 M7.5 6v12 M12 3v18 M16.5 6v12 M21 10v4',
  arp: 'M2 19h5v-5h5V9h5V4h5',
  multi: 'M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2M11 4v4M7 10v4m7 2v4',
  minus: 'M6 12h12',
  plus: 'M6 12h12M12 6v12',
  play: 'M6 4v16l13-8z',
  hold: 'M7 11V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v8q0 6-6 6h-2q-2 0-4-3l-4-6q-1-4 4 0z',
  panic: 'M3 9h4l5-5v16l-5-5H3z M16 10l5 5m0-5-5 5'
}
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icons[name])
  svg.append(path)
  return svg
}

export const pad = (n) => String(n).padStart(2, '0')
export function select(label, items, value, change) {
  const node = el('select')
  node.setAttribute('aria-label', label)
  for (const item of items) node.add(new Option(String(item), item))
  node.value = value
  node.onchange = () => change(node.value)
  return node
}

function format(c, n) {
  if (c.id?.startsWith('cutoff')) return Math.round(cutoffHz(n)) + ' Hz'
  if (c.id?.startsWith('sustain')) return Math.round(n * 100) + '%'
  if (c.unit === 's' && n < 1) return Math.round(n * 1000) + ' ms'
  return n + (['Hz', 'bpm', 'dB', 'st', 'ct'].includes(c.unit) ? ' ' : '') + (c.unit || '')
}

export function knob(c, value, change, group = '') {
  const box = el('div', 'control'),
    label = el('div', 'label', c.label)
  const ring = el('div', 'dial'),
    cap = el('div', 'cap'),
    output = el('div', 'value')
  box.append(label, ring, output)
  ring.append(cap)
  ring.tabIndex = 0
  ring.setAttribute('role', 'slider')
  ring.setAttribute('aria-label', (group + ' ' + c.label).trim())
  ring.setAttribute('aria-valuemin', c.min)
  ring.setAttribute('aria-valuemax', c.max)
  const range = c.max - c.min
  function update(n) {
    ring.style.setProperty('--angle', ((n - c.min) / range) * 270 + 'deg')
    output.textContent = format(c, n)
    ring.setAttribute('aria-valuenow', n)
    ring.setAttribute('aria-valuetext', output.textContent)
  }
  function set(n) {
    n = normalize(c, n)
    if (n === value) return
    value = n
    update(n)
    change(n)
  }
  ring.onpointerdown = (e) => {
    e.preventDefault()
    ring.setPointerCapture(e.pointerId)
    const { clientX: x, clientY: y } = e,
      start = value
    ring.onpointermove = (m) => {
      const distance = y - m.clientY + m.clientX - x
      set(start + (distance * range) / (m.shiftKey ? 1800 : 180))
    }
    ring.onlostpointercapture = () => {
      ring.onpointermove = null
    }
  }
  ring.onwheel = (e) => {
    e.preventDefault()
    set(value - Math.sign(e.deltaY) * c.step)
  }
  ring.onkeydown = (e) => {
    const keys = {
      ArrowUp: value + c.step,
      ArrowRight: value + c.step,
      ArrowDown: value - c.step,
      ArrowLeft: value - c.step,
      PageUp: value + range * 0.1,
      PageDown: value - range * 0.1,
      Home: c.min,
      End: c.max
    }
    if (Object.hasOwn(keys, e.key)) {
      e.preventDefault()
      set(keys[e.key])
    }
  }
  ring.ondblclick = () => set(c.value)
  update(value)
  return box
}
