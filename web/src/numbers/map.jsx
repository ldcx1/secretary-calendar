import { timeWords } from './words.js'

export const sumBy = (cells, key) => {
  const sums = {}
  for (const cell of cells) {
    sums[cell[key]] = (sums[cell[key]] || 0) + cell.amount
  }
  return sums
}

const SHADES = [0, 1, 2, 3, 4, 5]
const DARKEST = SHADES.at(-1)

export const shadeOf = (amount, most) =>
  amount ? Math.min(DARKEST, Math.max(1, Math.ceil((amount / most) * DARKEST))) : 0

export const Scale = ({ children }) => (
  <p className="scale">
    <span>{children}</span>
    <span aria-hidden="true">
      less
      {SHADES.map(shade => (
        <i className={`v${shade}`} key={shade} />
      ))}
      more
    </span>
  </p>
)

// The arrow keys go through a map, and only one of its cells is in the order of Tab.
export const walk = (e, stepRight, stepDown) => {
  const step = { ArrowRight: stepRight, ArrowLeft: -stepRight, ArrowDown: stepDown, ArrowUp: -stepDown }[e.key]
  const cells = [...e.currentTarget.querySelectorAll('button')]
  const at = cells.indexOf(document.activeElement)
  if (!step || at < 0) {
    return
  }
  e.preventDefault()
  e.stopPropagation()
  const next = cells[at + step]
  if (next) {
    cells[at].tabIndex = -1
    next.tabIndex = 0
    next.focus()
  }
}

const NOTHING = '·'
export const cellWords = (measure, amount) => {
  if (!amount) {
    return NOTHING
  }
  return measure === 'focus' ? timeWords(amount) : amount
}

export const AsTable = ({ caption, corner, columns, rows }) => (
  <div className="as-table">
    <table>
      <caption className="read">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{corner}</th>
          {columns.map(({ key, name }) => (
            <th key={key} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, name, cells }) => (
          <tr key={key}>
            <th scope="row">{name}</th>
            {cells.map((cell, n) => (
              <td key={columns[n].key}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)
