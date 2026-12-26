import { Icon } from './icon.jsx'

export const Button = ({ kind = '', icon, children, label, ...rest }) => (
  <button
    aria-label={label}
    className={`b ${kind} ${icon && !children ? 'only' : ''}`}
    title={label}
    type="button"
    {...rest}
  >
    {icon && <Icon name={icon} />}
    {children}
  </button>
)

export const Choice = ({ value, options, onChange, label, small, quiet }) => (
  <div aria-label={label} className={`choice ${small ? 'small' : ''} ${quiet ? 'words' : ''}`} role="radiogroup">
    {options.map(([key, text, hint]) => (
      <button
        aria-checked={value === key}
        key={String(key)}
        onClick={() => onChange(key)}
        role="radio"
        title={hint}
        type="button"
      >
        {text}
      </button>
    ))}
  </div>
)

export const Switch = ({ on, onChange, children, hint }) => (
  <label className="switch">
    <input checked={!!on} onChange={e => onChange(e.target.checked)} role="switch" type="checkbox" />
    <i />
    <span>
      {children}
      {hint && <small>{hint}</small>}
    </span>
  </label>
)
