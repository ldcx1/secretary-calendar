import { length } from '../time.js'

export const LengthChips = ({ lengths, minutes, onChange }) =>
  lengths.map(choice => (
    <button
      aria-pressed={minutes === choice}
      className="chip"
      key={choice}
      onClick={() => onChange(choice)}
      type="button"
    >
      {length(choice)}
    </button>
  ))
