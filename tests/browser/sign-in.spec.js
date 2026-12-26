import { Calendar } from './calendar.js'
import { expect, test } from './fixtures.js'

const PASSWORD = 'a long password'

const signIn = async (page, password) => {
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const openMenu = calendar => calendar.button('More', { exact: true }).click()

const signOut = async calendar => {
  await openMenu(calendar)
  await calendar.page.getByRole('menuitem', { name: 'Sign out' }).click()
}

const keysOfCalendar = page =>
  page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('secretary-calendar.')))

test.describe('with a password', () => {
  test.use({ password: PASSWORD })

  test('sign in, sign out, and nothing of you stays in this browser @phone', async ({ calendar, page, problems }) => {
    problems.expectRefusal(401)
    problems.expectRefusal(403)
    await page.goto('/')
    await signIn(page, 'not this one')
    await expect(page.getByRole('alert')).toHaveText('wrong password')
    await signIn(page, PASSWORD)
    await expect(calendar.grid).toBeVisible()
    await page.evaluate(() => localStorage.setItem('secretary-calendar.words', '"half a task"'))

    await signOut(calendar)
    await expect(page.getByLabel('Password')).toBeVisible()
    await expect(calendar.grid).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('secretary-calendar.words'))).toBeNull()

    await page.reload()
    await expect(page.getByLabel('Password')).toBeVisible()
  })

  test('the session ends while a form is open: after the sign-in its words are there again', async ({
    calendar,
    context,
    page,
    problems,
    server,
  }) => {
    problems.expectRefusal(401)
    await page.goto('/')
    await signIn(page, PASSWORD)
    await calendar.settled()
    await calendar.write('Order the frames again tomorrow 16:00')
    await context.clearCookies()
    await calendar.add()
    await signIn(page, PASSWORD)
    await expect(calendar.title).toHaveValue('Order the frames again tomorrow 16:00')
    await calendar.add()
    await calendar.expectMessage('Added: Order the frames again')
    await expect.poll(() => page.evaluate(() => localStorage.getItem('secretary-calendar.unsaved'))).toBe('null')
  })

  test('"Sign out" asks first when a form is not saved, also when it is in another tab', async ({
    calendar,
    context,
    page,
    problems,
  }) => {
    problems.expectRefusal(401)
    await page.goto('/')
    await signIn(page, PASSWORD)
    await calendar.settled()
    await calendar.write('Buy a gift for Mira')

    const other = new Calendar(await context.newPage(), {})
    await other.open()
    await signOut(other)
    await expect(other.window).toContainText('A form in this browser is not saved')
    await other.button('Cancel').click()
    await other.expectClosed()
    await expect(calendar.title).toHaveValue('Buy a gift for Mira')

    await signOut(other)
    await other.window.getByRole('button', { name: 'Sign out' }).click()
    for (const tab of [other.page, page]) {
      await expect(tab.getByLabel('Password')).toBeVisible()
    }
    expect(await keysOfCalendar(page)).toEqual([])
  })

  test('a form in this tab asks before the menu opens', async ({ calendar, page, problems }) => {
    problems.expectRefusal(401)
    await page.goto('/')
    await signIn(page, PASSWORD)
    await calendar.settled()
    await calendar.write('Buy a gift for Mira')
    const more = await calendar.button('More', { exact: true }).boundingBox()
    await page.mouse.click(more.x + 5, more.y + 5)
    await expect(calendar.window).toContainText('Throw away what you wrote?')
    await calendar.window.getByRole('button', { name: 'Throw away' }).click()
    await calendar.expectClosed()
    await signOut(calendar)
    await expect(page.getByLabel('Password')).toBeVisible()
    expect(await keysOfCalendar(page)).toEqual([])
  })

  test('without a connection you stay signed in, and the page says so', async ({
    calendar,
    context,
    page,
    problems,
  }) => {
    problems.expectRefusal(401)
    await page.goto('/')
    await signIn(page, PASSWORD)
    await expect(calendar.grid).toBeVisible()
    problems.expectNoConnection()
    await openMenu(calendar)
    await context.setOffline(true)
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await calendar.expectMessage('No connection to the calendar.')
    await expect(calendar.grid).toBeVisible()
  })
})

test('without a password there is no "Sign out"', async ({ calendar, page }) => {
  await calendar.open()
  await openMenu(calendar)
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toHaveCount(0)
})
