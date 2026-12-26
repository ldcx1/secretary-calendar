import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'

export const OUT = path.join(import.meta.dirname, '../../website/out')

const KINDS = {
  '.avif': 'image/avif',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

/** A simple web server, as GitHub Pages is one: only files, no headers for the security, and 404.html for the rest.
 * The website is below a path, as it is at account.github.io/name/. */
export class Site {
  constructor({ port, below = '/calendar/' }) {
    this.home = `http://127.0.0.1:${port}`
    this.url = this.home + below
    this.server = createServer((request, answer) => {
      const { pathname } = new URL(request.url, this.home)
      const file = pathname.startsWith(below) && this.#fileOf(pathname.slice(below.length))
      const found = file || path.join(OUT, '404.html')
      answer.writeHead(file ? 200 : 404, { 'Content-Type': KINDS[path.extname(found)] || 'application/octet-stream' })
      createReadStream(found).pipe(answer)
    })
    this.port = port
  }

  #fileOf(name) {
    const file = path.join(OUT, name)
    if (!file.startsWith(OUT) || !existsSync(file)) return null
    if (!statSync(file).isDirectory()) return file
    return name === '' || name.endsWith('/') ? path.join(file, 'index.html') : null
  }

  start() {
    return new Promise(resolve => this.server.listen(this.port, '127.0.0.1', resolve))
  }

  stop() {
    this.server.closeAllConnections()
    return new Promise(resolve => this.server.close(resolve))
  }
}
