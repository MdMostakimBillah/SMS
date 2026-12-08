import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ToggleSwitch } from './ToggleSwitch'

describe('ToggleSwitch', () => {
  it('renders an accessible switch button and invokes onChange with toggled state', () => {
    const onChange = vi.fn()
    render(<ToggleSwitch checked={false} onChange={onChange} ariaLabel="Auto backup" />)

    const sw = screen.getByRole('switch', { name: 'Auto backup' })
    expect(sw).toHaveAttribute('type', 'button')
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(sw.className).toContain('var(--toggle-off')

    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('renders active track color and thumb translation when checked', () => {
    render(<ToggleSwitch checked={true} onChange={vi.fn()} ariaLabel="Push alerts" />)

    const sw = screen.getByRole('switch', { name: 'Push alerts' })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    expect(sw.className).toContain('bg-[var(--brand)]')
    expect(sw.firstElementChild?.className).toContain('translate-x-[1.375rem]')
  })

  it('does not invoke onChange when disabled', () => {
    const onChange = vi.fn()
    render(<ToggleSwitch checked={true} disabled onChange={onChange} ariaLabel="Locked mode" />)

    const sw = screen.getByRole('switch', { name: 'Locked mode' })
    expect(sw).toBeDisabled()
    fireEvent.click(sw)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('supports asSpan decorative mode without rendering a nested button', () => {
    const { container } = render(<ToggleSwitch asSpan checked={true} size="sm" />)
    expect(container.querySelector('button')).toBeNull()
    expect(container.querySelector('span.rounded-full')).toBeInTheDocument()
  })
})
