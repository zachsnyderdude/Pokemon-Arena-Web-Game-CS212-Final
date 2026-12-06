/**
 * Tooltip.jsx
 *
 * A universal hover-tooltip that follows the mouse.
 * Used to provide info tips for cards, dials, tokens, mat zones, and HP bars.
 *
 * Usage:
 *   <Tooltip content="Some text or JSX">
 *     <div>hover me</div>
 *   </Tooltip>
 *
 * Props
 * ─────
 * content   {string|ReactNode}  What to display in the tooltip
 * children  {ReactNode}         The trigger element
 * side      {string}            'top'|'bottom'|'left'|'right' (default 'top')
 * maxW      {number}            max width in px (default 220)
 */
import { useState, useRef, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'

const MARGIN = 8     // the tooltip never gets closer than this to a screen edge
const OFFSET = 14    // gap between the mouse and the tooltip

export default function Tooltip({ content, children, side = 'top', maxW = 220 }) {
  const [pos, setPos] = useState(null)
  const ref = useRef(null)
  const tipRef = useRef(null)

  // After it is drawn, measure the tooltip and put it where it is fully on screen: on the asked side of the
  // mouse if it fits, on the opposite side if not, and finally pushed back inside the window.
  useLayoutEffect(() => {
    const el = tipRef.current
    if (!pos || !el) return
    const w = el.offsetWidth, h = el.offsetHeight
    const vw = window.innerWidth, vh = window.innerHeight
    let x, y
    const place = (s) => {
      if (s === 'top')    { x = pos.x - w / 2; y = pos.y - OFFSET - h }
      if (s === 'bottom') { x = pos.x - w / 2; y = pos.y + OFFSET }
      if (s === 'left')   { x = pos.x - OFFSET - w; y = pos.y - h / 2 }
      if (s === 'right')  { x = pos.x + OFFSET;     y = pos.y - h / 2 }
    }
    place(side)
    if (side === 'top'    && y < MARGIN)           place('bottom')
    if (side === 'bottom' && y + h > vh - MARGIN)  place('top')
    if (side === 'left'   && x < MARGIN)           place('right')
    if (side === 'right'  && x + w > vw - MARGIN)  place('left')
    x = Math.max(MARGIN, Math.min(x, vw - w - MARGIN))
    y = Math.max(MARGIN, Math.min(y, vh - h - MARGIN))
    el.style.left = `${x}px`
    el.style.top = `${y}px`
    el.style.visibility = 'visible'
  })

  if (!content) return children

  function handleMouseMove(e) {
    setPos({ x: e.clientX, y: e.clientY })
  }
  function handleMouseLeave() {
    setPos(null)
  }

  return (
    <>
      <div
        ref={ref}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{ display: 'contents' }}
      >
        {children}
      </div>

      {pos && createPortal(
        <div
          ref={tipRef}
          className="
            fixed z-[9999] pointer-events-none
            px-2.5 py-2 rounded-lg
            bg-black/90 border border-white/20
            text-white text-xs leading-snug
            shadow-2xl backdrop-blur-sm
          "
          style={{ left: 0, top: 0, visibility: 'hidden', maxWidth: Math.min(maxW, window.innerWidth - 2 * MARGIN) }}
        >
          {content}
        </div>,
        document.body
      )}
    </>
  )
}
