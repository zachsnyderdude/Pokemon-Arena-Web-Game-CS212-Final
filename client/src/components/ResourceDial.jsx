/**
 * ResourceDial.jsx
 *
 * The EP / AP dial that "sits on the table" on top of the Energy/Ability Points zone of the mat.
 * It is the Pokémon-art dial picture with the current number printed in the middle. The number is the
 * counter: there is no turning plate any more.
 *
 * Props
 * ─────
 * pokemonId {string}  'charizard' | 'gengar' | 'pikachu' | 'umbreon'
 * type      {string}  'ep' | 'ap'
 * value     {number}  current EP / AP
 */
import Tooltip from './Tooltip'

export default function ResourceDial({ pokemonId, type, value = 0 }) {
  const isEp    = type === 'ep'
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
          width: '100%',       // fills its box on the mat (PlayerMat ZONES.epDial / apDial)
          flexShrink: 0,
          aspectRatio: '1 / 1',
          containerType: 'inline-size',
          filter: 'drop-shadow(0 5px 6px rgba(0,0,0,0.55))',
        }}
      >
        <img
          src={faceSrc}
          alt=""
          className="absolute inset-0 w-full h-full"
          draggable={false}
        />
        {/* The counter: the current number in the middle of the dial */}
        <div
          key={value}
          className="dial-number absolute select-none pointer-events-none"
          style={{
            left: '50%', top: '47%', transform: 'translate(-50%, -50%)',
            fontSize: '36cqw', lineHeight: 1, fontWeight: 900, color: '#fff',
            fontFamily: 'inherit', letterSpacing: '-0.02em',
            WebkitTextStroke: '0.07em #05060d', paintOrder: 'stroke fill',
            // a solid dark outline all the way round, then a soft shadow, so the number reads on any art
            textShadow: [
              '0.05em 0 0 #05060d', '-0.05em 0 0 #05060d', '0 0.05em 0 #05060d', '0 -0.05em 0 #05060d',
              '0.04em 0.04em 0 #05060d', '-0.04em 0.04em 0 #05060d', '0.04em -0.04em 0 #05060d', '-0.04em -0.04em 0 #05060d',
              '0 0.08em 0.14em rgba(0,0,0,0.9)',
            ].join(', '),
          }}
        >
          {value}
        </div>
      </div>
    </Tooltip>
  )
}
