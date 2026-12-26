// An answer can come when another window is open. This closes only the window that asked.
import { useEffect, useRef } from 'react'
import { useApp } from './context.js'

export const useCloseThis = () => {
  const { close } = useApp()
  const isOpen = useRef(false)
  useEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
    }
  }, [])
  return () => {
    if (isOpen.current) {
      close()
    }
  }
}
