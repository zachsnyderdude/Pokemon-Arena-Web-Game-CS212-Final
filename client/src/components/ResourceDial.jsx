/**
 * ResourceDial.jsx
 *
 * Visual EP / AP dial for a Pokémon.
 * Shows the Pokémon's custom dial image with a numeric overlay.
 *
 * Props
 * ─────
 * pokemonId {string}  'charizard' | 'gengar' | 'pikachu' | 'umbreon'
 * type      {string}  'ep' | 'ap'
 * value     {number}  current value
 * max       {number}  max scale (for the radial progress)
 */
export default function ResourceDial({ pokemonId, type, value, max = 20 }) {
  const pct = Math.min(100, Math.round((value / max) * 100))
  const bgSrc   = `/assets/optimized/dials/${pokemonId}sDialBackground.webp`
  const dialSrc = `/assets/optimized/dials/${pokemonId}s${type === 'ep' ? 'Ep' : 'Ap'}Dial.webp`
  const colour  = type === 'ep' ? 'text-amber-400' : 'text-cyan-400'
  const label   = type === 'ep' ? 'EP' : 'AP'

  return (
    <div className="relative flex flex-col items-center gap-1">
      <div
        className="dial-track relative rounded-full overflow-hidden"
        style={{ width: 64, height: 64, '--pct': pct }}
      >
        {/* Background plate */}
        <img src={bgSrc}   alt="" className="absolute inset-0 w-full h-full object-cover" />
        {/* Dial overlay */}
        <img src={dialSrc} alt="" className="absolute inset-0 w-full h-full object-cover"
          style={{ transform: `rotate(${(pct / 100) * 360}deg)` }} />
        {/* Numeric centre */}
        <div className={`absolute inset-0 flex items-center justify-center font-black text-lg ${colour} drop-shadow-lg`}>
          {value}
        </div>
      </div>
      <span className={`text-[10px] font-bold tracking-widest uppercase ${colour}`}>{label}</span>
    </div>
  )
}
