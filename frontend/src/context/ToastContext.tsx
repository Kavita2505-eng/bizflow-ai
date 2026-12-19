import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContext } from './toastStore'
import type { ToastItem, ToastType } from './toastStore'

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const seqRef = useRef(1)

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const showToast = useCallback(
    (type: ToastType, message: string, title?: string) => {
      const id = `toast-${seqRef.current++}`
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }])
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id))
      }, 4500)
    },
    []
  )

  const success = useCallback(
    (message: string, title = 'Done') => showToast('success', message, title),
    [showToast]
  )
  const error = useCallback(
    (message: string, title = 'Please check') => showToast('error', message, title),
    [showToast]
  )
  const warning = useCallback(
    (message: string, title = 'Heads up') => showToast('warning', message, title),
    [showToast]
  )
  const info = useCallback(
    (message: string, title = 'Note') => showToast('info', message, title),
    [showToast]
  )

  return (
    <ToastContext.Provider
      value={{ toasts, showToast, dismissToast, success, error, warning, info }}
    >
      {children}
    </ToastContext.Provider>
  )
}
