import { daysLeftParts } from './words.js'

export function Count({ days }) {
  const [number, word] = daysLeftParts(days)
  if (!number) {
    return <b className="word">{word}</b>
  }
  return (
    <>
      <b>{number}</b> {word}
    </>
  )
}
