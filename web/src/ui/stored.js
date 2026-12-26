import { useCallback, useState } from 'react'

export const useStored = (storage, key, first) => {
  const [value, setValue] = useState(() => storage.get(key) ?? first)
  const keep = useCallback(
    next => {
      setValue(next)
      storage.set(key, next)
    },
    [key],
  )
  return [value, keep]
}
