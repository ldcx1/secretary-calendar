import { useApp } from '../app/context.js'
import { Icon } from '../ui/icon.jsx'

function WaitingButton({ icon, title, text, onClick }) {
  return (
    <button className="waiting" onClick={onClick} type="button">
      <Icon name={icon} size={16} />
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
      <Icon name="right" size={15} />
    </button>
  )
}

const openChanges = proposal => {
  const count = proposal.lines.filter(line => line.state === 'open').length
  return `${count} ${count === 1 ? 'change waits' : 'changes wait'} for your answer`
}

export function WaitingForYou() {
  const { start, proposals, setOpen, show } = useApp()
  return (
    <>
      {start.google_waits && (
        <WaitingButton
          icon="phone"
          onClick={() => setOpen({ is: 'settings', part: 'google' })}
          text="It waits for your answer"
          title="The copy in Google"
        />
      )}
      {proposals
        .filter(proposal => proposal.state === 'open')
        .map(proposal => (
          <WaitingButton
            icon={proposal.by === 'planner' ? 'plan' : 'agent'}
            key={proposal.id}
            onClick={() => show(proposal)}
            text={openChanges(proposal)}
            title={proposal.title}
          />
        ))}
    </>
  )
}
