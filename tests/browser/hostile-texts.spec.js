import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, TODAY } from './fixtures.js'

const EVIL = '<img src=x onerror="window.wasRun=1"><a href="javascript:window.wasRun=1">open</a>'
const MADE_BY_A_TEXT = 'img[src="x"], a[href^="javascript"]'

/** One text in all places that take a text from a person, an agent, a file or another server. */
async function writeEverywhere(server) {
  const rowOf = async (table, row) => (await server.api('PUT', `/simple/${table}`, row)).row
  const simple = async (table, row) => (await rowOf(table, row)).id
  const { id: list, name: nameOfList } = await rowOf('list', { name: `List ${EVIL}`, color: 'red' })
  const place = await simple('place', { name: `P ${EVIL}`, color: 'red' })
  await simple('section', { name: `Section ${EVIL}`, list_id: list })
  await simple('folder', { name: `Folder ${EVIL}` })
  const task = await server.add(`Task ${EVIL}`, {
    list_id: list,
    place_id: place,
    note: EVIL,
    tags: [EVIL],
    checklist: [{ text: `Step ${EVIL}` }],
    start: `${TODAY}T16:00`,
  })
  await server.add(`Subtask ${EVIL}`, { parent_id: task, list_id: list })
  await server.add(`Birthday ${EVIL}`, {
    kind: 'special',
    note: EVIL,
    special: { type: 'birthday', month: 12, day: 24 },
  })
  await server.api('PUT', '/habit', { name: `Habit ${EVIL}`, since: TODAY })
  await mkdir(path.join(server.folder, 'layers'))
  const dates = [{ date: TODAY, title: `Layer ${EVIL}` }]
  await writeFile(path.join(server.folder, 'layers/one.json'), JSON.stringify({ name: EVIL, dates }))
  const item = { title: `New ${EVIL}`, note: EVIL, parent_id: task, list: nameOfList, checklist: [{ text: EVIL }] }
  const changes = [
    { do: 'add', item, why: EVIL },
    { do: 'edit', owner: `item:${task}`, set: { title: `Other ${EVIL}`, tags: [`b ${EVIL}`], steps: [EVIL] } },
  ]
  expect(server.agent('calendar_change', { title: EVIL, changes }).proposal).toBeTruthy()
}

test('no text from outside makes a picture, a link or a program', async ({ calendar, page, server }) => {
  await writeEverywhere(server)
  await calendar.open()
  const isOnlyText = async words => {
    await expect(page.locator('.wd')).toContainText(`${words} <img src=x`)
    await expect(page.locator(MADE_BY_A_TEXT)).toHaveCount(0)
  }
  await isOnlyText('Task')
  await isOnlyText('Layer')
  for (const key of ['1', '3', '4', '5']) {
    await page.keyboard.press(key)
    await expect(page.locator(MADE_BY_A_TEXT)).toHaveCount(0)
  }
  await isOnlyText('Birthday')
  await calendar.panel.getByRole('button', { name: /waits? for you/ }).click()
  await isOnlyText('New')
  await calendar.button('Close. The proposal waits').click()
  for (const [name, words] of [
    ['Tasks', 'Task'],
    ['Habits', 'Habit'],
  ]) {
    await calendar.tab(name)
    await isOnlyText(words)
  }
  await calendar.tab('Numbers')
  await expect(page.locator(MADE_BY_A_TEXT)).toHaveCount(0)
  expect(await page.evaluate(() => window.wasRun)).toBeUndefined()
})
