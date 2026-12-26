// The pictures in the pages. A page writes <!-- picture week: words for a person who cannot see it -->, and gets the
// four files of it: a laptop and a phone, light and dark. A browser loads only one of them.
import { readFileSync } from 'node:fs'
import path from 'node:path'

const FOLDER = path.join(import.meta.dirname, 'pictures')
const PHONE = '(max-width: 600px)'
const DARK = '(prefers-color-scheme: dark)'

/** The size keeps the place of a picture that is not there yet. A AVIF file has it in the box "ispe". */
const attributes = name => {
  const file = readFileSync(path.join(FOLDER, `${name}.avif`))
  const box = file.indexOf('ispe')
  const [width, height] = [8, 12].map(after => file.readUInt32BE(box + after))
  return { file: `pictures/${name}.avif`, size: `width="${width}" height="${height}"` }
}

const source = (name, media) => {
  const { file, size } = attributes(name)
  return `<source media="${media}" srcset="${file}" ${size} />`
}

const picture = (name, words) => {
  const { file, size } = attributes(`${name}-light`)
  return [
    '<picture>',
    source(`${name}-phone-dark`, `${PHONE} and ${DARK}`),
    source(`${name}-phone-light`, PHONE),
    source(`${name}-dark`, DARK),
    `<img src="${file}" alt="${words}" ${size}${name === 'week' ? '' : ' loading="lazy"'} />`,
    '</picture>',
  ].join('\n')
}

export const withPictures = page =>
  page.replace(/<!-- picture (\w+): ([^]*?) -->/g, (_, name, words) => picture(name, words))
