import { preparePart } from './dsp/modulation.js'
import { $ } from './controls.js'

export function audio(model, status) {
  let context,
    processor,
    starting,
    analyser,
    spectrum = false,
    frame = 0
  const canvas = $('scope'),
    ctx = canvas.getContext('2d')
  const data = new Uint8Array(2048)
  const power = $('power')
  function send(message) {
    if (!processor) return
    if (message.type === 'update') message.state = preparePart(message.state)
    processor.port.postMessage(message)
  }
  function draw() {
    const { width, height } = canvas
    ctx.clearRect(0, 0, width, height)
    ctx.lineWidth = 2
    ctx.beginPath()
    if (analyser && context.state === 'running') {
      if (spectrum) analyser.getByteFrequencyData(data)
      else analyser.getByteTimeDomainData(data)
      const length = spectrum ? analyser.frequencyBinCount : analyser.fftSize
      for (let i = 0; i < length; i++) {
        const x = (i * width) / (length - 1)
        const y = spectrum ? height * (1 - data[i] / 255) : height * (0.5 + (data[i] - 128) / 112)
        ctx.lineTo(x, y)
      }
      frame = requestAnimationFrame(draw)
    } else {
      ctx.moveTo(0, height / 2)
      ctx.lineTo(width, height / 2)
    }
    ctx.stroke()
  }
  function refresh() {
    ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--trace').trim()
    cancelAnimationFrame(frame)
    draw()
  }
  $('view').onclick = () => {
    spectrum = !spectrum
    $('view').querySelector('small').textContent = spectrum ? 'Spectrum' : 'Waveform'
    refresh()
  }
  refresh()

  async function start() {
    if (running()) return true
    if (starting) return starting
    starting = (async () => {
      try {
        context ??= new AudioContext({ latencyHint: 'interactive' })
        await context.resume()
        if (!processor) {
          await context.audioWorklet.addModule(new URL('./worklet.js', import.meta.url))
          processor = new AudioWorkletNode(context, 'nova16', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [2],
            processorOptions: { parts: model.parts.map(preparePart) }
          })
          analyser = context.createAnalyser()
          analyser.fftSize = data.length
          processor.connect(analyser).connect(context.destination)
          processor.onprocessorerror = () => {
            model.panic()
            processor.disconnect()
            processor = null
            power.setAttribute('aria-pressed', false)
            status('Audio stopped · restart power')
          }
          send({ type: 'master', value: model.master })
          model.syncWheels()
        }
        refresh()
        power.setAttribute('aria-pressed', true)
        status('Engine on · ' + context.sampleRate / 1000 + ' kHz')
        return true
      } catch (error) {
        console.error(error)
        status('Audio unavailable · use HTTPS or localhost')
        return false
      } finally {
        starting = null
      }
    })()
    return starting
  }
  power.onclick = async () => {
    if (!processor || context.state !== 'running') return start()
    model.panic()
    await context.suspend()
    power.setAttribute('aria-pressed', false)
    status('Standby')
    refresh()
  }
  function running() {
    return context?.state === 'running' && !!processor
  }
  return { send, start, running, refreshScope: refresh }
}
