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
import { useState, useRef } from 'react'
import { createPortal } from 'react-dom'

export default function Tooltip({ content, children, side = 'top', maxW = 220 }) {
  const [pos, setPos] = useState(null)
  const ref = useRef(null)

  if (!content) return children

  function handleMouseMove(e) {
    setPos({ x: e.clientX, y: e.clientY })
  }
  function handleMouseLeave() {
    setPos(null)
  }

  const OFFSET = 14

  let tipStyle = {}
  if (pos) {
    if (side === 'top') {
      tipStyle = {
        left: pos.x,
        top:  pos.y - OFFSET,
        transform: 'translate(-50%, -100%)',
      }
    } else if (side === 'bottom') {
      tipStyle = {
        left: pos.x,
        top:  pos.y + OFFSET,
        transform: 'translate(-50%, 0)',
      }
    } else if (side === 'left') {
      tipStyle = {
        left: pos.x - OFFSET,
        top:  pos.y,
        transform: 'translate(-100%, -50%)',
      }
    } else {
      tipStyle = {
        left: pos.x + OFFSET,
        top:  pos.y,
        transform: 'translate(0, -50%)',
      }
    }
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
          className="
            fixed z-[9999] pointer-events-none
            px-2.5 py-2 rounded-lg
            bg-black/90 border border-white/20
            text-white text-xs leading-snug
            shadow-2xl backdrop-blur-sm
          "
          style={{ ...tipStyle, maxWidth: maxW }}
        >
          {content}
        </div>,
        document.body
      )}
    </>
  )
}
