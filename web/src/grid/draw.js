// The calendar library takes real elements, not JSX.
export const element = (tag, className, ...children) => {
  const node = document.createElement(tag)
  if (className) {
    node.className = className
  }
  node.append(...children.filter(Boolean))
  return node
}

export const button = (className, attributes, ...children) => {
  const node = element('button', className, ...children)
  node.type = 'button'
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value)
  }
  return node
}

const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M7 7l10 10M17 7L7 17',
  repeat: 'M5 11a7 7 0 0112-4l2 2M19 5v4h-4M19 13a7 7 0 01-12 4l-2-2M5 19v-4h4',
  agent: 'M7 8h10a2 2 0 012 2v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7a2 2 0 012-2zM12 8V4M9.5 13v1M14.5 13v1',
  flag: 'M6 21V4h11l-2 4 2 4H6',
  place: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11zM12 7.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  warning: 'M12 8v5M12 16.5v.1M12 3.5L2.5 20h19z',
}
const SVG = 'http://www.w3.org/2000/svg'

export const icon = (name, className = 'ic') => {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', className)
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', PATHS[name])
  svg.append(path)
  return svg
}
