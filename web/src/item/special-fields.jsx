import { useApp } from '../app/context.js'
import { DayField } from '../picker/day-field.jsx'
import { TimeField } from '../picker/time-field.jsx'
import { SpecialRemind } from '../special/remind.jsx'
import { SpecialWhen } from '../special/when.jsx'
import { detailsHint } from '../special/words.js'
import { Switch } from '../ui/button.jsx'
import { Field } from '../ui/field.jsx'
import { TextArea } from '../ui/input.jsx'

export function SpecialTime({ draft }) {
  const { now, start } = useApp()
  const { answer, change, specialDay, values } = draft
  return (
    <SpecialWhen day={specialDay} onChange={change} today={now.slice(0, 10)} values={values}>
      <DayField label="Day" onChange={day => answer({ day })} value={specialDay} />
      <TimeField
        label="Time, if you want"
        openAt={start.settings.day_start}
        onChange={time => change({ time })}
        value={values.time}
      />
    </SpecialWhen>
  )
}

export const Details = ({ draft: { change, values } }) => (
  <Field hint="It stays here. An agent reads it only when you ask for it." label="Details">
    <TextArea
      className="details"
      maxLength={20000}
      onChange={event => change({ note: event.target.value })}
      placeholder={detailsHint(values.special.type)}
      rows={2}
      value={values.note || ''}
    />
  </Field>
)

export const SpecialProperties = ({ draft: { change, values } }) => (
  <>
    <Switch on={values.pinned} onChange={pinned => change({ pinned })}>
      Large in “Coming up”
    </Switch>
    <SpecialRemind
      key={values.special.type}
      onChange={remind => change({ remind })}
      type={values.special.type}
      value={values.remind}
    />
  </>
)
