import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { useQueryView } from './useQueryView'

const TEST_VIEWS = ['overview', 'routine', 'overdue'] as const
type TestView = (typeof TEST_VIEWS)[number]

function ViewHarness({ paramName = 'view' }: { paramName?: string }) {
  const [active, setActive] = useQueryView<TestView>('overview', TEST_VIEWS, paramName)
  return (
    <div>
      <span data-testid="active-view">{active}</span>
      <button type="button" onClick={() => setActive('routine')}>
        Go Routine
      </button>
      <button type="button" onClick={() => setActive('overdue')}>
        Go Overdue
      </button>
      <button type="button" onClick={() => setActive('overview')}>
        Go Overview
      </button>
    </div>
  )
}

function RouterHarness() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <div>
      <span data-testid="route-url">{`${location.pathname}${location.search}`}</span>
      <ViewHarness />
      <button type="button" onClick={() => navigate('/classes?view=overdue')}>
        External Overdue
      </button>
      <button type="button" onClick={() => navigate('/classes?tab=routine')}>
        External Tab Fallback
      </button>
      <button type="button" onClick={() => navigate('/classes')}>
        External Reset
      </button>
    </div>
  )
}

describe('useQueryView', () => {
  it('works cleanly with local state when rendered outside a React Router', () => {
    render(<ViewHarness />)
    expect(screen.getByTestId('active-view')).toHaveTextContent('overview')

    fireEvent.click(screen.getByRole('button', { name: 'Go Routine' }))
    expect(screen.getByTestId('active-view')).toHaveTextContent('routine')
  })

  it('initializes from ?view= query param and updates URL and external navigation inside Router', () => {
    render(
      <MemoryRouter initialEntries={['/classes?view=routine']}>
        <RouterHarness />
      </MemoryRouter>
    )

    expect(screen.getByTestId('active-view')).toHaveTextContent('routine')

    fireEvent.click(screen.getByRole('button', { name: 'Go Overdue' }))
    expect(screen.getByTestId('active-view')).toHaveTextContent('overdue')
    expect(screen.getByTestId('route-url')).toHaveTextContent('/classes?view=overdue')

    fireEvent.click(screen.getByRole('button', { name: 'Go Overview' }))
    expect(screen.getByTestId('active-view')).toHaveTextContent('overview')
    expect(screen.getByTestId('route-url')).toHaveTextContent('/classes')

    fireEvent.click(screen.getByRole('button', { name: 'External Overdue' }))
    expect(screen.getByTestId('active-view')).toHaveTextContent('overdue')

    fireEvent.click(screen.getByRole('button', { name: 'External Tab Fallback' }))
    expect(screen.getByTestId('active-view')).toHaveTextContent('routine')

    fireEvent.click(screen.getByRole('button', { name: 'External Reset' }))
    expect(screen.getByTestId('active-view')).toHaveTextContent('overview')
  })
})
