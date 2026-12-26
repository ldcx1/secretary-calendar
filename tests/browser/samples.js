import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { promisify } from 'node:util'
import { clockOf, newFolder, PLUGIN, PYTHON } from './server.js'

const run = promisify(execFile)

/** The sample is made one time for each clock. A test gets a copy, because that is much quicker. */
export class Samples {
  #folders = new Map()

  folder(clock) {
    const key = JSON.stringify(clock)
    if (!this.#folders.has(key)) this.#folders.set(key, this.#make(clock))
    return this.#folders.get(key)
  }

  async #make(clock) {
    const folder = await newFolder()
    await run(PYTHON, ['-m', 'core.sample', folder], { cwd: PLUGIN, env: clockOf(clock) })
    return folder
  }

  async remove() {
    for (const folder of this.#folders.values()) await rm(await folder, { recursive: true, force: true })
  }
}
