// Small marks in an answer: paragraphs, lists, bold words.
// All the rest stays text, so an answer cannot bring a link or a picture.
const LIST_LINE = /^\s*([-*•]|\d+[.)])\s/
const LIST_POINT = /^\s*([-*•])\s/ // a number stays

const Words = ({ text }) =>
  text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, n) => {
    if (part.startsWith('**')) {
      return <b key={n}>{part.slice(2, -2)}</b>
    }
    return part.startsWith('`') ? part.slice(1, -1) : part
  })

const List = ({ lines }) => (
  <ul>
    {lines.map((line, n) => (
      <li key={n}>
        <Words text={line.replace(LIST_POINT, '')} />
      </li>
    ))}
  </ul>
)

const Paragraph = ({ lines }) => (
  <p>
    {lines.map((line, n) => (
      <span key={n}>
        {n > 0 && <br />}
        <Words text={line.replace(/^#+\s/, '')} />
      </span>
    ))}
  </p>
)

export const Marked = ({ text }) =>
  text.split(/\n{2,}/).map((part, n) => {
    const lines = part.split('\n')
    const isList = lines.every(line => LIST_LINE.test(line))
    return isList ? <List key={n} lines={lines} /> : <Paragraph key={n} lines={lines} />
  })
