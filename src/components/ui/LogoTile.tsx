import { BrandLogo } from './BrandLogo'
import { useMediaSrc } from '@/hooks/useMediaSrc'

interface Props {
  /** Institution logo URL. Missing or broken URLs fall back to the EduTech brand mark. */
  src?: string | null
  alt?: string
  /** Tailwind size classes — keep them rem-based so the tile scales with the root font-size. */
  className?: string
  /** Corner radius classes. */
  rounded?: string
}

/**
 * Square rounded-corner logo tile used in the sidebar brand area.
 *
 * - Institution logos use `object-cover` inside `overflow-hidden` so they fill the tile cleanly without overflowing.
 * - A broken/missing URL falls back to the local cache, then the brand mark.
 * - The mark fills the tile instead of being a fixed px size, so it stays in
 *   proportion with the surrounding text on large displays (which scale the
 *   root font-size).
 */
export function LogoTile({ src, alt = 'Logo', className = 'w-10 h-10', rounded = 'rounded-lg' }: Props) {
  const { displaySrc, hasImage, onError } = useMediaSrc(src, 'logo')
  const showImg = Boolean(src) && hasImage

  return (
    <div
      className={`${className} ${rounded} shrink-0 overflow-hidden flex items-center justify-center`}
      style={{ background: 'var(--bg-secondary)' }}
    >
      {showImg ? (
        <img
          src={displaySrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={onError}
          className={`w-full h-full object-cover ${rounded} block`}
        />
      ) : (
        <div className="w-full h-full p-1 flex items-center justify-center">
          <BrandLogo size="100%" title={alt} />
        </div>
      )}
    </div>
  )
}
