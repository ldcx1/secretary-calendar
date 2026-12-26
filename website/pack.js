// The packed files of the demo: Python for the browser (Pyodide), the part of its library that the calendar needs, and
// the calendar itself. pack.py does the work.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { loadPyodide } from 'pyodide'

const REPOSITORY = path.join(import.meta.dirname, '..')
const PYODIDE = path.join(import.meta.dirname, 'node_modules/pyodide')
const ZONES = '/usr/share/zoneinfo'

const bytesOf = answer => {
  const bytes = answer.toJs()
  answer.destroy()
  return bytes
}

/** Write the files into `folder`, and give the number of bytes of all of them. */
export const pack = async folder => {
  const python = await loadPyodide()
  python.mountNodeFS('/repository', REPOSITORY)
  python.mountNodeFS('/zones', ZONES)
  python.runPython('import sys; sys.path.append("/repository/website")')
  const { library, calendar } = python.pyimport('pack')
  const files = {
    'python.bin': readFileSync(`${PYODIDE}/pyodide.asm.wasm`),
    'library.bin': bytesOf(library(python.toPy(new Uint8Array(readFileSync(`${PYODIDE}/python_stdlib.zip`))))),
    'calendar.bin': bytesOf(calendar()),
  }
  let size = 0
  for (const [name, content] of Object.entries(files)) {
    const packed = gzipSync(content, { level: 9 })
    writeFileSync(`${folder}/${name}`, packed)
    size += packed.length
  }
  return size
}
