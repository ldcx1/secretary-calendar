import { existsSync, globSync, readFileSync } from 'node:fs'
import path from 'node:path'
import * as links from '../../website/links.js'
import { commandsWith, fundingWith, isUpToDate, readmeWith } from '../../website/readme.js'
import { fill, valuesOf } from '../../website/values.js'
import { expect, test } from './fixtures.js'

// The links that the owner writes into website/links.js.

const NONE = { repository: '', coffee: '', address: '' }
const ALL = { repository: 'somebody/calendar', coffee: 'somebody', address: 'https://calendar.example.org' }
const ROOT = path.join(import.meta.dirname, '../..')
const read = file => readFileSync(path.join(ROOT, file), 'utf8')
const PAGE = read('website/pages/index.html')
const README = read('README.md')

const pageWith = links => fill(PAGE, { ...valuesOf(links), megabytes: 6 })

test('a link without a value is not there', () => {
  const page = pageWith(NONE)
  expect(page).not.toContain('coffee')
  expect(page).not.toContain('href=""')
  expect(page).not.toContain('github.com')
  expect(page).not.toContain('og:image')
  expect(readmeWith(NONE, README)).not.toMatch(/buy me one\]|Try it in your browser/)
  expect(fundingWith(NONE)).not.toContain('buy_me_a_coffee')
})

test('each value is in the page, in the README and in the file for "Sponsor"', () => {
  const page = pageWith(ALL)
  expect(page).toContain('href="https://buymeacoffee.com/somebody"')
  expect(page).toContain('href="https://github.com/somebody/calendar"')
  expect(page).toContain('hermes plugins install https://github.com/somebody/calendar <i>--enable</i>')
  expect(page).toContain('content="https://calendar.example.org/pictures/preview-light.png"')
  const readme = readmeWith(ALL, README)
  expect(readme).toContain('](https://calendar.example.org/demo/)')
  expect(readme).toContain('](https://buymeacoffee.com/somebody)')
  expect(readmeWith(NONE, readme), 'the marks are still there').toBe(readmeWith(NONE, README))
  expect(fundingWith(ALL)).toContain('\nbuy_me_a_coffee: somebody\n')
})

test('each command that fetches the code has its address', () => {
  const agents = read('docs/agents.md')
  const written = readmeWith(ALL, README)
  expect(written).toContain('\nhermes plugins install https://github.com/somebody/calendar --enable\n')
  expect(written).toContain('\ngit clone https://github.com/somebody/calendar calendar\n')
  expect(commandsWith(ALL, agents)).toContain('plugins install https://github.com/somebody/calendar --enable\n')
  for (const text of [written, commandsWith(ALL, agents)]) {
    expect(text).not.toContain('<address of this repository>')
  }
  const other = { ...ALL, repository: 'other/name' }
  expect(readmeWith(other, written), 'a new address takes the place of the old one').toBe(readmeWith(other, README))
})

test('a page with all links has each button in the middle', async ({ page, site }) => {
  await page.route(site.url, route => route.fulfill({ contentType: 'text/html', body: pageWith(ALL) }))
  await page.goto('')
  const rows = page.locator('.ways')
  await expect(rows).toHaveCount(3)
  const middles = await rows.evaluateAll(all =>
    all.map(({ firstElementChild: first, lastElementChild: last }) =>
      Math.round((first.getBoundingClientRect().left + last.getBoundingClientRect().right) / 2),
    ),
  )
  const middle = await page.evaluate(() => document.documentElement.clientWidth / 2)
  expect(middles).toEqual([middle, middle, middle])
})

test('the address comes from GitHub when the website has no host name of its own', () => {
  const site = links => valuesOf({ ...NONE, ...links }).site
  expect(site({ repository: 'somebody/calendar' })).toBe('https://somebody.github.io/calendar/')
  expect(site({ repository: 'somebody/somebody.github.io' })).toBe('https://somebody.github.io/')
  expect(valuesOf(NONE, 'https://somebody.github.io/calendar').base).toBe('/calendar/')
})

test('README.md, docs/agents.md and FUNDING.yml have the links of today', () => {
  expect(isUpToDate(), 'run website/build.sh and commit the files').toBe(true)
})

test('the page shows the links that have a value', async ({ page }) => {
  await page.goto('')
  await expect(page.getByRole('link', { name: 'Buy me a coffee' })).toHaveCount(links.coffee ? 1 : 0)
  await expect(page.getByRole('link', { name: 'The code on GitHub' })).toHaveCount(links.repository ? 1 : 0)
})

test('each link of the README and of docs/ leads to a file', () => {
  const files = ['README.md', 'SECURITY.md', ...globSync('docs/*.md', { cwd: ROOT })]
  const targets = files.flatMap(file =>
    [...read(file).matchAll(/\]\(([^)#]+)|(?:src|srcset)="([^"]+)"/g)]
      .map(([, link, picture]) => link || picture)
      .filter(target => !target.startsWith('http'))
      .map(target => path.join(path.dirname(file), target)),
  )
  expect(targets.length).toBeGreaterThan(10)
  expect(targets.filter(target => !existsSync(path.join(ROOT, target)))).toEqual([])
})
