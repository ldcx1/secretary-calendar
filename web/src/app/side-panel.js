import { useState } from 'react'
import { door } from '../door.js'
import { useStored } from '../ui/stored.js'

export const useSidePanel = ({ wide, proposals, setTab, setOpen, setPicked }) => {
  // On a wide page the panel stays as you left it. On a smaller one it takes the room of the days, so it starts closed.
  const [isOpenOnWide, setOpenOnWide] = useStored(door.storage, 'side', true)
  const [isOpenOnSmall, setOpenOnSmall] = useState(false)

  const [shownProposalId, setShownProposalId] = useState(null)
  const [moved, setMoved] = useState({}) // the new times of its lines: {line: {start, end}}
  const [refused, setRefused] = useState([])
  const [talk, setTalk] = useState(null) // what you discuss: {about, key, proposal}

  const show = proposal => {
    setTalk(null)
    setShownProposalId(proposal ? proposal.id : null)
    setMoved({})
    setRefused([])
    setOpenOnSmall(!!proposal)
    if (proposal) {
      setTab('calendar')
      setOpenOnWide(true)
    }
  }
  const discuss = (about, more = {}) => {
    setOpen(null)
    setPicked(new Map())
    setTalk({ about, ...more })
    setTab('calendar')
  }

  return {
    side: wide ? isOpenOnWide : isOpenOnSmall,
    setSide: wide ? setOpenOnWide : setOpenOnSmall,
    shownProposalId,
    setShownProposalId,
    shown: proposals.find(proposal => proposal.id === shownProposalId) || null,
    show,
    moved,
    setMoved,
    refused,
    setRefused,
    talk,
    discuss,
    endTalk: () => setTalk(null),
  }
}
