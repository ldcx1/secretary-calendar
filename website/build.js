// Build the website into out/: one folder with files, for each web server. It takes the calendar from ../core and from
// ../web/dist, so build that page first. build.sh does both, in a container.
//
//   node build.js [the address where it will be]
import { createHash } from 'node:crypto'
import { cpSync, globSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import * as links from './links.js'
import { pack } from './pack.js'
import { withPictures } from './pictures.js'
import { fill, valuesOf } from './values.js'

const HERE = import.meta.dirname
const REPOSITORY = path.join(HERE, '..')
const OUT = path.join(HERE, 'out')
const CALENDAR = path.join(REPOSITORY, 'web/dist')
const PYODIDE = path.join(HERE, 'node_modules/pyodide')
const PAGES = ['index.html', '404.html', 'demo/index.html']

const read = file => readFileSync(file, 'utf8')
const write = (name, text) => writeFileSync(path.join(OUT, name), text)
const copy = (from, name) => cpSync(from, path.join(OUT, name), { recursive: true })

/** It changes with each change of the calendar. tests/website/ compares it with the files of today. */
export const fingerprint = () => {
  const files = [...globSync('core/**/*.py', { cwd: REPOSITORY }), 'web/dist/index.html'].sort()
  const hash = createHash('sha256')
  files.forEach(file => hash.update(file).update(readFileSync(path.join(REPOSITORY, file))))
  return hash.digest('hex')
}

const copyTheLook = () => {
  copy(path.join(HERE, 'look'), 'look')
  // The colours and sizes of the calendar, for a whole page and not only for the part inside Hermes.
  write('look/calendar.css', read(path.join(REPOSITORY, 'web/src/style/look.css')).replaceAll('.wd', ':root'))
  const [font] = globSync('assets/inter-latin-wght-normal-*.woff2', { cwd: CALENDAR })
  copy(path.join(CALENDAR, font), 'look/inter.woff2')
  for (const icon of ['icon.svg', 'icon-small.svg', 'icon-180.png']) {
    copy(path.join(CALENDAR, icon), `look/${icon}`)
  }
}

const withoutMap = text => text.replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '\n')

const copyTheDemo = () => {
  copy(path.join(CALENDAR, 'assets'), 'demo/assets')
  for (const file of ['page.js', 'worker.js']) {
    copy(path.join(HERE, 'demo', file), `demo/${file}`)
  }
  // Not each web server knows that .mjs is a script.
  for (const name of ['pyodide', 'pyodide.asm']) {
    write(`demo/${name}.js`, withoutMap(read(path.join(PYODIDE, `${name}.mjs`))))
  }
  const { info } = JSON.parse(read(path.join(PYODIDE, 'pyodide-lock.json')))
  write('demo/no-packages.js', `export default ${JSON.stringify({ info, packages: {} })}\n`)
}

const calendarPage = () => {
  const html = read(path.join(CALENDAR, 'index.html'))
  return {
    script: /src="\.\/(assets\/[^"]+\.js)"/.exec(html)[1],
    style: /href="\.\/(assets\/[^"]+\.css)"/.exec(html)[1],
  }
}

const writeLicenses = () => {
  const { version } = JSON.parse(read(path.join(PYODIDE, 'package.json')))
  const { info } = JSON.parse(read(path.join(PYODIDE, 'pyodide-lock.json')))
  const pythonLicense = read(path.join(HERE, 'python-license.txt'))
  const licenses = fill(read(path.join(HERE, 'licenses.txt')), { version, python: info.python, pythonLicense })
  write('licenses.txt', `${licenses}\n${read(path.join(REPOSITORY, 'THIRD_PARTY.txt'))}`)
}

const writePages = values => {
  for (const page of PAGES) {
    const text = read(path.join(HERE, 'pages', page.replace('/index', '')))
    write(page, fill(withPictures(text), values))
  }
}

const build = async published => {
  mkdirSync(OUT, { recursive: true })
  readdirSync(OUT).forEach(name => rmSync(path.join(OUT, name), { recursive: true })) // build.sh can keep OUT itself
  mkdirSync(path.join(OUT, 'demo'))
  copyTheLook()
  copy(path.join(HERE, 'pictures'), 'pictures')
  copyTheDemo()
  writeLicenses()
  const size = await pack(path.join(OUT, 'demo'))
  writePages({
    ...valuesOf(links, published),
    ...calendarPage(),
    fingerprint: fingerprint(),
    size,
    megabytes: Math.ceil(size / 1e6),
  })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await build(process.argv[2])
}
