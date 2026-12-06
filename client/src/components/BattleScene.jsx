/**
 * BattleScene.jsx
 *
 * A small "wild encounter" scene in the top-right corner: both Pokémon as Gen 5 animated sprites on the
 * battle background, an animation for every attack / defense move, and a caption under the scene that
 * names the last move (with damage / block) and stays until the next move replaces it.
 *
 * It only WATCHES the game: `events` come from useGame (data/battleEvents.js), the numbers are the engine's.
 * The game never waits for an animation; if events pile up, older animations are skipped (captions still update).
 */
import { useEffect, useRef, useState } from 'react'
import { SPRITES, STANDS, spriteUrl } from '../data/spriteManifest'
import { ELEMENT_COLOURS, animationFor } from '../data/moveAnimations'
import { playMove, playHit, playBlock, playFaint, playWin, floatText } from '../data/battleChoreography'
import { PROMPT_COLOURS } from '../data/promptStyle'

const other = (side) => (side === 'player' ? 'opponent' : 'player')
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function Actor({ side, pokemonId, mid, img }) {
  const sprite = SPRITES[pokemonId]
  const stand = STANDS[side]
  const size = sprite[stand.facing]
  return (
    <div style={{ position: 'absolute', left: `${stand.x * 100}%`, top: `${stand.y * 100}%`, width: 0, height: 0 }}>
      <div ref={mid} style={{ position: 'absolute', left: 0, top: 0 }}>
        <img
          ref={img}
          src={spriteUrl(pokemonId, stand.facing)}
          alt={sprite.name}
          draggable={false}
          style={{
            position: 'absolute', transform: 'translate(-50%, -100%)', maxWidth: 'none',
            width: `calc(${size.w * stand.scale * sprite.boost} / 256 * 100cqw)`, imageRendering: 'pixelated',
          }}
        />
      </div>
    </div>
  )
}

export default function BattleScene({ events, getCard, playerPokemon, opponentPokemon }) {
  const root = useRef(null)
  const fx = useRef(null)
  const refs = useRef({ player: { mid: { current: null }, img: { current: null } }, opponent: { mid: { current: null }, img: { current: null } } })
  const [caption, setCaption] = useState({ title: 'Battle begins!', detail: '' })
  const seen = useRef(0)
  const queue = useRef([])
  const busy = useRef(false)
  const alive = useRef(true)
  const pokemon = { player: playerPokemon, opponent: opponentPokemon }

  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const actorOf = (side) => ({ mid: refs.current[side].mid.current, img: refs.current[side].img.current })
  const sceneFor = (actorSide) => ({
    root: root.current, fx: fx.current, actor: actorOf(actorSide), target: actorOf(other(actorSide)),
  })

  /* what happened to the defender: hit / block / dodge, numbers, faint, win */
  async function react(ev, defender, skip) {
    const scene = sceneFor(other(defender))      // actor = attacker
    const who = actorOf(defender)
    if (!skip) {
      if (ev.evaded) {
        floatText(scene, who, 'Missed!', '#7cc4ff')
        await playBlock(scene, who)
      } else if (ev.damage > 0) {
        floatText(scene, who, `-${ev.damage}`, '#ff5a5a')
        if (ev.block > 0) setTimeout(() => alive.current && floatText(scene, who, `Blocked ${ev.block}`, '#7cc4ff'), 250)
        await playHit(scene, who, ev.damage >= 6)
      } else {
        floatText(scene, who, ev.block > 0 ? `Blocked ${ev.block}` : 'No damage', '#7cc4ff')
        await playBlock(scene, who)
      }
    }
    if (ev.fainted && alive.current) {
      await playFaint(who)
      await playWin(actorOf(other(defender)))
    }
  }

  async function handle(ev, skip) {
    const sprite = SPRITES[pokemon[ev.side]]
    const move = getCard(ev.moveId)
    if (ev.kind === 'attack' || ev.kind === 'defense') {
      setCaption({ title: `${sprite.name} used ${move?.name ?? ev.moveId}!`, detail: ev.kind === 'defense' ? detailOf(ev) : '' })
    } else {
      setCaption((c) => ({ ...c, detail: detailOf(ev) }))
    }
    if (reduced() || !root.current) return
    if (ev.kind === 'attack' || ev.kind === 'defense') {
      if (!skip) {
        const [choreo, opts] = animationFor(ev.moveId, move)
        const colour = ELEMENT_COLOURS[String(move?.typing || '').toLowerCase()] || '#ffffff'
        await playMove({ choreo, opts, colour, scene: sceneFor(ev.side) })
      }
    }
    if (ev.kind === 'defense' || ev.kind === 'resolve') await react(ev, ev.side, skip)
  }

  async function pump() {
    busy.current = true
    while (queue.current.length && alive.current) {
      const ev = queue.current.shift()
      try { await handle(ev, queue.current.length >= 2) } catch (err) { console.error('battle scene', err) }
    }
    busy.current = false
  }

  useEffect(() => {
    while (seen.current < events.length) queue.current.push(events[seen.current++])
    if (!busy.current) pump()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events])

  return (
    <div
      className="absolute z-20 pointer-events-none select-none"
      style={{ right: 8, top: 58, width: 'clamp(220px, 19vw, 290px)' }}
      data-battle-scene
    >
      <div
        ref={root}
        className="relative overflow-hidden"
        style={{
          aspectRatio: '400 / 238', containerType: 'inline-size', borderRadius: 14,
          border: `3px solid ${PROMPT_COLOURS.stroke}`, boxShadow: `0 0 16px ${PROMPT_COLOURS.stroke}66, 0 8px 20px rgba(0,0,0,0.55)`,
          backgroundImage: "url('/assets/optimized/pokemonScene/battleScene.webp')", backgroundSize: '100% 100%',
        }}
      >
        <Actor side="opponent" pokemonId={opponentPokemon} mid={(el) => { refs.current.opponent.mid.current = el }} img={(el) => { refs.current.opponent.img.current = el }} />
        <Actor side="player" pokemonId={playerPokemon} mid={(el) => { refs.current.player.mid.current = el }} img={(el) => { refs.current.player.img.current = el }} />
        <div ref={fx} className="absolute inset-0" />
      </div>
      <div
        className="mt-1.5 rounded-xl px-2.5 py-1.5 text-center leading-tight"
        style={{
          minHeight: '3.4em', background: 'rgba(8,14,30,0.82)', border: `2px solid ${PROMPT_COLOURS.stroke}88`,
          color: PROMPT_COLOURS.text, fontSize: 15,
        }}
        data-battle-caption
      >
        <div className="font-black" style={{ color: PROMPT_COLOURS.title }}>{caption.title}</div>
        {caption.detail && <div className="opacity-90" style={{ fontSize: 13 }}>{caption.detail}</div>}
      </div>
    </div>
  )
}

function detailOf(ev) {
  if (ev.kind === 'resolve') return ev.damage > 0 ? `No defense: ${ev.damage} damage` : 'No defense: no damage'
  if (ev.evaded) return 'Dodged the attack!'
  const parts = []
  if (ev.block > 0) parts.push(`Blocked ${ev.block}`)
  parts.push(ev.damage > 0 ? `took ${ev.damage} damage` : 'took no damage')
  return parts.join(' · ')
}
