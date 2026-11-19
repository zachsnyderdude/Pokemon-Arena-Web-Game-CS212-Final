/**
 * CardGridOverlay.jsx
 *
 * A full-screen overlay (like the enlarged-card overlay) that lays a group of cards out side by side,
 * wrapping into rows when there are many. One component serves three jobs:
 *   • viewing a discard pile (yours or the opponent's)         → click a card to enlarge it
 *   • Refine: the top 3 cards of your deck                       → click a card to choose it
 *   • choosing a card for an effect (HM / TM / Poke Ball ...)    → click a card to choose it
 *
 * Props
 * ─────
 * grid  null | {
 *   title:    string
 *   subtitle: string (optional)
 *   cards:    [{ key, card }]            card = card data from cards.json
 *   onPick:   (key, card) => void        when given, cards are choosable (highlighted, "click to choose")
 *   onView:   (card) => void             when given (and no onPick), clicking a card enlarges it
 *   footer:   { label, onClick }         optional extra button (Cancel / No thanks)
 *   onClose:  () => void                 Escape, × and clicking the dark background
 * }
 */
import { useEffect } from 'react'

export default function CardGridOverlay({ grid }) {
  const onClose = grid ? grid.onClose : null
  useEffect(() => {
    if (!onClose) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!grid) return null
  const { title, subtitle, cards, onPick, onView, footer } = grid
  const choosable = !!onPick

  return (
    <div
      className="fixed inset-0 z-[8800] flex flex-col items-center bg-black/80 backdrop-blur-sm p-4"
      onClick={grid.onClose}
      data-card-grid={title}
    >
      <button
        onClick={grid.onClose}
        className="absolute top-3 right-4 text-white/70 hover:text-white text-2xl font-black"
        aria-label="Close"
      >
        ×
      </button>

      <div className="text-center mb-3 mt-1 max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-2xl font-black text-yellow-300">{title}</div>
        {subtitle && <div className="text-sm text-white/80 mt-1">{subtitle}</div>}
        {choosable && <div className="text-xs text-white/60 mt-1">Click a card to choose it.</div>}
      </div>

      <div className="flex-1 min-h-0 w-full overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {cards.length === 0 ? (
          <div className="text-center text-white/60 mt-10">There are no cards here.</div>
        ) : (
          <div className="flex flex-wrap justify-center content-start gap-3 pb-4">
            {cards.map(({ key, card }, i) => (
              <button
                key={`${key}-${i}`}
                type="button"
                data-grid-card={card?.id}
                onClick={() => (choosable ? onPick(key, card) : onView?.(card))}
                className={`relative rounded-xl transition-transform ${choosable || onView ? 'cursor-pointer hover:scale-105 hover:z-10' : 'cursor-default'}`}
                style={{
                  width: 'clamp(110px, 13vw, 200px)',
                  aspectRatio: '750 / 1050',
                  outline: choosable ? '3px solid rgba(250,204,21,0.85)' : 'none',
                  boxShadow: choosable ? '0 0 14px rgba(250,204,21,0.6)' : '0 4px 12px rgba(0,0,0,0.5)',
                }}
              >
                <img src={card?.imagePath} alt={card?.name} draggable={false} className="w-full h-full rounded-xl" />
              </button>
            ))}
          </div>
        )}
      </div>

      {footer && (
        <button
          onClick={(e) => { e.stopPropagation(); footer.onClick() }}
          className="mt-2 px-5 py-2 rounded-lg bg-white/15 text-white font-bold hover:bg-white/25"
        >
          {footer.label}
        </button>
      )}
    </div>
  )
}
