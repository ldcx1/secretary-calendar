import { useApp } from './app/context.js'
import { Dialog } from './ui/window.jsx'

const KEYS = [
  ['N', 'New task'],
  ['N in the empty field of the time', 'No time'],
  ['Enter', 'Save'],
  ['1 2 3 4 5', 'Day, week, month, year, agenda'],
  ['← →', 'One day back or forward'],
  ['Shift ← →', 'One page back or forward'],
  ['Shift and the wheel', 'The days to the side'],
  ['T', 'Today'],
  ['L', 'Place of the day'],
  ['O', 'Places: change where you are'],
  ['P', 'Plan'],
  ['S', 'Panel at the side'],
  ['/', 'Search'],
  ['Ctrl Z', 'Undo your last change'],
  ['Ctrl and click', 'Choose more than one task'],
  ['Ctrl and pull', 'Make a copy'],
  ['Esc', 'Close'],
]

export function Shortcuts() {
  const { close } = useApp()
  return (
    <Dialog onClose={close} title="Keys">
      <dl className="keys">
        {KEYS.map(([key, name]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{name}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
}
