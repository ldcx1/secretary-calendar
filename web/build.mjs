// Two pages from one source: ../desktop/plugin.js for Hermes, and dist/ for the small web server.
// ../THIRD_PARTY.txt gets the license of each package that is inside one of them.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

const TARGET = 'es2022'
const COMMON = {
  configFile: false,
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': '"production"' },
  oxc: { jsx: { runtime: 'automatic' } },
}
const LARGEST_FILE_KB = 900 // Vite warns about a larger one.

const pagesOf = new Map() // the name of a package -> the pages that have it inside

const packageOf = file => /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(file)?.[1]
const sourcesOf = output => [...Object.keys(output.modules || {}), ...(output.originalFileNames || [])]

const notePackages = page => ({
  name: 'note-packages',
  generateBundle(_, outputs) {
    const packages = Object.values(outputs).flatMap(sourcesOf).map(packageOf).filter(Boolean)
    for (const name of packages) {
      pagesOf.set(name, (pagesOf.get(name) || new Set()).add(page))
    }
  },
})

const buildPlugin = () =>
  build({
    ...COMMON,
    plugins: [notePackages('the plugin')],
    publicDir: false,
    build: {
      chunkSizeWarningLimit: LARGEST_FILE_KB,
      outDir: '../desktop',
      emptyOutDir: false,
      minify: true,
      target: TARGET,
      // An older target replaces light-dark() by a trick that needs `color-scheme` in this style. Inside Hermes, Hermes
      // sets it, and in the demo the button of website/look/switch.js.
      cssTarget: 'esnext',
      lib: { entry: 'src/plugin.jsx', formats: ['es'], fileName: () => 'plugin.js' },
      rollupOptions: { external: ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime'] },
    },
  })

const buildAlonePage = () =>
  build({
    ...COMMON,
    base: './', // A proxy can put a path before the page.
    plugins: [notePackages('the page without Hermes')],
    build: {
      chunkSizeWarningLimit: LARGEST_FILE_KB,
      outDir: 'dist',
      emptyOutDir: true,
      target: TARGET,
      cssTarget: ['chrome123', 'firefox120', 'safari17.5'], // the first ones that know light-dark()
    },
  })

const licenseOf = name => {
  const folder = `node_modules/${name}/`
  const { version, license } = JSON.parse(readFileSync(folder + 'package.json'))
  const file = readdirSync(folder).find(file => /^licen[cs]e/i.test(file))
  const text = file ? readFileSync(folder + file, 'utf8').trim() : 'No license file in the package.'
  const pages = [...pagesOf.get(name)].join(' and in ')
  return `${'='.repeat(78)}\n${name} ${version}, ${license}. In ${pages}.\n\n${text}\n`
}

const ABOUT_LICENSES =
  'Software of others in this repository. All of it is compiled into desktop/plugin.js or web/dist. ' +
  'The Python part uses\nonly the standard library, and FastAPI, which Hermes brings.\n'

const writeLicenses = () => {
  const licenses = [...pagesOf.keys()].sort().map(licenseOf)
  writeFileSync('../THIRD_PARTY.txt', [ABOUT_LICENSES, ...licenses].join('\n'))
}

await buildPlugin()
await buildAlonePage()
writeLicenses()
