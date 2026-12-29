// Escape while a hand pulls or sweeps: all stays where it was. The calendar library does not know this key, so its last
// call comes all the same when the hand lets go. Then `wasStopped` says that it does not count.
let isHeld = false
let isStopped = false
let whenStopped = null

const onKey = event => {
  if (event.key === 'Escape') {
    event.stopPropagation()
    isStopped = true
    whenStopped()
  }
}
const letGo = () => {
  isHeld = false
  document.removeEventListener('keydown', onKey, true)
  ENDS.forEach(name => removeEventListener(name, letGo, true))
}
const ENDS = ['pointerup', 'pointercancel', 'pointerdown'] // The last one: the hand let go outside of the browser.

export const wasStopped = () => isStopped

/** A hand pulls. `onStop` takes away what the page drew for it. More calls in one pull are one. */
export const watchEscape = onStop => {
  if (isHeld) {
    return
  }
  isHeld = true
  isStopped = false
  whenStopped = onStop
  document.addEventListener('keydown', onKey, true)
  ENDS.forEach(name => addEventListener(name, letGo, true))
}
