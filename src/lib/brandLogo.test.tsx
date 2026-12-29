import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import {
  BRAND_LOGO_LOOP,
  BRAND_LOGO_VIEWBOX,
  brandLogoAnimatedSVG,
  brandLogoStaticSVG,
} from './brandLogo'
import { BrandLogo } from '@/components/ui/BrandLogo'

describe('brandLogo', () => {
  it('uses the updated viewBox and 22s loop', () => {
    expect(BRAND_LOGO_VIEWBOX).toBe('275 46 530 531')
    expect(BRAND_LOGO_LOOP).toBe(22)
  })

  it('builds static SVG with both stroked squares', () => {
    const svg = brandLogoStaticSVG(64)
    expect(svg).toContain('viewBox="275 46 530 531"')
    expect(svg).toContain('M493.5 77 H681 V453 H306 V77 Z')
    expect(svg).toContain('M586.5 169 H774 V546 H399 V169 Z')
    expect(svg).toContain('stroke="#30329b"')
    expect(svg).toContain('stroke="#6366f1"')
    expect(svg).toContain('stroke-width="22"')
    expect(svg).not.toContain('@keyframes')
  })

  it('builds animated favicon SVG with sq1 and sq2 22s keyframes', () => {
    const svg = brandLogoAnimatedSVG()
    expect(svg).toContain('viewBox="275 46 530 531"')
    expect(svg).toContain('sq1_fav')
    expect(svg).toContain('sq2_fav')
    expect(svg).toContain('22s linear -11s infinite')
    expect(svg).toContain('prefers-reduced-motion: reduce')
  })

  it('renders React BrandLogo in animated and static modes', () => {
    const { container, rerender } = render(<BrandLogo size={48} title="EduTech" />)
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('viewBox')).toBe('275 46 530 531')
    expect(svg?.querySelectorAll('path.sq')).toHaveLength(2)
    expect(svg?.querySelector('style')?.textContent).toContain('22s linear infinite')

    rerender(<BrandLogo size={48} static />)
    expect(svg?.querySelector('style')).toBeNull()
    const staticPaths = svg?.querySelectorAll('path')
    expect(staticPaths).toHaveLength(2)
    expect(staticPaths?.[0].getAttribute('stroke')).toBe('#30329b')
    expect(staticPaths?.[1].getAttribute('stroke')).toBe('#6366f1')
  })
})
