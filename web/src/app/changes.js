// Each change of the calendar goes through "act": do it, load again, and offer "Undo".
import { useCallback, useRef } from 'react'
import { NoAnswer, post } from '../door.js'

export const useChanges = ({ load, say, removeUndo }) => {
  const changesOfThisPage = useRef([])
  const lastUndo = useRef(Promise.resolve())

  const takeBack = async id => {
    const forget = () => {
      changesOfThisPage.current = changesOfThisPage.current.filter(change => change !== id)
    }
    try {
      const { undone } = await post('/undo', { id })
      forget()
      say(`Undone: ${undone}`)
      await load()
    } catch (error) {
      say(error.message, { isError: true, undoId: id })
      if (!(error instanceof NoAnswer)) {
        forget()
      }
      await load()
    }
  }

  // One after the other: Ctrl Z right after a press on "Undo" takes back the change before that one.
  const afterTheLastUndo = run => {
    lastUndo.current = lastUndo.current.then(run)
    return lastUndo.current
  }

  const undo = useCallback(id => {
    removeUndo(id)
    return afterTheLastUndo(() => takeBack(id))
  }, [])

  const undoLast = () =>
    afterTheLastUndo(() => {
      const last = changesOfThisPage.current.at(-1)
      if (!last) {
        return say('Nothing to undo.')
      }
      removeUndo(last)
      return takeBack(last)
    })

  const act = useCallback(async (run, message) => {
    try {
      const answer = await run()
      const id = answer?.change
      if (id) {
        changesOfThisPage.current.push(id)
      }
      await load()
      if (message) {
        const isOfTheAnswer = typeof message === 'function' // It can name many things.
        say(isOfTheAnswer ? message(answer) : message, { undoId: id, isLong: isOfTheAnswer })
      }
      return answer || true
    } catch (error) {
      say(error.message, { isError: true })
      await load()
      return null
    }
  }, [])

  return { act, undo, undoLast }
}
