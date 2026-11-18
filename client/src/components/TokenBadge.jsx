/**
 * TokenBadge.jsx
 *
 * Renders a single status/token icon from the individual token WebP images.
 * The hover info tip is provided by the parent (wrap in <Tooltip>).
 *
 * Props
 * ─────
 * tokenId   {string}         camelCase token id from cards.json  e.g. 'burn', 'apBoost'
 * size      {number|string}  pixel size, or a CSS size such as '100%' (default 32)
 * count     {number}         stack count badge (shown when > 1)
 * onClick   {fn}             optional click handler
 * className {string}         extra classes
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
      className={`token-badge relative inline-flex items-center justify-center cursor-default ${className}`}
      style={{ width: size, height: size }}
      onClick={() => onClick?.(tokenId)}
    >
      <img
        src={src}
        alt={tokenId}
        className="w-full h-full object-contain rounded-full drop-shadow-md"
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
