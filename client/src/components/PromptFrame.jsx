/**
 * PromptFrame.jsx
 *
 * The one look shared by EVERY prompt (phase tips, refused moves, confirmations, card questions,
 * Synchronize, tutorial finish): the Pikachu-in-a-Poké-Ball picture, dimmed so text stays readable,
 * with a rounded gold stroke. Colours are taken from the picture (navy background, Poké Ball red,
 * Pikachu yellow).
 *
 * Props:
 *   onClose   backdrop click / ✕ / Escape handler; omit for prompts that must be answered
 *   z         z-index class of the backdrop
 *   maxW      Tailwind max-width class of the card
 *   label     aria-label
 */
import { useEffect } from 'react'
import { PROMPT_COLOURS } from '../data/promptStyle'

const IMAGE = "url('/assets/optimized/promptImage/pikachuInPokeball.webp')"
const DIM = 'linear-gradient(rgba(8,14,30,0.62), rgba(8,14,30,0.78))'

export default function PromptFrame({
  children, onClose, z = 'z-[9700]', maxW = 'max-w-sm', label, backdrop = 'bg-black/60', dataAttrs = {},
}) {
  useEffect(() => {
    if (!onClose) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className={`fixed inset-0 ${z} flex items-center justify-center ${backdrop} p-4`} onClick={onClose} {...dataAttrs}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`relative w-full ${maxW} max-h-[88vh] overflow-y-auto rounded-3xl p-5 shadow-2xl`}
        style={{
          backgroundImage: `${DIM}, ${IMAGE}`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          border: `3px solid ${PROMPT_COLOURS.stroke}`,
          boxShadow: `0 0 22px ${PROMPT_COLOURS.stroke}55, 0 18px 40px rgba(0,0,0,0.6)`,
          color: PROMPT_COLOURS.text,
          textShadow: '0 1px 2px rgba(0,0,0,0.7)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            autoFocus
            className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-white/15 text-white font-black hover:bg-white/30 leading-none"
          >
            X
          </button>
        )}
        {children}
      </div>
    </div>
  )
}

export function PromptTitle({ children, error = false }) {
  return (
    <div className="text-lg font-black mb-2 pr-6" style={{ color: error ? '#fca5a5' : PROMPT_COLOURS.title }}>
      {children}
    </div>
  )
}
