/**
 * ResourceDial.jsx
 *
 * A physical-style EP / AP dial that "sits on the table" on top of the
 * rectangular Energy/Ability Points zone of the mat.
 *
 * It is NOT clipped to a circle and has no frame or overlay text. It is two
 * stacked images, exactly like the real tabletop dial:
 *   • the numbered back plate (0–19), which rotates counter-clockwise 18° per
 *     point so the current number lines up under the notch
 *   • the Pokémon-art dial face, which has a window notch at the bottom and
 *     never moves (always upright)
 *
 * Props
 * ─────
 * pokemonId {string}  'charizard' | 'gengar' | 'pikachu' | 'umbreon'
 * type      {string}  'ep' | 'ap'
 * value     {number}  current EP / AP
 */
import Tooltip from './Tooltip'

const DIAL_MIN = 0
const DIAL_MAX = 19 // the printed plate runs 0–19

export default function ResourceDial({ pokemonId, type, value = 0 }) {
  const shown   = Math.max(DIAL_MIN, Math.min(DIAL_MAX, value))
  const isEp    = type === 'ep'
  const bgSrc   = `/assets/optimized/dials/${pokemonId}sDialBackground.webp`
  const faceSrc = `/assets/optimized/dials/${pokemonId}s${isEp ? 'Ep' : 'Ap'}Dial.webp`
  const title   = isEp ? 'Energy Points (EP)' : 'Ability Points (AP)'

  const tip = (
    <div>
      <div className="font-bold text-white mb-1">{title}: {value}</div>
      {isEp ? (
        <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
          <li>• Place a move: <b>2 EP</b></li>
          <li>• Draw an extra card: <b>3 EP</b></li>
          <li>• Refine (top 3, keep 1): <b>5 EP</b></li>
          <li>• Leveling up uses EP + 5 AP</li>
          <li>• Upkeep: gain <b>3 EP</b></li>
          <li>• Dealing damage: gain <b>1 EP</b></li>
          <li>• Exchange up to 5 points per turn (AP ↔ EP)</li>
        </ul>
      ) : (
        <ul className="text-white/60 text-[10px] space-y-0.5 leading-snug">
          <li>• Perform attacks and use defense moves (listed AP cost)</li>
          <li>• Activate move abilities</li>
          <li>• Leveling up uses EP + 5 AP</li>
          <li>• Upkeep: gain <b>2 AP</b></li>
          <li>• Placing a move: gain <b>1 AP</b></li>
          <li>• Exchange up to 5 points per turn (AP ↔ EP)</li>
        </ul>
      )}
    </div>
  )

  return (
    <Tooltip content={tip} side="top" maxW={260}>
      <div
        role="img"
        aria-label={`${title}: ${value}`}
        className="relative cursor-default"
        style={{
          // A little bigger than the printed EP / AP box; two dials still stay
          // inside the mat and clear of the defense card slot next to them.
          width: '56%',
          flexShrink: 0,
          aspectRatio: '1 / 1',
          filter: 'drop-shadow(0 5px 6px rgba(0,0,0,0.55))',
        }}
      >
        {/* Numbered plate — turns so the current number sits under the notch */}
        <img
          src={bgSrc}
          alt=""
          className="absolute inset-0 w-full h-full transition-transform duration-500"
          style={{ transform: `rotate(${-shown * 18}deg)` }}
          draggable={false}
        />
        {/* Pokémon face with the window notch — always upright */}
        <img
          src={faceSrc}
          alt=""
          className="absolute inset-0 w-full h-full"
          draggable={false}
        />
      </div>
    </Tooltip>
  )
}
