import { useId } from 'react'
import {
  BRAND_LOGO_LOOP,
  BRAND_LOGO_SHAPES,
  BRAND_LOGO_STROKE_WIDTH,
  BRAND_LOGO_VIEWBOX,
  brandLogoAnimationCSS,
} from '@/lib/brandLogo'

interface Props {
  /** Rendered width/height in px (or any CSS size string). */
  size?: number | string
  className?: string
  /** Disable the animation and render the settled stroked squares only. */
  static?: boolean
  title?: string
}

/**
 * Animated EduTech brand logo.
 *
 * The draw-on / reverse-hide animation is defined once in `@/lib/brandLogo`
 * (`brandLogoAnimationCSS`); this component picks a per-instance namespace so
 * several logos can share a page without colliding keyframes.
 *
 * Honors `prefers-reduced-motion` (renders both squares settled).
 */
export function BrandLogo({ size = 32, className, static: isStatic = false, title }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '') || 'bl0'
  const root = `bl_${uid}`
  const style = isStatic ? null : brandLogoAnimationCSS(uid, BRAND_LOGO_LOOP)

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={BRAND_LOGO_VIEWBOX}
      width={size}
      height={size}
      className={className ? `${className} ${root}` : root}
      role="img"
      aria-label={title || 'SOMONNOY logo'}
    >
      {title ? <title>{title}</title> : null}
      {style ? <style>{style}</style> : null}

      {BRAND_LOGO_SHAPES.map((s) =>
        isStatic ? (
          <path
            key={s.key}
            d={s.d}
            fill="none"
            stroke={s.color}
            strokeWidth={BRAND_LOGO_STROKE_WIDTH}
            strokeLinejoin="miter"
            strokeMiterlimit={10}
          />
        ) : (
          <path
            key={s.key}
            className={`sq ${s.key}`}
            pathLength={1}
            d={s.d}
          />
        )
      )}
    </svg>
  )
}
