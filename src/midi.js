// Convert Web MIDI packets to the same events used by the on-screen keys.
// One channel may intentionally feed multiple layered parts.
export function routeMidi(parts, data, send) {
  const [status, key, raw] = data
  const command = status & 0xf0
  const channel = (status & 15) + 1
  parts.forEach((part, index) => {
    if (part.channel !== channel) return
    const control = (key, value) => send({ type: 'control', index, key, value })
    switch (command) {
      case 0x80:
      case 0x90:
        send({ type: 'note', index, key, value: command === 0x80 ? 0 : raw / 127, midi: true })
        break
      case 0xa0:
        if (raw <= 127) send({ type: 'keyPressure', index, key, value: raw / 127 })
        break
      case 0xb0:
        switch (key) {
          case 1:
            control('mod', raw / 127)
            break
          case 7:
            control('volume', raw / 127)
            break
          case 10:
            control('pan', (raw - 64) / (raw >= 64 ? 63 : 64))
            break
          case 64:
            control('sustain', raw >= 64)
            break
          case 120:
          case 123:
            send({ type: 'silence', index })
            break
        }
        break
      case 0xc0:
        send({ type: 'program', index, value: key })
        break
      case 0xd0:
        control('pressure', key / 127)
        break
      case 0xe0: {
        const bend = raw * 128 + key - 8192
        control('bend', bend / (bend < 0 ? 8192 : 8191))
        break
      }
    }
  })
}
