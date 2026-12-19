import { Engine } from './dsp/engine.js'

class NovaProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.engine = new Engine(sampleRate, options.processorOptions.parts)
    this.port.onmessage = (event) => this.engine.dispatch(event.data)
  }
  process(inputs, outputs) {
    this.engine.render(outputs[0][0], outputs[0][1])
    return true
  }
}
registerProcessor('nova16', NovaProcessor)
