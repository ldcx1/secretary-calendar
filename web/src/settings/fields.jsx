import { useApp } from '../app/context.js'
import { put } from '../door.js'
import { Button } from '../ui/button.jsx'
import { Field } from '../ui/field.jsx'

export const useSettings = () => {
  const { start, act } = useApp()
  const change = part => act(() => put('/settings', part))
  return [start.settings, change]
}

export const SelectField = ({ label, name, hint, options, value, onChange }) => (
  <Field hint={hint} label={label}>
    <select aria-label={name} onChange={e => onChange(e.target.value)} value={value}>
      {options.map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  </Field>
)

export const ListField = ({ list, ...rest }) => {
  const label = (
    <>
      <i className={`dot c-${list.color}`} />
      {list.name}
    </>
  )
  return <SelectField label={label} {...rest} />
}

/** A text that the person takes to another program. `children` are more buttons beside "Copy". */
export const TextToCopy = ({ text, children }) => {
  const { say } = useApp()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      say('Copied')
    } catch {
      say('The browser did not copy it. Mark the text and copy it by hand.', { isError: true })
    }
  }
  return (
    <>
      <p className="secret">
        <code>{text}</code>
      </p>
      <p className="with">
        <Button kind="line" onClick={copy}>
          Copy
        </Button>
        {children}
      </p>
    </>
  )
}

const MINUTE = 60
const HOUR = 3600
const DAY = 86400
export const ago = seconds => {
  if (seconds < 1.5 * MINUTE) {
    return 'a moment ago'
  }
  if (seconds < 1.5 * HOUR) {
    return `${Math.round(seconds / MINUTE)} minutes ago`
  }
  if (seconds < 2 * DAY) {
    return `${Math.round(seconds / HOUR)} hours ago`
  }
  return `${Math.round(seconds / DAY)} days ago`
}
