// The server of the demo, in the browser: Python with the real core/ of the calendar. page.js starts it.
import { loadPyodide } from './pyodide.js'
import createPyodideModule from './pyodide.asm.js'
import lockFileContents from './no-packages.js'

const HERE = new URL('.', import.meta.url).href
const HOME = '/home/pyodide' // Python looks here for modules.

// build.js packed them, so they are small on each web server, also on one that sends files as they are.
const PACKED = { 'pyodide.asm.wasm': 'python.bin', 'python_stdlib.zip': 'library.bin' }

const download = self.fetch
let arrived = 0

const fail = error => postMessage({ failed: String(error) })

const countBytes = () =>
  new TransformStream({
    transform(part, out) {
      arrived += part.byteLength
      postMessage({ arrived })
      out.enqueue(part)
    },
  })

const unpacked = async name => {
  const answer = await download(HERE + name)
  if (!answer.ok) {
    throw new Error(`${name}: ${answer.status}`)
  }
  const { readable, writable } = countBytes()
  answer.body.pipeTo(writable).catch(fail)
  const file = readable.pipeThrough(new DecompressionStream('gzip'))
  return new Response(file, { headers: { 'Content-Type': 'application/wasm' } })
}

// Pyodide asks for its two files in this way. When one of them does not come it waits for ever, so the page must hear it.
self.fetch = address => {
  const file = unpacked(PACKED[new URL(address).pathname.split('/').pop()])
  file.catch(fail)
  return file
}

const startPython = async ({ zone, hours }) => {
  const [python, files] = await Promise.all([
    loadPyodide({
      indexURL: HERE,
      createPyodideModule,
      lockFileContents,
      packageBaseUrl: HERE,
      env: { HOME, PYTHONTZPATH: `${HOME}/zones` },
    }),
    unpacked('calendar.bin').then(file => file.arrayBuffer()),
  ])
  python.unpackArchive(files, 'zip', { extractDir: HOME })
  const demo = python.pyimport('demo')
  demo.start(zone, hours)
  return demo
}

let demo = null

onmessage = async ({ data: { start, number, method, address, body } }) => {
  if (start) {
    demo = startPython(start)
    demo.then(() => postMessage({ isReady: true })).catch(fail)
    return
  }
  const { answer } = await demo
  postMessage({ number, answer: answer(method, address, body) })
}
