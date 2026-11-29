import { useRef } from 'react'

/**
 * Backdrop handlers for a modal: close only when the press STARTED and ENDED on the backdrop.
 * A plain onClick also fires when a drag crosses the modal's edge in either direction
 * (selecting text in an input and releasing outside, dragging a crop corner past the edge,
 * or a late press on the backdrop released on a field), because the browser sends the
 * click to the common ancestor — the modal closed and the input or selection was lost.
 */
export function useBackdropClose(onClose: () => void) {
  const pressedBackdrop = useRef(false)
  const releasedBackdrop = useRef(false)
  return {
    // Capture phase: a child that stops propagation must not leave a stale flag behind
    onPointerDownCapture: (e: React.PointerEvent) => { pressedBackdrop.current = e.target === e.currentTarget },
    onPointerUpCapture: (e: React.PointerEvent) => { releasedBackdrop.current = e.target === e.currentTarget },
    onClick: (e: React.MouseEvent) => {
      if (pressedBackdrop.current && releasedBackdrop.current && e.target === e.currentTarget) onClose()
      pressedBackdrop.current = false
      releasedBackdrop.current = false
    },
  }
}
