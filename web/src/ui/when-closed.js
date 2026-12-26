import { useEffect, useRef } from 'react'

export const useWhenClosed = run => {
  const latest = useRef(run)
  latest.current = run
  useEffect(() => () => latest.current(), [])
}
