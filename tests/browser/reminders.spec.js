import { createServer } from 'node:http'
import { expect, test } from './fixtures.js'

/** A false Matrix and a false ntfy on one address. Matrix says no. */
async function falseReceivers() {
  const calls = []
  const web = createServer((request, answer) => {
    calls.push(`${request.method} ${request.url.split('/send/')[0]}`)
    request.resume()
    answer.writeHead(request.method === 'PUT' ? 403 : 200).end('{}')
  })
  await new Promise(resolve => web.listen(0, '127.0.0.1', resolve))
  return { calls, url: `http://127.0.0.1:${web.address().port}`, close: () => web.close() }
}

test('a Matrix room and ntfy, a test, and the reason when one does not take it', async ({ calendar, page, server }) => {
  const receivers = await falseReceivers()
  const group = name => calendar.window.locator('.part .group').filter({ has: page.getByRole('heading', { name }) })
  const turnOn = async part => {
    await part.getByRole('switch').locator('..').click()
    await expect(part.getByRole('switch')).toBeChecked()
  }
  const fill = async (field, text) => {
    await field.fill(text)
    await field.press('Enter')
  }
  await calendar.open()
  await calendar.menu('Settings')
  await calendar.button('Reminders', { exact: true }).click()
  await expect(calendar.button('Send a test'), 'nothing to test without an address').toHaveCount(0)

  const matrix = group(/Matrix/)
  await fill(matrix.getByRole('textbox').nth(0), receivers.url)
  await fill(matrix.getByRole('textbox').nth(1), '!room:example.org')
  await turnOn(matrix)
  const ntfy = group(/ntfy/)
  await fill(ntfy.getByRole('textbox').nth(0), receivers.url)
  await fill(ntfy.getByRole('textbox').nth(1), 'calendar')
  await turnOn(ntfy)
  await expect(ntfy).toContainText('only when Matrix does not take it')

  await calendar.button('Send a test').click()
  await expect(calendar.window).toContainText('on its way')
  await server.remind()
  await expect(calendar.window).toContainText('A moment ago: it does not take the token', { timeout: 9000 })
  await expect(calendar.window).toContainText(/ntfy\s*Works/)
  receivers.close()
  expect(receivers.calls).toEqual(['PUT /_matrix/client/v3/rooms/%21room%3Aexample.org', 'POST /'])
})
