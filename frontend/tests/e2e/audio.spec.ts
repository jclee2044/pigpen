import { expect, test, type Page } from '@playwright/test'
import { command, seed } from './helpers'
import type { Category, Purchase } from '../../src/api/models'

declare global {
  interface Window {
    inputTrack: MediaStreamTrack
    grant: () => void
    remote: RTCPeerConnection
    channel: RTCDataChannel
    commands: { type: string; item?: { output: string } }[]
  }
}

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

function profile(label: string) {
  const { repeatEachIndex, retry } = test.info()
  return `${label} ${repeatEachIndex}-${retry}`
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/advisor/insights?*', route => route.fulfill({ json: {
    enabled: true, month: '2026-12', as_of: '2026-12-19', insights: ['Food is within budget.'],
  } }))
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      const output = audio.createMediaStreamDestination()
      tone.connect(output)
      tone.start()
      await audio.resume()
      window.inputTrack = output.stream.getAudioTracks()[0]!
      return output.stream
    }
  })
})

async function record(page: Page) {
  await page.getByRole('button', { name: 'Start dictation' }).click()
  await expect(page.getByRole('button', { name: 'Stop dictation' })).toBeVisible()
  // Let the real browser encoder receive audio frames.
  await page.waitForTimeout(350)
}

async function acceptVoiceNotice(page: Page) {
  const notice = page.getByRole('dialog', { name: 'Voice chat' })
  await expect(notice.getByText('Sir Pennysworth speaks with an AI-generated voice.')).toBeVisible()
  await notice.getByRole('button', { name: 'Continue to voice chat' }).click()
  await expect(notice).toHaveCount(0)
}

test('dictation inserts at the caret, retries once for review, and sends the combined draft', async ({ page, request }, info) => {
  const clips: Buffer[] = []
  const questions: string[] = []
  await page.route('**/api/dictation', route => {
    expect(route.request().headers()['content-type']).toMatch(/^audio\/(mp4|webm|ogg)/)
    const bytes = route.request().postDataBuffer()!
    expect(bytes.length).toBeGreaterThan(100)
    clips.push(bytes)
    if (clips.length === 2) return route.fulfill({ status: 429, json: { error: { message: 'Busy' } } })
    return route.fulfill({ json: { text: ['food', '', 'this', 'month'][clips.length - 1] ?? 'extra' } })
  })
  await page.route('**/api/v1/advisor/ask', route => {
    questions.push(route.request().postDataJSON().question)
    return route.fulfill({ json: { answer: 'Done.', sources: [] } })
  })
  await seed(page, request, profile('Speech test'))
  const draft = page.locator('#advisor-question')
  await expect(draft).toBeVisible()
  await page.locator('.advisor').screenshot({ path: info.outputPath('mobile.png') })
  expect((await page.locator('.advisor .composer').boundingBox())!.height).toBeLessThanOrEqual(44)
  for (const name of ['Start dictation', 'Start voice chat']) {
    const button = page.getByRole('button', { name })
    expect(await button.boundingBox()).toMatchObject({ width: 44, height: 44 })
    expect(await button.locator('svg').boundingBox()).toMatchObject({ width: 18, height: 18 })
    expect(await button.evaluate(el => getComputedStyle(el, '::before').width)).toBe('32px')
  }
  await draft.fill('Show totals')
  await draft.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(4, 4))
  await record(page)
  await page.getByRole('button', { name: 'Stop dictation' }).click()
  await expect(draft).toHaveValue('Show food totals')
  expect(await page.evaluate(() => window.inputTrack.readyState)).toBe('ended')
  await draft.press('End')
  await record(page)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByRole('button', { name: 'Retry dictation' }).click()
  await expect(draft).toHaveValue('Show food totals this')
  expect(clips[1]!.equals(clips[2]!)).toBe(true)
  expect(questions).toEqual([])
  await record(page)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(page.locator('.pig-reply')).toContainText('Done.')
  expect(questions).toEqual(['Show food totals this month'])
  await draft.fill('a'.repeat(1997))
  await record(page)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(draft).toHaveValue('a'.repeat(1997) + ' ex')
  await expect(page.getByText(/limit reached/)).toBeVisible()
  expect(questions).toHaveLength(1)
})

test('the 30-second stop leaves a draft and closing chat discards a failed clip', async ({ page, request }) => {
  let attempts = 0
  await page.route('**/api/dictation', route => ++attempts === 1
    ? route.fulfill({ json: { text: 'For review' } }) : route.abort())
  await page.clock.install()
  await seed(page, request, profile('Timed input'))
  await page.getByRole('button', { name: 'Ask Sir Pennysworth', exact: true }).click()
  await record(page)
  await page.clock.fastForward(30000)
  await expect(page.locator('#advisor-question')).toHaveValue('For review')
  await expect(page.locator('.sent')).toHaveCount(0)
  expect(await page.evaluate(() => window.inputTrack.readyState)).toBe('ended')
  await record(page)
  await page.getByRole('button', { name: 'Stop dictation' }).click()
  await expect(page.getByRole('button', { name: 'Retry dictation' })).toBeVisible()
  await page.getByRole('button', { name: 'Close chat' }).click()
  await expect(page.getByRole('button', { name: 'Retry dictation' })).toHaveCount(0)
  await page.setViewportSize({ width: 700, height: 800 })
  await expect(page.getByRole('button', { name: 'Start dictation' })).toBeVisible()
  await page.setViewportSize({ width: 701, height: 800 })
  await expect(page.getByRole('button', { name: 'Start dictation' })).toBeHidden()
  await page.locator('#advisor-question').fill('')
  await expect(page.getByRole('button', { name: 'Start voice chat' })).toBeVisible()
})

test('leaving or cancelling before permission stops late tracks and frees the mic', async ({ page, request }) => {
  await seed(page, request, profile('Permission test'))
  await page.evaluate(() => {
    const capture = navigator.mediaDevices.getUserMedia
    navigator.mediaDevices.getUserMedia = async constraints => {
      await new Promise<void>(resolve => { window.grant = resolve })
      return capture(constraints)
    }
  })
  await page.getByRole('button', { name: 'Start dictation' }).click()
  await expect(page.getByRole('button', { name: 'Start voice chat' })).toBeDisabled()
  await page.getByRole('button', { name: 'Cancel dictation' }).click()
  await page.evaluate(() => window.grant())
  await expect.poll(() => page.evaluate(() => window.inputTrack?.readyState)).toBe('ended')
  await page.getByRole('button', { name: 'Start voice chat' }).click()
  await page.getByRole('dialog', { name: 'Voice chat' }).getByRole('button', { name: 'Close dialog' }).click()
  await expect(page.getByRole('button', { name: 'End voice' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Start voice chat' }).click()
  await acceptVoiceNotice(page)
  await page.getByRole('button', { name: 'Close chat' }).click()
  await page.evaluate(() => {
    Reflect.deleteProperty(window, 'inputTrack')
    window.grant()
  })
  await expect.poll(() => page.evaluate(() => window.inputTrack?.readyState)).toBe('ended')
  await expect(page.getByRole('button', { name: 'Start dictation' })).toBeEnabled()
})

test('WebRTC shows the formatted answer before speech and restores it with the spoken reply', async ({ page, request }, info) => {
  const answer = 'Your budget shows $2,653.80 spent against $16,577 allocated.'
  const spoken = [
    'Your budget shows two thousand six hundred fifty-three dollars and eighty cents',
    ' spent against sixteen thousand five hundred seventy-seven dollars allocated.',
  ].join('')
  const questions: string[] = []
  const category = async () => {
    const { items } = await (await request.get('/api/v1/categories')).json() as { items: Category[] }
    return items.find(row => row.name === 'Gas')!.id
  }
  await page.route('**/api/v1/advisor/ask', async route => {
    const { question, history, actor_id, turn_id } = route.request().postDataJSON()
    questions.push(question)
    if (question === 'Record a gas purchase') {
      expect(turn_id).toBeTruthy()
      return route.fulfill({ json: { answer: 'What was the total?', checks: [], sources: [] } })
    }
    if (question === 'Thirty-five dollars') {
      expect(history).toEqual([
        { role: 'user', content: 'Record a gas purchase' },
        { role: 'assistant', content: 'What was the total?' },
      ])
      const purchase = await command(request, 'purchase.create', {
        item: 'Voice gas', amount_minor: 3500, transaction_date: '2026-12-22', category_id: await category(),
      }, actor_id) as Purchase
      return route.fulfill({ json: {
        answer: 'Recorded “Voice gas” for $35 on December 22, 2026 under Gas.',
        purchase_id: purchase.id, checks: ['Saved the purchase in PigPen.'],
        sources: [{ label: purchase.item, path: '/purchases?detail=' + purchase.id }],
      } })
    }
    return route.fulfill({ json: {
      answer: question === 'Food spending?' ? answer : '  There is $7 left in your food budget.  ',
      checks: ['Loaded the December 2026 budget.', 'Found 3 purchases matching “Food” in December 2026.'],
      sources: [{ label: 'View budget', path: '/budget' }],
    } })
  })
  await page.route('**/api/voice/sessions', async route => {
    const offer = route.request().postDataJSON()
    expect(offer.sdp).toContain('m=audio')
    expect(offer.sdp).toContain('a=candidate:')
    expect(offer.actor_id).toBeTruthy()
    const answer = await page.evaluate(async sdp => {
      const remote = window.remote = new RTCPeerConnection()
      remote.ontrack = event => {
        const playback = document.createElement('audio')
        playback.srcObject = new MediaStream([event.track])
        playback.autoplay = true
        document.body.append(playback)
      }
      window.commands = []
      remote.ondatachannel = ({ channel }) => {
        window.channel = channel
        channel.onmessage = message => window.commands.push(JSON.parse(message.data))
        const start = () => channel.send(JSON.stringify({ type: 'session.started' }))
        if (channel.readyState === 'open') start()
        else channel.onopen = start
      }
      const audio = new AudioContext()
      const source = audio.createOscillator()
      const stream = audio.createMediaStreamDestination()
      source.connect(stream)
      source.start()
      remote.addTrack(stream.stream.getAudioTracks()[0]!, stream.stream)
      await remote.setRemoteDescription({ type: 'offer', sdp })
      await remote.setLocalDescription(await remote.createAnswer())
      if (remote.iceGatheringState !== 'complete') {
        await new Promise<void>(resolve => {
          remote.onicegatheringstatechange = () => {
            if (remote.iceGatheringState === 'complete') resolve()
          }
        })
      }
      return remote.localDescription!.sdp
    }, offer.sdp)
    await route.fulfill({ json: { sdp: answer, session_id: 'live_synthetic' } })
  })
  await seed(page, request, profile('Voice test'))
  await page.getByRole('button', { name: 'Start voice chat' }).click()
  await acceptVoiceNotice(page)
  const status = page.locator('.advisor').getByRole('status').filter({ hasText: 'Connected' })
  await expect(status).toHaveText('Connected', { timeout: 15000 })
  const dot = status.locator('.connected-dot')
  await expect(dot).toBeVisible()
  await expect(dot).toHaveCSS('background-color', 'rgb(66, 88, 58)')
  await expect(page.getByText(/AI-generated voice/)).toHaveCount(0)
  await expect.poll(() => page.evaluate(async () => {
    const stats = await window.remote.getStats()
    return Array.from(stats.values()).some(s => s.type === 'inbound-rtp' && s.totalAudioEnergy > 0)
  })).toBe(true)
  await expect.poll(() => page.locator('.advisor audio').evaluate(el => (el as HTMLAudioElement).currentTime)).toBeGreaterThan(0)
  await page.evaluate(() => {
    const send = (event: object) => window.channel.send(JSON.stringify(event))
    send({ type: 'session.input_transcript.delta', delta: '   how' })
    send({ type: 'session.input_transcript.delta', delta: '  much is left for food   ' })
    const tool = { type: 'response.event', event: { type: 'response.output_item.done', item: {
      type: 'function_call', name: 'ask_advisor', call_id: 'lookup', arguments: JSON.stringify({ question: 'Food spending?' }),
    } } }
    send(tool)
    send(tool)
  })
  expect(await page.evaluate(() => window.channel.label)).toBe('oai-events')
  const log = page.getByRole('log', { name: 'Conversation' })
  await expect(page.getByText(/Show transcript|Hide transcript/)).toHaveCount(0)
  await expect(page.getByRole('log')).toHaveCount(1)
  await expect(log.locator('.sent')).toHaveText('How much is left for food?')
  const work = log.locator('details.work')
  await expect(work.locator('summary')).toHaveText(/^Worked for (less than a second|\d+ seconds?)$/)
  await expect(work.locator('.evidence')).toBeHidden()
  expect(questions).toEqual(['Food spending?'])
  await expect.poll(() => page.evaluate(() => window.commands.map(m => m.type))).toEqual(['response.item.create', 'response.create'])
  const result = await page.evaluate(() => window.commands[0]?.item?.output)
  expect(JSON.parse(result!)).toEqual({ answer, read_aloud: spoken })
  const reply = log.locator('.pig-reply .received')
  await expect(reply).toHaveText(answer)
  await expect(work.locator('.spoken-reply')).toHaveCount(0)
  await page.evaluate(() => window.channel.send(JSON.stringify({
    type: 'session.output_transcript.delta', delta: '  Your budget shows two thousand',
  })))
  await expect(work.locator('.spoken-reply')).toContainText('two thousand')
  await expect(work.locator('.spoken-reply')).toBeHidden()
  await expect(reply).toHaveText(answer)
  await page.evaluate(() => {
    window.channel.send(JSON.stringify({ type: 'session.input_transcript.delta', delta: ' ?' }))
    for (const delta of [
      ' six hundred fifty-three dol', 'lars and eighty cents spent against ',
      'sixteen thousand five hundred seventy-seven dollars allocated.', '   ',
    ]) {
      window.channel.send(JSON.stringify({ type: 'session.output_transcript.delta', delta }))
    }
  })
  await expect(log.locator('.sent')).toHaveText('How much is left for food?')
  await expect(reply).toHaveText(answer)
  await expect(log.locator('.sent + details.work + .pig-reply')).toHaveCount(1)
  await page.locator('.advisor').screenshot({ path: info.outputPath('voice.png'), animations: 'disabled' })
  await work.locator('summary').click()
  await expect(work.locator('.spoken-reply')).toContainText(answer)
  await expect(work.locator('.spoken-reply')).toBeVisible()
  await expect(work.getByText(/Found 3 purchases/)).toBeVisible()
  await expect(work.getByRole('link', { name: 'View budget' })).toHaveAttribute('href', '/budget')
  await page.locator('.advisor').screenshot({ path: info.outputPath('work.png'), animations: 'disabled' })
  await work.locator('summary').click()
  await expect(work.locator('.evidence')).toBeHidden()
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) window.channel.send(JSON.stringify({
      type: i % 2 ? 'session.output_transcript.delta' : 'session.input_transcript.delta', delta: 'Test caption ' + i,
    }))
  })
  await expect(log).toContainText('Test caption 29')
  await expect.poll(() => log.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(8)
  await log.evaluate(el => { el.scrollTop = 0 })
  await page.evaluate(() => new Promise(requestAnimationFrame))
  await page.evaluate(() => window.channel.send(JSON.stringify({ type: 'session.output_transcript.delta', delta: ' Latest' })))
  await expect(log).toContainText('Latest')
  expect(await log.evaluate(el => el.scrollTop)).toBe(0)
  await page.getByRole('button', { name: 'End voice' }).click()
  expect(await page.evaluate(() => window.inputTrack.readyState)).toBe('ended')
  await expect.poll(() => page.evaluate(() => window.commands.at(-1)?.type)).toBe('session.close')
  await page.evaluate(() => window.channel.send(JSON.stringify({ type: 'session.closed' })))
  await expect(page.getByRole('button', { name: 'Start voice chat' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.channel.readyState)).toBe('closed')
  expect(await page.locator('.advisor audio').evaluate(el => (el as HTMLAudioElement).srcObject)).toBeNull()
  await page.locator('#advisor-question').fill('  A typed follow-up  ')
  await page.locator('#advisor-question').press('Enter')
  await expect(log.locator('.sent').last()).toHaveText('A typed follow-up')
  await expect(work).toHaveCount(2)
  await expect(log.locator('.pig-reply').last()).toContainText('There is $7 left')
  await page.reload()
  await page.getByRole('button', { name: 'Ask Sir Pennysworth', exact: true }).click()
  await expect(log.locator('.sent').first()).toHaveText('How much is left for food?')
  await expect(reply.first()).toHaveText(answer)
  await expect(work).toHaveCount(1)
  await expect(work.locator('.evidence')).toBeHidden()
  await work.locator('summary').click()
  await expect(work.getByText(/Found 3 purchases/)).toBeVisible()
  await expect(work.locator('.spoken-reply')).toContainText(answer)
  await expect(log).not.toContainText('A typed follow-up')
  await page.getByRole('button', { name: 'Start voice chat' }).click()
  await expect(status).toHaveText('Connected')
  await expect(page.getByRole('dialog', { name: 'Voice chat' })).toHaveCount(0)

  async function speak(call_id: string, question: string) {
    await page.evaluate(({ call_id, question }) => {
      window.channel.send(JSON.stringify({ type: 'session.input_transcript.delta', delta: question }))
      window.channel.send(JSON.stringify({ type: 'response.event', event: {
        type: 'response.output_item.done', item: {
          type: 'function_call', name: 'ask_advisor', call_id, arguments: JSON.stringify({ question }),
        },
      } }))
    }, { call_id, question })
  }
  await speak('purchase', 'Record a gas purchase')
  await expect(reply.last()).toHaveText('What was the total?')
  await speak('purchase-total', 'Thirty-five dollars')
  await expect(reply.last()).toContainText('Recorded “Voice gas” for $35')
  await expect.poll(() => page.evaluate(() => window.commands.at(-2)?.item?.output))
    .toContain('thirty-five dollars')
  await log.getByRole('link', { name: 'Voice gas', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Voice gas')
})

test('resending a typed purchase after a lost reply keeps the same turn and opens the synced purchase', async ({ page, request }) => {
  const user = await seed(page, request, profile('Typed purchase'))
  const { items } = await (await request.get('/api/v1/categories')).json() as { items: Category[] }
  const gas = items.find(row => row.name === 'Gas')!
  const question = 'Record a $35 gas purchase'
  let purchase: Purchase | undefined
  let firstTurn = ''
  await page.route('**/api/v1/advisor/ask', async route => {
    const data = route.request().postDataJSON()
    expect(data.question).toBe(question)
    expect(data.actor_id).toBe(user.id)
    if (!purchase) {
      firstTurn = data.turn_id
      expect(firstTurn).toBeTruthy()
      purchase = await command(request, 'purchase.create', {
        item: 'Typed gas', amount_minor: 3500, transaction_date: '2026-12-22', category_id: gas.id,
      }, user.id) as Purchase
      return route.abort()
    }
    expect(data.turn_id).toBe(firstTurn)
    return route.fulfill({ json: {
      answer: 'Recorded “Typed gas” for $35 on December 22, 2026 under Gas.',
      purchase_id: purchase.id, checks: ['Saved the purchase in PigPen.'],
      sources: [{ label: purchase.item, path: '/purchases?detail=' + purchase.id }],
    } })
  })
  const input = page.getByRole('textbox', { name: 'Message Sir Pennysworth' })
  await input.fill(question)
  await input.press('Enter')
  await expect(input).toHaveValue(question)
  await input.press('Enter')
  await expect(page.getByText('Recorded “Typed gas” for $35 on December 22, 2026 under Gas.')).toBeVisible()
  await page.getByRole('link', { name: 'Typed gas', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Typed gas')
})
