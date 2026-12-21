const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')

const server = createServer(async (req, res) => {
  const file = req.url.split('?')[0].slice(1) || 'index.html'
  if (!/^(index\.html|src\/(dsp\/)?\w+\.(css|js))$/.test(file)) return res.writeHead(404).end()
  const data = await readFile(join(__dirname, '..', file))
  const type = { html: 'text/html', css: 'text/css', js: 'text/javascript' }[file.split('.').pop()]
  res.writeHead(200, { 'Content-Type': type }).end(data)
})

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (error) => {
      console.error(error)
      errors.push(error)
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    // Tap the real output analyser. Only the external MIDI device is simulated.
    await page.addInitScript(() => {
      const create = AudioContext.prototype.createAnalyser
      AudioContext.prototype.createAnalyser = function () {
        const analyser = create.call(this)
        window.peak = () => {
          const samples = new Float32Array(analyser.fftSize)
          analyser.getFloatTimeDomainData(samples)
          return Math.max(...samples.map(Math.abs))
        }
        return analyser
      }
      window.performanceEvents = []
      const post = MessagePort.prototype.postMessage
      MessagePort.prototype.postMessage = function (message, ...args) {
        if (message.type === 'note' || message.type === 'keyPressure') window.performanceEvents.push(message)
        return post.call(this, message, ...args)
      }
      const device = {}
      navigator.requestMIDIAccess = async () => ({ inputs: new Map([['test', device]]) })
      window.midi = (data) => device.onmidimessage({ data })
    })
    await page.goto('http://127.0.0.1:' + server.address().port)
    await page.waitForSelector('.panel')
    const finish = page.getByLabel('Panel finish')
    const trace = () => page.locator('#scope').evaluate((canvas) => canvas.getContext('2d').strokeStyle)
    assert.equal(await finish.inputValue(), 'moonstone')
    const mint = await trace()
    await finish.selectOption('graphite')
    assert.notEqual(await trace(), mint)
    await page.reload()
    await page.waitForSelector('.panel')
    assert.equal(await finish.inputValue(), 'graphite')
    await finish.selectOption('moonstone')
    assert.equal(await trace(), mint)
    const tab = (name) => page.locator('#tabs').getByText(name, { exact: true }).click()
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 640],
      [844, 390],
      [568, 320]
    ]) {
      await page.setViewportSize({ width, height })
      await tab('Synth')
      if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + '/' + width + '.png' })
      for (const title of ['Synth', 'Effects', 'Matrix', 'Multi', 'Modulation', 'Arp', 'Filters']) {
        if (title !== 'Synth') await tab(title)
        const issues = await page.evaluate(() => {
          const issues = []
          const panels = document.getElementById('panels')
          if (panels.clientHeight < 80) issues.push('Editor height')
          if (document.body.scrollWidth > innerWidth) issues.push('Body overflow')
          for (const el of document.querySelectorAll('#panels, .panel, .wave, header')) {
            if (el.scrollWidth > el.clientWidth + 2)
              issues.push(el.className + ' ' + el.scrollWidth + '/' + el.clientWidth)
          }
          return issues
        })
        assert.deepEqual(issues, [], width + 'px ' + title + ' ' + issues)
      }
      console.log('Seven editor pages fit', width, '×', height)
    }
    await page.setViewportSize({ width: 1280, height: 720 })
    await tab('Synth')
    const playing = () => page.waitForFunction(() => window.peak?.() > 0.01)
    const silent = () => page.waitForFunction(() => window.peak() === 0)
    await page.keyboard.down('a')
    await playing()
    await page.keyboard.up('a')
    await page.click('#panic')
    await silent()
    await page.click('#hold')
    await page.click('#key60')
    await playing()
    await page.click('#hold')
    await page.click('#view')
    assert.equal(await page.textContent('#view small'), 'Spectrum')
    await page.click('#demo')
    await page.click('#panic')
    await page.waitForTimeout(400)
    await silent()

    await page.selectOption('#preset', '16')
    await page.selectOption('#part', '15')
    await page.selectOption('#preset', '19')
    await page.selectOption('#part', '0')
    assert.equal(await page.inputValue('#preset'), '16')
    const index = page.getByRole('slider', { name: 'Osc 1 FM index' })
    await index.press('ArrowUp')
    assert.equal(await index.getAttribute('aria-valuenow'), '14')
    await tab('Matrix')
    await page.getByText('57–64').click()
    await page.getByLabel('Slot 64 Source').selectOption('Envelope 8')
    await page.getByLabel('Slot 64 Destination').selectOption('Pitch')
    await page.getByRole('slider', { name: 'Slot 64 Amount' }).press('End')
    await page.click('#save')
    const download = page.waitForEvent('download')
    await page.click('button[value="multi"]')
    const file = await (await download).path()
    const { parts } = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(parts.length, 16)
    assert.equal(parts[15].name, 'C004 · Prism')
    assert.equal(parts[0].params.amount64, 100)
    assert.equal(parts[0].params.fm1, 14)
    await page.selectOption('#preset', '0')
    await page.setInputFiles('#file', file)
    await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Loaded'))
    assert.equal(await page.inputValue('#preset'), '16')
    await page.click('#midi')
    await page.evaluate(() => window.midi([0xc0, 4]))
    assert.equal(await page.inputValue('#preset'), '4')
    await page.evaluate(() => window.midi([0x9f, 60, 110]))
    await playing()
    await page.evaluate(() => window.midi([0xbf, 120, 0]))
    await silent()
    for (let i = 0; i < 2; i++) {
      Object.assign(parts[i], { bank: 'Midnight', category: 'Pluck', author: 'Example', name: 'Glass' })
    }
    await page.setInputFiles('#file', {
      name: 'collection.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ parts }))
    })
    await page.waitForSelector('optgroup[label="Midnight"]', { state: 'attached' })
    assert.equal(await page.textContent('#bank'), 'Pluck / Example')
    assert.equal(await page.inputValue('#preset'), '32')
    await page.evaluate(() => window.midi([0xc0, 33]))
    assert.equal(await page.inputValue('#preset'), '32')
    await page.click('#next')
    assert.equal(await page.inputValue('#preset'), '33')
    await page.click('#save')
    assert.equal(await page.inputValue('#author'), 'Example')
    await page.fill('#author', 'New author')
    const single = page.waitForEvent('download')
    await page.click('button[value="patch"]')
    const patch = JSON.parse(await readFile(await (await single).path(), 'utf8'))
    assert.equal(patch.author, 'New author')
    assert.equal(patch.bank, 'Midnight')
    assert.equal(patch.category, 'Pluck')
    await page.selectOption('#preset', '0')
    await page.click('#save')
    assert.equal(await page.inputValue('#author'), '')
    await page.click('button[value="cancel"]')
    await page.setInputFiles('#file', file)
    await page.waitForSelector('optgroup.imported', { state: 'detached' })
    await page.evaluate(() => window.midi([0xc0, 24]))
    assert.equal(await page.textContent('#patchName'), 'AG Solstice II')
    await tab('Filters')
    await page.getByRole('slider', { name: 'String body Level' }).press('ArrowUp')
    await page.evaluate(() => window.midi([0x90, 60, 80]))
    await playing()
    await page.evaluate(() => window.midi([0xa0, 60, 93]))
    await page.click('#panic')
    const rect = await page.locator('#key60').boundingBox()
    const x = rect.x + rect.width / 2
    await page.mouse.click(x, rect.y + 0.14 * rect.height)
    await page.mouse.move(x, rect.y + 0.93 * rect.height)
    await page.mouse.down()
    await playing()
    await page.mouse.move(x, rect.y + 0.93 * rect.height - 64)
    await page.mouse.up()
    const events = await page.evaluate(() => window.performanceEvents)
    const attacks = events.filter((e) => e.type === 'note' && !e.midi && e.value > 0).slice(-2)
    assert.ok(attacks[1].value - attacks[0].value > 0.45)
    assert.ok(events.some((e) => e.type === 'keyPressure' && e.value === 93 / 127))
    assert.ok(events.some((e) => e.type === 'keyPressure' && e.value > 0.98))
    await page.click('#power')
    await page.waitForFunction(
      () => document.getElementById('power').getAttribute('aria-pressed') === 'false'
    )
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html?program=D004')
    await page.waitForFunction(() => document.getElementById('patchName').textContent === 'AG Felt')
    assert.deepEqual(errors, [])
    console.log('AudioWorklet, keyboard, transport, patch round trip and MIDI passed')
  } finally {
    await browser.close()
  }
}
server.listen(0, '127.0.0.1', () => test().finally(() => server.close()))
