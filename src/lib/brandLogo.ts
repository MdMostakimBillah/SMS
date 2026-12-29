/**
 * EduTech brand logo — shared path geometry, animation CSS + SVG builders.
 *
 * The React wrapper lives in `src/components/ui/BrandLogo.tsx`, but the geometry
 * and the keyframes live here so that every non-React usage (favicon, PDF
 * branding, print) reuses exactly the same artwork instead of a copy of it.
 *
 * The logo consists of two overlapping stroked squares:
 * - s1 (back square): #30329b
 * - s2 (front square): #6366f1
 */

export const BRAND_LOGO_VIEWBOX = '275 46 530 531'
export const BRAND_LOGO_STROKE_WIDTH = 22

const INDIGO = '#6366f1'
const NAVY = '#30329b'

/** Easing used by every draw-on / undraw step of the animation. */
const CB = 'cubic-bezier(.65,0,.35,1)'

/** Full animation cycle in seconds — ~18.3s hold, 1.0s invisible gap. */
export const BRAND_LOGO_LOOP = 22

/** One square's path geometry. */
export interface BrandShape {
  key: 's1' | 's2'
  color: string
  d: string
}

/** Paint order: back square (s1) first, front square (s2) on top. */
export const BRAND_LOGO_SHAPES: BrandShape[] = [
  {
    key: 's1',
    color: NAVY,
    d: 'M493.5 77 H681 V453 H306 V77 Z',
  },
  {
    key: 's2',
    color: INDIGO,
    d: 'M586.5 169 H774 V546 H399 V169 Z',
  },
]

/**
 * Builds a static (non-animated) inline SVG string — safe for print,
 * PDF iframes and data URIs.
 */
export function brandLogoStaticSVG(size: number | string, className?: string): string {
  const paths = BRAND_LOGO_SHAPES.map(
    (s) =>
      `<path d="${s.d}" fill="none" stroke="${s.color}" stroke-width="${BRAND_LOGO_STROKE_WIDTH}" stroke-linejoin="miter" stroke-miterlimit="10"/>`
  ).join('')
  const cls = className ? ` class="${className}"` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BRAND_LOGO_VIEWBOX}" width="${size}" height="${size}"${cls} role="img" aria-label="SOMONNOY logo">${paths}</svg>`
}

/** data-URI variant, useful for `<img src>` fallbacks. */
export function brandLogoDataURI(size: number | string): string {
  return `data:image/svg+xml,${encodeURIComponent(brandLogoStaticSVG(size))}`
}

/**
 * Builds the `<style>` body for the animated logo:
 * 22s loop: square 1 draws (0-0.8s), square 2 draws (0.55-1.35s) -> holds ->
 * reverse hide (19.65-21.0s) -> 1s invisible pause -> replay.
 *
 * Scoped to `ns` so several `<BrandLogo />` instances can share one page.
 */
export function brandLogoAnimationCSS(ns: string, loop: number, delay = 0): string {
  const root = `bl_${ns}`
  const unq = (s: string) => `${s}_${ns}`
  const anim = (name: string) =>
    `animation: ${unq(name)} ${loop}s linear${delay ? ` ${delay}s` : ''} infinite;`

  return `
      .${root} .sq {
        fill: none;
        stroke-width: ${BRAND_LOGO_STROKE_WIDTH};
        stroke-linejoin: miter;
        stroke-miterlimit: 10;
        stroke-dasharray: 1 1;
        stroke-dashoffset: 1;
      }
      .${root} .s1 { stroke: ${NAVY}; ${anim('sq1')} }
      .${root} .s2 { stroke: ${INDIGO}; ${anim('sq2')} }

      @keyframes ${unq('sq1')} {
        0% { stroke-dashoffset: 1; animation-timing-function: ${CB}; }
        3.6364% { stroke-dashoffset: 0; }
        91.8182% { stroke-dashoffset: 0; animation-timing-function: ${CB}; }
        95.4545% { stroke-dashoffset: 1; }
        100% { stroke-dashoffset: 1; }
      }
      @keyframes ${unq('sq2')} {
        0% { stroke-dashoffset: 1; animation-timing-function: ${CB}; }
        2.5000% { stroke-dashoffset: 1; animation-timing-function: ${CB}; }
        6.1364% { stroke-dashoffset: 0; }
        89.3182% { stroke-dashoffset: 0; animation-timing-function: ${CB}; }
        92.9545% { stroke-dashoffset: 1; }
        100% { stroke-dashoffset: 1; }
      }

      @media (prefers-reduced-motion: reduce) {
        .${root} * { animation: none !important; }
        .${root} .sq { stroke-dashoffset: 0; }
      }
    `
}

export interface BrandLogoAnimatedSVGOptions {
  /** Namespace for classes and `@keyframes` names inside the document. */
  ns?: string
  /** Animation cycle in seconds. Defaults to {@link BRAND_LOGO_LOOP}. */
  loop?: number
  /**
   * Negative `animation-delay` in seconds. Defaults to `-loop / 2` so the very
   * first frame is the settled logo instead of an empty one.
   */
  delay?: number
  /** width/height written on the root `<svg>`. */
  size?: number | string
}

/**
 * Builds a complete, self-contained animated SVG document — the standalone
 * counterpart to the React `BrandLogo`. Used for `public/favicon.svg`, which
 * `next.config.ts` regenerates automatically on build.
 */
export function brandLogoAnimatedSVG(opts: BrandLogoAnimatedSVGOptions = {}): string {
  const {
    ns = 'fav',
    loop = BRAND_LOGO_LOOP,
    delay = -BRAND_LOGO_LOOP / 2,
    size = 530,
  } = opts
  const root = `bl_${ns}`
  const css = brandLogoAnimationCSS(ns, loop, delay)
  const paths = BRAND_LOGO_SHAPES.map(
    (s) => `<path class="sq ${s.key}" pathLength="1" d="${s.d}"/>`
  ).join('')

  return (
    `<svg xmlns="http://www.w3.org/2000/svg"` +
    ` viewBox="${BRAND_LOGO_VIEWBOX}" width="${size}" height="${size}" class="${root}"` +
    ` role="img" aria-label="SOMONNOY logo">` +
    `<style>${css}</style>${paths}</svg>`
  )
}
