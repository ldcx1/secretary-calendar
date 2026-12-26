// Each window keeps this gap to the sides of the page. style/base.css and style/phone.css have the same numbers (--g).
export const gapOf = element => (element.closest('.phone') ? 12 : 16)

export const boxOf = (element, page) => {
  const box = element.getBoundingClientRect()
  const frame = page.getBoundingClientRect()
  return { x: box.x - frame.x, y: box.y - frame.y, w: box.width, h: box.height }
}
