import { request } from '@playwright/test'
import { API, expect, test } from './fixtures.js'

const READ =
  '/start /range?from=2026-12-21&to=2026-12-28 /feed /changes /google /special /proposals /habits /bin /reminders'

const ADDRESSES = {
  GET: [...READ.split(' '), '/numbers/page'],
  POST: ['/google', '/item', '/import/run', '/undo', '/bin', '/talk/drop', '/reminders'],
  PATCH: ['/item/x'],
  PUT: ['/settings', '/feed', '/talk'],
}

const WITHOUT_LOGIN = {
  'no login': {},
  'a wrong cookie': { Cookie: 'hermes_session_at=x' },
  'a wrong token': { Authorization: 'Bearer x' },
}

for (const [name, headers] of Object.entries(WITHOUT_LOGIN)) {
  test(`${name}: no address answers`, async ({ baseURL }) => {
    const storageState = { cookies: [], origins: [] }
    const stranger = await request.newContext({ baseURL, storageState, extraHTTPHeaders: headers })
    for (const [method, paths] of Object.entries(ADDRESSES)) {
      for (const path of paths) {
        const answer = await stranger.fetch(API + path, { method, data: method === 'GET' ? undefined : {} })
        expect(answer.status(), `${method} ${path}`).toBe(401)
      }
    }
    await stranger.dispose()
  })
}

test('a page of another site cannot write, also when you are signed in', async ({ backend, baseURL, context }) => {
  const own = new URL(baseURL).origin
  const other = 'https://evil.example'
  const status = async (headers, data = '{"title": "From another site"}') => {
    const options = { data, headers: { 'Content-Type': 'application/json', ...headers } }
    return (await context.request.post(`${API}/item`, options)).status()
  }
  const refused = {
    'another site': { Origin: other, 'Sec-Fetch-Site': 'cross-site' },
    'a sister site': { Origin: other, 'Sec-Fetch-Site': 'same-site' },
    'an old browser on another site': { Origin: other },
    'a form': { Origin: own, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'text/plain' },
  }
  for (const [name, headers] of Object.entries(refused)) {
    const code = await status(headers)
    expect(code >= 400 && code < 500, `${name}: ${code}`).toBe(true)
  }
  const ours = { Origin: own, 'Sec-Fetch-Site': 'same-origin' }
  expect(await status(ours, '{"title": "From our page"}')).toBe(200)
  expect(await backend.task('From another site')).toBeUndefined()
  expect(await backend.task('From our page')).toBeTruthy()
})

test('a body of 26 MB is refused', async ({ backend, baseURL, context }) => {
  const title = 'x'.repeat(26_000_000)
  const headers = { Origin: new URL(baseURL).origin, 'Sec-Fetch-Site': 'same-origin' }
  const answer = await context.request.post(`${API}/item`, { data: { title }, headers }).catch(() => null)
  expect(answer?.status() ?? 413).toBe(413)
  const { tasks } = await backend.call('POST', '/tasks', { query: { text: title.slice(0, 50) } })
  expect(tasks).toEqual([])
})

test('the secret of the feed is long, and only at its own address', async ({ backend }) => {
  await backend.call('PUT', '/feed', { on: true })
  const { secret } = await backend.call('GET', '/feed')
  expect(secret.length).toBeGreaterThanOrEqual(40)
  expect(JSON.stringify(await backend.call('GET', '/start'))).not.toContain(secret)
  await backend.call('PUT', '/feed', { on: false })
})
