import { middle } from './calendar.js'
import { test as base, expect, SUN } from './fixtures.js'

/** The page "Numbers": one sentence, the findings as cards, and the maps below them. */
class Numbers {
  constructor(page) {
    this.page = page
    this.cards = page.locator('.find')
    this.maps = page.locator('.closer')
    this.behind = page.locator('.dialog.behind')
    this.rows = page.locator('.behind-rows li')
    this.story = page.locator('.story')
    this.leaves = page.locator('.story .leaf')
  }

  card(finding) {
    return this.cards.filter({ hasText: finding.title.slice(0, 18) })
  }

  async choose(group, name) {
    await this.maps.getByRole('radiogroup', { name: group, exact: true }).getByText(name, { exact: true }).click()
  }

  async closeRows() {
    await this.page.keyboard.press('Escape')
    await expect(this.rows).toHaveCount(0)
  }

  /** "12 of 14 blocks" and "14 tasks" are both 14 things. */
  async countOfRows() {
    const foot = this.behind.locator('footer p')
    await expect(foot).toHaveText(/\d/)
    const [, all, some] = (await foot.innerText()).match(/of (\d+)|^(\d+)/)
    return Number(all ?? some)
  }

  async openStory() {
    await this.page.getByText('Your week', { exact: true }).click()
    await this.expectLeaf(1)
  }

  /** The cards of "Your week" stand beside each other. Only the one that you see can be reached. */
  async expectLeaf(number) {
    await expect(this.story.locator('.bars-of button').nth(number - 1)).toHaveAttribute('aria-current', 'step')
    await expect(this.leaves.nth(number - 1)).not.toHaveAttribute('inert')
    await expect(this.story.locator('.leaf:not([inert])')).toHaveCount(1)
    const offPlace = () =>
      this.story.locator('.track').evaluate((el, n) => Math.abs(el.scrollLeft - n * el.clientWidth), number - 1)
    await expect.poll(offPlace).toBeLessThan(2)
  }
}

const test = base.extend({
  numbers: async ({ calendar, page }, use) => {
    await page.goto('/')
    await calendar.tab('Numbers')
    await expect(page.locator('.page.numbers .say')).toBeVisible()
    await use(new Numbers(page))
  },
})

const numbersOf = server => server.api('GET', '/numbers/page')
const findingOf = async (server, rule) => (await numbersOf(server)).cards.find(card => card.rule === rule)
const everything = server => server.blocks(undefined, '2026-12-01', '2027-02-01')

test.describe('the page Numbers', { tag: '@everywhere' }, () => {
  test('one sentence, the day and a finding are on the first screen', async ({ numbers, page, server }) => {
    const { day } = await numbersOf(server)
    const sentence = page.locator('.today .say')
    await expect(sentence).toContainText(day.done ? `${day.done} of ${day.all} done` : `${day.all} things today`)
    await expect(sentence).toContainText(day.next.title)
    await expect(numbers.cards).toHaveCount(3)
    const title = await numbers.cards.first().getByRole('heading', { level: 4 }).boundingBox()
    const bar = await page
      .locator('.tabs.low')
      .boundingBox({ timeout: 100 })
      .catch(() => null)
    expect(title.y + title.height).toBeLessThan(bar?.y ?? page.viewportSize().height)
  })

  test('the day line: a name is whole or not there, and each block has its name for a reader', async ({
    calendar,
    numbers,
    page,
    isMobile,
  }) => {
    const blocks = page.locator('.dayline .plan button')
    const names = await blocks.evaluateAll(all =>
      all.map(block => {
        const name = block.firstChild
        const { visibility, display, opacity } = getComputedStyle(name)
        return {
          label: block.getAttribute('aria-label'),
          title: block.title,
          fits: block.dataset.name,
          seen: visibility !== 'hidden' && display !== 'none' && Number(opacity) > 0,
          cut: name.scrollWidth > name.clientWidth,
        }
      }),
    )
    expect(names.length).toBeGreaterThanOrEqual(3)
    for (const { label, title } of names) expect(label && title).toBeTruthy()
    const seen = names.filter(name => name.seen)
    expect(seen.filter(name => name.cut || name.fits !== 'fits')).toEqual([])
    if (!isMobile) expect(seen).not.toEqual([])

    const [title] = names[0].title.split(',')
    await blocks.first().click()
    await expect(calendar.window).toHaveAccessibleName(title)
  })

  test('each number of the sentence and of the week opens what is behind it', async ({ numbers, page, server }) => {
    const { day, usual } = await numbersOf(server)
    await page.locator('.say button').first().click()
    await expect(numbers.rows.first()).toBeVisible()
    expect(await numbers.rows.count()).toBeGreaterThanOrEqual(day.all)
    await numbers.closeRows()

    for (const [position, kind] of ['focus', 'tasks', 'habits'].entries()) {
      await page.locator('.usual button').nth(position).click()
      const count = await numbers.countOfRows()
      if (kind === 'focus') expect(count).toBeGreaterThan(0)
      else expect(count, kind).toBe(usual[kind].now)
      await numbers.closeRows()
    }
  })

  test('a finding that asks first: a proposal, and nothing moves before a yes', async ({
    calendar,
    numbers,
    server,
  }) => {
    const card = numbers.card(await findingOf(server, 'habit'))
    const before = await everything(server)
    await expect(card).toContainText('asks first')
    await card.locator('footer button').first().click()
    const yes = calendar.proposal.locator('footer .main')
    await expect(yes).toBeVisible()
    expect(await everything(server)).toEqual(before)
    await yes.click()
    await calendar.expectMessage('on the calendar')
    expect(await everything(server)).not.toEqual(before)
  })

  test('a refused proposal takes its card away for four weeks', async ({ calendar, numbers, server }) => {
    const finding = await findingOf(server, 'habit')
    await numbers.card(finding).locator('footer button').first().click()
    await calendar.proposal.locator('footer .line').click()
    await calendar.expectMessage('Refused')
    await calendar.tab('Numbers')
    await expect(numbers.cards.first()).toBeVisible()
    await expect(numbers.card(finding)).toHaveCount(0)
    expect((await numbersOf(server)).cards.map(card => card.id)).not.toContain(finding.id)
  })

  test('a finding that sets the usual length: one press, and undo takes it back', async ({
    calendar,
    numbers,
    server,
  }) => {
    const finding = await findingOf(server, 'real')
    const lengths = async () => Object.values((await server.state()).settings.lengths)
    expect(finding.act.asks).toBeFalsy()
    await numbers.card(finding).locator('footer button').first().click()
    await calendar.expectMessage('45 min')
    expect(await lengths()).toEqual([45])
    await calendar.undo()
    await expect.poll(lengths).toEqual([])
  })

  test('hide a finding, show it again, hide it: then another one comes', async ({
    calendar,
    numbers,
    page,
    server,
  }) => {
    const { cards: before } = await numbersOf(server)
    const [finding] = before
    const hide = async () => {
      await numbers.card(finding).locator('footer .menu > button').click()
      await page.getByRole('menuitem', { name: 'Hide it for four weeks' }).click()
      await expect(page.getByText('This stays away for four weeks.')).toBeVisible()
    }
    await hide()
    await calendar.button('Show it again').click()
    await expect(numbers.card(finding)).toBeVisible()
    const ids = cards => cards.map(card => card.id)
    expect(ids((await numbersOf(server)).cards)).toEqual(ids(before))

    await hide()
    await page.reload()
    await calendar.tab('Numbers')
    await expect(numbers.cards).toHaveCount(3)
    await expect(numbers.card(finding)).toHaveCount(0)
    expect(ids((await numbersOf(server)).cards)).not.toContain(finding.id)
  })

  test('behind each finding: the values of its chart as a table, and its cases', async ({ numbers, page, server }) => {
    for (const finding of (await numbersOf(server)).cards) {
      const card = numbers.card(finding)
      const picture = await card.getByRole('img').first().getAttribute('aria-label')
      expect(picture.length, `${finding.rule}: the picture has a name`).toBeGreaterThan(12)
      await card.locator('.from').click()
      await expect(numbers.rows.first()).toBeVisible()
      const table = await page
        .locator('.dialog table tr')
        .evaluateAll(rows => rows.map(row => [...row.children].map(cell => cell.innerText.trim())))
      expect(table.length, finding.rule).toBeGreaterThanOrEqual(2)
      expect(table.filter(([name, value]) => !name || !value)).toEqual([])
      for (const [name] of table.slice(0, 2)) expect(picture, finding.rule).toContain(name)
      await numbers.closeRows()
    }
  })

  test('the map of hours: the arrow keys, Enter, and one stop of Tab', async ({ numbers, page, isMobile }) => {
    await numbers.choose('What', 'Tasks')
    const cell = page.locator('.hours button[tabindex="0"]')
    await expect(cell).toHaveCount(1)
    await cell.focus()
    const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'))
    const first = await focused()
    const [day, hours] = first.split(', ')
    await page.keyboard.press(isMobile ? 'ArrowRight' : 'ArrowDown')
    const [nextDay, nextHours] = (await focused()).split(', ')
    expect(nextDay).not.toBe(day)
    expect(nextHours.split(':')[0]).toBe(hours.split(':')[0])
    await page.keyboard.press(isMobile ? 'ArrowLeft' : 'ArrowUp')
    expect(await focused()).toBe(first)
    await expect(numbers.maps.locator('.readout')).toHaveText(new RegExp(`^${day}`))

    await page.keyboard.press('Enter')
    await expect(numbers.rows.first()).toBeVisible()
    const inCell = Number(first.match(/(\d+) tasks?$/)[1])
    expect(await numbers.countOfRows(), 'the cell and the list say the same').toBe(inCell)
    await numbers.closeRows()
    await expect(page.locator('.hours button:focus'), 'the focus comes back to the map').toHaveCount(1)
  })

  test('the time of each week: another week, and what is behind one line', async ({ numbers }) => {
    await numbers.choose('Which map', 'Time')
    const weeks = numbers.maps.locator('.stack').getByRole('radio')
    const split = numbers.maps.locator('.split')
    await expect(numbers.maps.locator('.stack [role=radio][aria-checked=true]')).toHaveCount(1)
    const before = await split.innerText()
    await weeks.nth(5).click()
    await expect(weeks.nth(5)).toBeChecked()
    await expect(split).not.toHaveText(before, { useInnerText: true })
    for (const by of ['Habits', 'Places', 'Lists']) {
      await numbers.choose('By', by)
      await expect(split.getByRole('listitem').first(), by).toBeVisible()
    }
    await split.getByRole('listitem').first().getByRole('button').click()
    await expect(numbers.rows.first()).toBeVisible()
  })

  test('the year: arrow keys, and Enter opens the day in the calendar', async ({ calendar, numbers, page }) => {
    await numbers.choose('Which map', 'Year')
    await page.locator('.squares .is-today').focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.locator('.squares button:focus')).toHaveAttribute('aria-label', /17 Dec/)
    await expect(page.locator('.squares button[tabindex="0"]')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(calendar.dayHead('2026-12-17')).toBeVisible()
  })

  test('each map as a table with the same values', async ({ calendar, numbers }) => {
    for (const map of ['Hours', 'Time', 'Year']) {
      await numbers.choose('Which map', map)
      const table = numbers.maps.getByRole('table')
      await expect(table, 'no table without a wish').toHaveCount(0)
      await calendar.button('As a table').click()
      await expect(table.locator('caption')).not.toBeEmpty()
      expect(await table.locator('thead th[scope=col]').count(), map).toBeGreaterThan(3)
      expect(await table.locator('tbody th[scope=row]').count(), map).toBeGreaterThan(8)
      expect(await table.locator('td').filter({ hasText: /\d/ }).count(), map).toBeGreaterThan(8)
    }
  })

  test('one list only: the map takes its colour and its numbers', async ({ numbers, page }) => {
    const filled = page.locator('.hours button:not(.v0)')
    const before = await filled.count()
    const list = numbers.maps.locator('.only .chip').nth(1)
    await list.click()
    await expect(list).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => filled.count()).toBeLessThan(before)
    await expect(numbers.maps).toHaveClass(/c-(?!own)/)
  })

  test('no button and no picture without a name, and no level of a title is left out', async ({ numbers, page }) => {
    for (const map of ['Hours', 'Time', 'Year']) {
      await numbers.choose('Which map', map)
      const nameless = await page
        .locator('.page.numbers :is(button, svg[role=img], [role=group], [role=radiogroup])')
        .evaluateAll(all =>
          all.filter(el => !el.innerText?.trim() && !el.ariaLabel && !el.title).map(el => el.outerHTML),
        )
      expect(nameless, map).toEqual([])
    }
    const levels = await page
      .locator('.page.numbers :is(h2, h3, h4)')
      .evaluateAll(all => all.map(title => Number(title.tagName[1])))
    expect(levels.filter((level, n) => n > 0 && level > levels[n - 1] + 1)).toEqual([])
  })

  test('"Your week": five cards, with the buttons and the keys', async ({ calendar, numbers, page }) => {
    await numbers.openStory()
    await expect(numbers.leaves).toHaveCount(5)
    await calendar.button('Next', { exact: true }).click()
    await numbers.expectLeaf(2)
    await page.keyboard.press('ArrowRight')
    await numbers.expectLeaf(3)
    await page.keyboard.press('ArrowLeft')
    await numbers.expectLeaf(2)
    await numbers.story.getByRole('button', { name: 'Back', exact: true }).click()
    await numbers.expectLeaf(1)
    await calendar.button('The week before').click()
    await expect(numbers.story).toHaveAttribute('aria-label', /7 Dec/)
    await page.keyboard.press('Escape')
    await expect(numbers.story).toHaveCount(0)
  })

  test('"Your week": the answer becomes a task, and the next look back shows it', async ({
    calendar,
    numbers,
    server,
  }) => {
    await numbers.openStory()
    await numbers.story.locator('.bars-of button').nth(4).click()
    await numbers.expectLeaf(5)
    for (const button of await numbers.story.locator('.with button').all()) {
      await expect(button, 'no answer, no button').toBeDisabled()
    }
    await numbers.story.getByRole('textbox').fill('Leave Friday afternoon empty')
    await calendar.button('Make it a task').click()
    await calendar.expectMessage('A new task')
    const { wrote } = await server.api('GET', `/numbers/week?day=${SUN}`)
    expect(wrote.text).toBe('Leave Friday afternoon empty')
  })

  test('"Your week": the answer is still there after the window was closed', async ({ calendar, numbers, page }) => {
    const answer = numbers.story.getByRole('textbox')
    await numbers.openStory()
    await numbers.story.locator('.bars-of button').nth(4).click()
    await numbers.expectLeaf(5)
    await answer.fill('Leave Friday afternoon empty')
    await page.keyboard.press('Escape')
    await expect(numbers.story).toHaveCount(0)
    await numbers.openStory()
    await numbers.story.locator('.bars-of button').nth(4).click()
    await expect(answer).toHaveValue('Leave Friday afternoon empty')
    await calendar.button('Keep it as a note').click()
    await calendar.expectMessage('Kept as a note')
    await numbers.openStory()
    await numbers.story.locator('.bars-of button').nth(4).click()
    await expect(answer).toHaveValue('')
  })

  test.describe('on Sunday evening', () => {
    test.use({ now: `${SUN}T18:10` })

    test('the look back stands above the day, until it was seen', async ({ calendar, numbers, page }) => {
      const ready = page.locator('.ready:not(.calm)')
      expect((await ready.boundingBox()).y).toBeLessThan((await page.locator('.today').boundingBox()).y)
      await ready.click()
      await numbers.expectLeaf(1)
      await page.keyboard.press('Escape')
      await page.reload()
      await calendar.tab('Numbers')
      await expect(numbers.cards.first()).toBeVisible()
      await expect(ready).toHaveCount(0)
    })
  })

  test.describe('with less motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } })

    test('nothing moves when the system asks for it', async ({ numbers, page }) => {
      await expect(numbers.cards.first()).toBeVisible()
      const moving = await page.evaluate(() =>
        document
          .getAnimations()
          .filter(({ effect }) => effect.getComputedTiming().duration > 20 && effect.target?.closest('.wd'))
          .map(animation => animation.animationName || animation.transitionProperty),
      )
      expect(moving).toEqual([])
    })
  })

  test.describe('without data', () => {
    test.use({ sample: false })

    test('the page is friendly and says what comes', async ({ numbers, page }) => {
      const whole = page.locator('.page.numbers')
      await expect(whole).toContainText('Nothing is planned for today')
      await expect(whole).toContainText(/After \d+ .* you see/)
      await expect(whole).not.toContainText(/NaN|undefined|null|Infinity/)
      await expect(numbers.maps, 'no empty map').toHaveCount(0)
      await expect(page.getByRole('group', { name: 'The day from morning to night' }), 'no empty line').toHaveCount(0)
    })
  })
})

test('a finger moves the cards of "Your week"', { tag: '@phone' }, async ({ browserName, calendar, numbers }) => {
  test.skip(browserName === 'webkit', 'Playwright has no real touches in WebKit: events of a test do not scroll')
  await numbers.openStory()
  const card = middle(await numbers.leaves.first().boundingBox())
  const from = { x: card.x + 135, y: card.y }
  await calendar.finger.down(from)
  await calendar.finger.move(from, { x: from.x - 264, y: from.y })
  await calendar.finger.up()
  await numbers.expectLeaf(2)
})
