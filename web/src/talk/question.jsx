import { useApp } from '../app/context.js'
import { isEnter } from '../ui/enter.js'
import { Icon } from '../ui/icon.jsx'
import { TextArea } from '../ui/input.jsx'

const Go = ({ label, icon, type, ...rest }) => (
  <button aria-label={label} className="go" {...rest} title={label} type={type}>
    <Icon name={icon} />
  </button>
)

export function QuestionForm({ field, text, onWrite, onSend, onStop, canSend, canStop }) {
  const { endTalk, narrow } = useApp()
  const submit = e => {
    e.preventDefault()
    onSend(text)
  }
  const press = e => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      endTalk()
    }
    // On a phone, Enter makes a new line.
    if (isEnter(e) && !e.shiftKey && !narrow) {
      submit(e)
    }
  }
  return (
    <form onSubmit={submit}>
      <TextArea
        aria-label="Your question"
        elementRef={field}
        maxLength={4000}
        onChange={e => onWrite(e.target.value)}
        onKeyDown={press}
        placeholder="Ask, or say what you want"
        rows={1}
        value={text}
      />
      {canStop ? (
        <Go icon="stop" label="Stop" onClick={onStop} type="button" />
      ) : (
        <Go disabled={!canSend || !text.trim()} icon="up" label="Send" type="submit" />
      )}
    </form>
  )
}
