import { clockText } from './clock.js'

export function Dial({ filled, seconds, title, text }) {
  return (
    <div className="dial" style={{ '--part': filled }}>
      <svg aria-hidden="true" viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="92" />
        {filled > 0 && (
          <circle
            className="run"
            cx="100"
            cy="100"
            pathLength="1"
            r="92"
            strokeDasharray={`${filled} 1`}
            transform="rotate(-90 100 100)"
          />
        )}
      </svg>
      <div>
        <p className="quiet">{title}</p>
        <b className="digits" role="timer">
          {clockText(seconds)}
        </b>
        <p className="quiet">{text}</p>
      </div>
    </div>
  )
}
