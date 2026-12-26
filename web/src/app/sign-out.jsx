import { door } from '../door.js'
import { Button } from '../ui/button.jsx'
import { Dialog } from '../ui/window.jsx'
import { useApp } from './context.js'
import { areWordsKept } from './unsaved.jsx'

export const useSignOut = () => {
  const { say } = useApp()
  return () => door.signOut().catch(error => say(error.message, { isError: true }))
}

// The way out removes all that this browser keeps, also the words of a form in another tab. So it asks first.
export const useSignOutOrQuestion = () => {
  const { setOpen } = useApp()
  const signOut = useSignOut()
  return () => (areWordsKept() ? setOpen({ is: 'signout' }) : signOut())
}

export function SignOutQuestion() {
  const { close } = useApp()
  const signOut = useSignOut()
  const leave = () => {
    close()
    signOut()
  }
  const buttons = (
    <>
      <span className="gap" />
      <Button kind="line" onClick={close}>
        Cancel
      </Button>
      <Button kind="bad" onClick={leave}>
        Sign out
      </Button>
    </>
  )
  return (
    <Dialog foot={buttons} onClose={close} size="small" title="Sign out?">
      <p>A form in this browser is not saved. When you sign out, its words are gone.</p>
    </Dialog>
  )
}
