import { useEffect, useState } from 'react'
import { useCloseThis } from '../app/close-this.js'
import { useApp } from '../app/context.js'
import { get, post } from '../door.js'
import { dayShort, fromToText, length } from '../time.js'
import { Button } from '../ui/button.jsx'
import { Dialog } from '../ui/window.jsx'
import { tableOf } from './charts.jsx'

const STATE = { done: 'Done', wont: 'Will not be done', skipped: 'Skipped' }
const RULES_WITH_CHOICES = ['pushed', 'oldest'] // tasks that wait too long

const idOf = row => row.owner.split(':')[1]

const rowOf = thing => ({
  ...thing,
  day: (thing.start || thing.key || thing.at).slice(0, 10),
  start: thing.start?.length > 10 ? thing.start : null,
  say: thing.at ? STATE.done : STATE[thing.state] || 'Open',
})

const useRows = ({ question, card, list }) => {
  const { say } = useApp()
  const closeThis = useCloseThis()
  const [data, setData] = useState(() => {
    if (card) {
      return { rows: card.rows, count: card.count }
    }
    return list ? { rows: list.map(rowOf), count: list.length } : null
  })
  useEffect(() => {
    if (data) {
      return
    }
    get('/numbers/behind', question)
      .then(setData)
      .catch(error => {
        say(error.message, { isError: true })
        closeThis()
      })
  }, [])
  return data
}

const countWords = ({ rows, count, total }, hasTime) => {
  const entries = `${count} ${count === 1 ? 'entry' : 'entries'}`
  const words = count > rows.length ? `The newest ${rows.length} of ${count}` : entries
  return hasTime && total ? `${words}, ${length(total)}` : words
}

export function BehindNumber({ title, question, card, words }) {
  const { close } = useApp()
  const data = useRows({ question, card, list: words?.list })
  const hasTime = !!question && !['tasks', 'habits'].includes(question.measure)
  const hasChoices = RULES_WITH_CHOICES.includes(card?.rule)
  return (
    <Dialog
      foot={
        <>
          <p className="quiet">{data ? countWords(data, hasTime) : ''}</p>
          <span className="gap" />
          <Button kind="line" onClick={close}>
            Close
          </Button>
        </>
      }
      onClose={close}
      size="behind"
      title={title}
    >
      {card && <ChartValues chart={card.chart} />}
      {data && !data.rows.length && <p className="quiet">Nothing stands here.</p>}
      {data && (
        <ul className="behind-rows">
          {data.rows.map((row, n) => (
            <li className={`c-${row.color}`} key={n}>
              <Entry row={row} />
              {hasChoices && <Choices row={row} />}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

const ChartValues = ({ chart }) => (
  <table className="small">
    <caption className="read">The values of the chart</caption>
    <tbody>
      {tableOf(chart).map(([name, value], n) => (
        <tr key={n}>
          <th scope="row">{name}</th>
          <td>{value}</td>
        </tr>
      ))}
    </tbody>
  </table>
)

const Entry = ({ row }) => {
  const { close, setOpen, goDay, where } = useApp()
  const open = () => {
    if (row.owner?.startsWith('item:')) {
      setOpen({ is: 'item', at: where(null), id: idOf(row), day: row.key })
    } else {
      close()
      goDay(row.day)
    }
  }
  return (
    <button onClick={open} type="button">
      <i className="dot" />
      <span>
        <b>{row.title}</b>
        <small>
          {dayShort(row.day)}
          {row.start && row.end ? `, ${fromToText(row.start, row.end)}` : ''}
        </small>
      </span>
      <em>{row.say}</em>
    </button>
  )
}

const Choices = ({ row }) => {
  const { act, say, close, show, setDay, setOpen, hasModel } = useApp()
  const id = idOf(row)
  const findTime = async () => {
    close()
    const answer = await act(() => post('/numbers/time', { id }))
    if (answer?.proposal) {
      setDay((answer.proposal.lines[0].start || row.day).slice(0, 10))
      show(answer.proposal)
    } else if (answer?.said) {
      say(answer.said, { isLong: true })
    }
  }
  const letGo = () => {
    close()
    act(() => post(`/item/${id}/state`, { state: 'wont' }), `Let go: ${row.title}`)
  }
  return (
    <span className="with">
      <button className="chip" onClick={findTime} type="button">
        Find a free hour
      </button>
      {hasModel && (
        <button
          className="chip"
          onClick={() => setOpen({ is: 'assign', items: [{ id, title: row.title }] })}
          type="button"
        >
          Make it smaller
        </button>
      )}
      <button className="chip" onClick={letGo} type="button">
        Let it go
      </button>
    </span>
  )
}
