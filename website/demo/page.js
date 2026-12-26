// The page of the demo: it starts worker.js, and gives the calendar a door that leads there and not to a server.
const loading = document.querySelector('.loading')
const progress = loading.querySelector('progress')
const state = loading.querySelector('[role=status]')
const waiting = new Map() // the number of a request -> what to do with its answer
let requests = 0

/** A worker from an address has only the rules that the server sends with it, and a simple web server sends none. A
 * worker from a blob has the Content-Security-Policy of this page: it can ask no other address. */
const startWorker = () => {
  const program = JSON.stringify(new URL('worker.js', import.meta.url).href)
  const starter = new Blob([`import ${program}`], { type: 'text/javascript' })
  return new Worker(URL.createObjectURL(starter), { type: 'module' })
}

const showCalendar = () => {
  loading.remove()
  document.querySelector('#root').inert = false
}

const showFailure = () => {
  loading.classList.add('failed')
  state.textContent = 'The demo did not start. It needs a new browser and a connection.'
}

const takeMessage = ({ data: { arrived, isReady, failed, number, answer } }) => {
  if (arrived) {
    progress.value = arrived
  } else if (isReady) {
    showCalendar()
  } else if (failed) {
    console.error(failed)
    showFailure()
  } else {
    const { data, error } = JSON.parse(answer)
    const { resolve, reject } = waiting.get(number)
    waiting.delete(number)
    if (error) {
      reject(new Error(error))
    } else {
      resolve(data)
    }
  }
}

const worker = startWorker()
worker.onmessage = takeMessage
worker.onerror = showFailure
const { timeZone, hour12 } = new Intl.DateTimeFormat(navigator.language, { hour: 'numeric' }).resolvedOptions()
worker.postMessage({ start: { zone: timeZone, hours: hour12 ? 12 : 24 } })

const send = (method, address, body = {}) =>
  new Promise((resolve, reject) => {
    requests += 1
    waiting.set(requests, { resolve, reject })
    worker.postMessage({ number: requests, method, address, body: JSON.stringify(body) })
  })

// Nothing stays: a new load of the page brings the example back.
const kept = new Map()
const storage = { get: key => kept.get(key) ?? null, set: (key, value) => kept.set(key, value) }

window.calendar_door = { name: 'this demo', home: '', send, storage, note: () => {} }
