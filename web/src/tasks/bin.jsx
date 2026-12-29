import { useState } from 'react'
import { useApp } from '../app/context.js'
import { useAnswer } from '../app/use-answer.js'
import { get, post } from '../door.js'
import { Button } from '../ui/button.jsx'

export function Bin() {
  const { act } = useApp()
  const items = useAnswer(() => get('/bin'))?.items
  if (!items) {
    return null
  }
  const putBack = ({ id, title }) => act(() => post(`/item/${id}/restore`), `Back: ${title}`)
  return (
    <div className="scroll">
      {items.length ? <EmptyBin /> : <p className="quiet empty">The bin is empty.</p>}
      <ul>
        {items.map(item => (
          <li className="entry" key={item.id}>
            <span className="tt gap">{item.title}</span>
            <Button kind="line" onClick={() => putBack(item)}>
              Put back
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function EmptyBin() {
  const { act } = useApp()
  const [isAsking, setAsking] = useState(false)
  const empty = () => {
    setAsking(false)
    act(() => post('/bin'), 'The bin is empty')
  }
  if (!isAsking) {
    return (
      <p>
        <Button icon="trash" kind="line" onClick={() => setAsking(true)}>
          Empty the bin
        </Button>
      </p>
    )
  }
  return (
    <p>
      <span>Empty the bin? You can undo this in Settings, Changes. </span>
      <Button kind="bad" onClick={empty}>
        Empty it
      </Button>{' '}
      <Button kind="line" onClick={() => setAsking(false)}>
        Keep it
      </Button>
    </p>
  )
}
