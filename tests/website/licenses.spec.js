import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from './fixtures.js'

// The page "Software of others". The licenses want that a reader finds the source, and that some texts stay with each copy.

const ROOT = path.join(import.meta.dirname, '../..')
const read = file => readFileSync(path.join(ROOT, file), 'utf8')

test('the page with the software of others has each license, and the way to each source', async ({ request }) => {
  const page = await (await request.get('licenses.txt')).text()
  const { version } = JSON.parse(read('website/node_modules/pyodide/package.json'))
  expect(page).toContain(`https://github.com/pyodide/pyodide/releases/tag/${version}\n`)
  expect(page, 'a mark without a value').not.toContain('{{')
  expect(page).toContain('PYTHON SOFTWARE FOUNDATION LICENSE VERSION 2')
  expect(page).toContain(read('THIRD_PARTY.txt'))
})
