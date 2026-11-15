/**
 * TokenBadge.jsx
 *
 * Renders a single status/token icon using the tokens-sprite.webp sheet
 * or the individual token WebP images.
 *
 * Props
 * ─────
 * tokenId   {string}  camelCase token id from cards.json  e.g. 'burn', 'apBoost'
 * size      {number}  pixel size (default 32)
 * count     {number}  optional stack count badge (shown for 'bleed')
 * onClick   {fn}      optional click handler
 * className {string}  extra classes
 */
export default function TokenBadge({
  tokenId,
  size      = 32,
  count     = 1,
  onClick,
  className = '',
}) {
  const src = `/assets/optimized/tokens/${tokenId}.webp`

  return (
    <div
      className={`token-badge relative inline-flex items-center justify-center cursor-pointer ${className}`}
      style={{ width: size, height: size }}
      onClick={() => onClick?.(tokenId)}
      title={tokenId}
    >
      <img
        src={src}
        alt={tokenId}
        className="w-full h-full object-contain rounded-full"
        draggable={false}
      />
      {count > 1 && (
        <span className="
          absolute -top-1 -right-1
          text-[9px] font-bold leading-none
          bg-amber-500 text-black rounded-full
          w-4 h-4 flex items-center justify-center
        ">
          {count}
        </span>
      )}
    </div>
  )
}
