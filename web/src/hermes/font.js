// The font for a device that has none of its own in this style (style/look.css says which one comes first). It is in
// this file, so nothing asks a server for it.
import latin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?inline'
import moreLatin from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?inline'

const LATIN_LETTERS = 'U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212'
const MORE_LETTERS = 'U+100-130,U+132-151,U+154-2BA,U+2BD-2C5,U+1E00-1EFF,U+20A0-20AB,U+20AD-20C0'

const fontFace = (file, letters) =>
  `@font-face{font-family:'Inter Variable';font-display:swap;font-weight:100 900;` +
  `src:url(${file}) format('woff2');unicode-range:${letters}}`

export const font = fontFace(latin, LATIN_LETTERS) + fontFace(moreLatin, MORE_LETTERS)
