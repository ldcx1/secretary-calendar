// What has room in a block, after the page has drawn it: the name of the task above a subtask stands only where the
// title still has its room, a block says how many of its steps have none, and a name that is cut has a tooltip.
import { placeOf, zoomOf } from '../ui/box.js'

const isVisibleIn = (box, line) => {
  const outer = box.getBoundingClientRect()
  const inner = line.getBoundingClientRect()
  return inner.height > 0 && inner.bottom <= outer.bottom + 1 && inner.left < outer.right - 1
}

const fitParentNames = root => {
  const names = [...root.querySelectorAll('.v-time .ev .up, .fh .up')]
  const pushesTitleOut = name => {
    const block = name.closest('.fh') || name.parentElement
    const title = name.parentElement.querySelector('.top')
    return !isVisibleIn(block, title)
  }
  names.forEach(name => name.classList.remove('off'))
  names.filter(pushesTitleOut).forEach(name => name.classList.add('off'))
}

const showSteps = ({ block, lines, visible }) => {
  const hidden = Number(lines[0].dataset.all) - visible
  block.classList.toggle('with-steps', visible > 0)
  lines.forEach((line, index) => {
    const isLastVisible = index === visible - 1
    if (isLastVisible && hidden) {
      line.dataset.more = `+${hidden}`
    } else {
      delete line.dataset.more
    }
  })
}

const fitSteps = root => {
  const blocks = new Set([...root.querySelectorAll('.st')].map(line => line.parentElement))
  const measured = [...blocks].map(block => {
    const lines = [...block.querySelectorAll('.st')]
    block.classList.add('with-steps')
    return { block, lines, visible: lines.filter(line => isVisibleIn(block, line)).length }
  })
  measured.forEach(showSteps)
}

const linesThatFit = zoom => name => {
  const box = placeOf(name.closest('.in, .fh'), zoom)
  const { top, bottom } = placeOf(name, zoom)
  const heightOfLine = parseFloat(getComputedStyle(name).lineHeight)
  return bottom > box.bottom + 1 ? Math.max(1, Math.floor((box.bottom - top + 1) / heightOfLine)) : ''
}

// A name ends with a whole line. The mouse shows all of it when the block has no room for it, and says what the signs mean.
const fitNames = root => {
  const names = [...root.querySelectorAll('.ev .tt, .fh .tt')]
  names.forEach(name => (name.style.webkitLineClamp = ''))
  const lines = names.map(linesThatFit(zoomOf(root)))
  names.forEach((name, index) => (name.style.webkitLineClamp = lines[index]))
  const measured = names.map(name => {
    const isWordCut = name.scrollWidth > name.clientWidth + 1
    return { name, isWordCut, isCut: isWordCut || name.scrollHeight > name.clientHeight + 1 }
  })
  for (const { name, isWordCut, isCut } of measured) {
    name.classList.toggle('cut', isWordCut)
    const block = name.closest('.ev, .fh')
    const saysMore = block.matches('.k-special, .k-layer') // options.js: mouseWords
    if (!saysMore) {
      block.title = [isCut && name.textContent, block.dataset.signs].filter(Boolean).join('\n')
    }
  }
}

// The time of a frame stands there as a whole, or not at all.
const fitTimesOfFrames = root => {
  const times = [...root.querySelectorAll('.hh .tm')]
  times.forEach(time => time.classList.remove('off'))
  const cut = times.filter(time => !isVisibleIn(time.closest('.fh'), time))
  cut.forEach(time => time.classList.add('off'))
}

// One time for all blocks that the page draws in one go.
export const makeFit = root => {
  let frame = 0
  const cancel = () => cancelAnimationFrame(frame)
  const soon = () => {
    cancel()
    frame = requestAnimationFrame(() => {
      fitParentNames(root)
      fitSteps(root)
      fitNames(root)
      fitTimesOfFrames(root)
    })
  }
  return { soon, cancel }
}
