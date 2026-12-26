// The page without Hermes: the small web server serves it.
import '@fontsource-variable/inter/wght.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { doorOfServer, findSignOut, onSignedOut, send } from './alone/door.js'
import { App } from './app/app.jsx'
import { setDoor } from './door.js'
import { Button } from './ui/button.jsx'
import { Input } from './ui/input.jsx'
import './style/alone.css'
import './style/index.css'

setDoor({ ...doorOfServer, ...window.calendar_door }) // A page around this one can give it more ways.

function Login({ onDone }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const signIn = async e => {
    e.preventDefault()
    try {
      await send('POST', '/login', { password })
      onDone()
    } catch ({ message }) {
      setError(message)
    }
  }
  return (
    <form className="wd login" onSubmit={signIn}>
      <h1>Calendar</h1>
      <label className="field">
        <span>Password</span>
        <Input
          autoComplete="current-password"
          autoFocus
          onChange={e => setPassword(e.target.value)}
          type="password"
          value={password}
        />
      </label>
      {error && (
        <p className="bad" role="alert">
          {error}
        </p>
      )}
      <Button kind="main" type="submit">
        Sign in
      </Button>
    </form>
  )
}

function Start() {
  const [isSignedOut, setSignedOut] = useState(false)
  const [visit, setVisit] = useState(0) // A new number makes a new page, which loads everything again.
  onSignedOut(() => setSignedOut(true))
  useEffect(() => {
    findSignOut()
      .then(signOut => setDoor({ signOut }))
      .catch(() => {})
  }, [visit])
  const startAgain = () => {
    setSignedOut(false)
    setVisit(visit + 1)
  }
  return isSignedOut ? <Login onDone={startAgain} /> : <App key={visit} />
}

createRoot(document.getElementById('root')).render(<Start />)
