import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from './fixtures.js'

async function openTheFeed(calendar) {
  await calendar.open()
  await calendar.menu('Settings')
  await calendar.button('Feed and layers').click()
}

test('switch the feed on, take a new address, switch it off: only the last address answers', async ({
  calendar,
  page,
  server,
}) => {
  const code = calendar.window.locator('code')
  const read = async address => {
    const answer = await page.request.get(address)
    return { status: answer.status(), text: await answer.text() }
  }
  await openTheFeed(calendar)
  await calendar.button('Make a secret address').click()
  const first = await code.textContent()
  expect(first, 'another calendar app needs the whole address').toContain(`${server.url}/feed/`)
  const calendarFile = await read(first)
  expect(calendarFile.status).toBe(200)
  expect(calendarFile.text).toContain('SUMMARY:Dentist')

  await calendar.button('New address').click()
  await expect(code).not.toHaveText(first)
  const second = await code.textContent()
  expect((await read(first)).status).toBe(404)
  expect((await read(second)).status).toBe(200)

  await calendar.button('Switch off').click()
  await expect(calendar.button('Make a secret address')).toBeVisible()
  expect((await read(second)).status).toBe(404)
})

test('"Copy" says "Copied" only when the browser did it', async ({ calendar, page, problems, server }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException('No permission', 'NotAllowedError'))
  })
  await server.api('PUT', '/feed', { on: true })
  await openTheFeed(calendar)
  await calendar.button('Copy', { exact: true }).click()
  await expect(calendar.messages.locator('p')).toBeVisible()
  await expect(calendar.messages).toContainText('Mark the text and copy it by hand')
  await expect(calendar.messages).not.toContainText('Copied')
})

test('a layer that cannot be read says so', async ({ calendar, server }) => {
  await mkdir(path.join(server.folder, 'layers'))
  await writeFile(path.join(server.folder, 'layers/fairs.json'), 'no list of dates')
  await openTheFeed(calendar)
  await expect(calendar.window).toContainText('A problem with a layer. fairs.json: JSONDecodeError')
})

test('the form of a layer has room for its words, also on a phone', { tag: '@phone' }, async ({ calendar }) => {
  const LEAST = 120 // pixels: about 12 letters
  const widthOf = async field => (await field.boundingBox()).width
  await calendar.open()
  await calendar.settings('Feed and layers')
  const address = calendar.window.getByLabel('Address', { exact: true })
  await address.fill('https://example.org/fairs.ics')
  await expect(calendar.window.getByText('This address is in my own network')).toBeVisible()
  expect(await widthOf(calendar.window.getByLabel('Name', { exact: true }))).toBeGreaterThan(LEAST)
  expect(await widthOf(address)).toBeGreaterThan(LEAST)
  await expect(address).toHaveCSS('text-align', 'start')
})

test.describe('the person says where the feed server answers', () => {
  test.use({ feedAddress: 'https://calendar.example.org/' })

  test('the page has the whole address to copy', { tag: '@phone' }, async ({ calendar, server }) => {
    await server.api('PUT', '/feed', { on: true })
    await calendar.open()
    await calendar.settings('Feed and layers')
    await expect(calendar.window.locator('code')).toHaveText(/^https:\/\/calendar\.example\.org\/feed\/[\w-]+\.ics$/)
  })
})

test.describe('the person gives an address that is none', () => {
  test.use({ feedAddress: 'calendar.example.org' })

  test('the page says it, and shows the address that it knows', async ({ calendar, server }) => {
    await server.api('PUT', '/feed', { on: true })
    await openTheFeed(calendar)
    await expect(calendar.window).toContainText('CALENDAR_FEED_ADDRESS cannot be used: an address must start with http')
    await expect(calendar.window.locator('code')).toContainText(`${server.url}/feed/`)
  })
})

test('the settings say which places stand in the feed', async ({ calendar, page, server }) => {
  const { secret } = await server.api('PUT', '/feed', { on: true })
  const placesIn = async () => {
    const answer = await page.request.get(`${server.url}/feed/${secret}.ics`)
    return (await answer.text()).split('CATEGORIES:PLACE').length - 1
  }
  const special = await placesIn()
  expect(special, 'the trip of the sample').toBeGreaterThan(0)
  await openTheFeed(calendar)
  const which = calendar.window.getByRole('combobox', { name: 'Your places in it' })
  await which.selectOption({ label: 'Each day' })
  await expect.poll(placesIn).toBeGreaterThan(special)
  await which.selectOption({ label: 'No' })
  await expect.poll(placesIn).toBe(0)
})
