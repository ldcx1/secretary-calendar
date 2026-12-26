// Write the links of links.js into the files that GitHub shows: README.md, between its marks and in the commands that fetch
// the code, docs/agents.md, and .github/FUNDING.yml, which makes the button "Sponsor" on the page of the code.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as links from './links.js'
import { valuesOf } from './values.js'

const REPOSITORY = path.join(import.meta.dirname, '..')
const COMMAND = /^(hermes .*plugins install |git clone )(?:<[^>]*>|\S+)( --enable| calendar)$/gm
const PART = /(<!-- (links|coffee) of website\/links\.js -->\n)[^]*?(<!-- end -->)/g

const linksOf = ({ site }) => (site ? `[**Try it in your browser**](${site}demo/) · [Website](${site})\n` : '')

const coffeeOf = ({ coffee }) =>
  coffee ? `The calendar is free. Coffee isn’t: if it finds you a free hour, you can [buy me one](${coffee}).\n` : ''

const PARTS = { links: linksOf, coffee: coffeeOf }

/** The commands that fetch the code, with its address. */
export const commandsWith = (links, text) =>
  text.replace(COMMAND, (_, start, end) => start + (valuesOf(links).code || '<address of this repository>') + end)

/** A link without a value is not there. */
export const readmeWith = (links, readme) =>
  commandsWith(links, readme).replace(PART, (_, start, part, end) => start + PARTS[part](valuesOf(links)) + end)

export const fundingWith = ({ coffee }) =>
  `# website/build.sh writes this file from website/links.js.\n${coffee ? `buy_me_a_coffee: ${coffee}\n` : ''}`

const FILES = Object.entries({
  'README.md': readmeWith,
  'docs/agents.md': commandsWith,
  '.github/FUNDING.yml': fundingWith,
}).map(([name, textWith]) => ({ file: path.join(REPOSITORY, name), textWith }))

const today = ({ file, textWith }) => textWith(links, readFileSync(file, 'utf8'))

export const isUpToDate = () => FILES.every(one => today(one) === readFileSync(one.file, 'utf8'))

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  FILES.forEach(one => writeFileSync(one.file, today(one)))
}
