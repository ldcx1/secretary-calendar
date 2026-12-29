import { useApp } from '../app/context.js'
import { DayField } from '../picker/day-field.jsx'
import { Button } from '../ui/button.jsx'
import { Hours } from './hours.jsx'

/** The days that you sweep over, as fields: for exact days, for a keyboard and for a screen reader. */
export function SpanForm() {
  const { brush, beAt, setSpan, span } = useApp().arranging
  const { first = null, last = null, hours = null } = span || {}
  const setFirst = day => setSpan({ first: day, last: last && last < day ? day : last, hours })
  const setLast = day => setSpan({ first: first || day, last: day, hours })
  return (
    <div className="card-of-places">
      <div className="from-to">
        <DayField name="First day" none="First day" onChange={day => day && setFirst(day)} value={first} />
        <span>to</span>
        <DayField min={first} name="Last day" none="Last day" onChange={day => day && setLast(day)} value={last} />
      </div>
      {first && <Hours hours={hours} onChange={next => setSpan({ first, last, hours: next })} />}
      {brush && first && (
        <footer>
          <span className="gap" />
          <Button kind="main" onClick={() => beAt(brush.place, { first, last: last || first, hours })}>
            {last && last !== first ? 'Add' : 'Only this day'}
          </Button>
        </footer>
      )}
    </div>
  )
}
