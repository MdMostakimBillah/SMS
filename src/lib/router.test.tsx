import { useEffect, useRef } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import {
  BrowserRouter,
  Link,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from './router'

describe('BrowserRouter SPA navigation', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/i/demo/admin/dashboard')
  })

  it('keeps parent layout mounted when navigating across child routes', () => {
    const layoutMountSpy = vi.fn()
    const layoutUnmountSpy = vi.fn()

    function Layout() {
      const mountCount = useRef(0)
      useEffect(() => {
        mountCount.current += 1
        layoutMountSpy(mountCount.current)
        return () => layoutUnmountSpy()
      }, [])

      return (
        <div>
          <nav>
            <Link to="/i/demo/admin/students" state={{ from: 'sidebar' }}>
              Students
            </Link>
            <Link to="/i/demo/admin/teachers">Teachers</Link>
          </nav>
          <Outlet />
        </div>
      )
    }

    function Dashboard() {
      const navigate = useNavigate()
      return (
        <div>
          <span data-testid="page">Dashboard</span>
          <button
            type="button"
            onClick={() => navigate('/i/demo/admin/students', { state: { via: 'button' } })}
          >
            Go Students
          </button>
        </div>
      )
    }

    function Students() {
      const location = useLocation()
      const [searchParams, setSearchParams] = useSearchParams()
      return (
        <div>
          <span data-testid="page">Students</span>
          <span data-testid="state">{JSON.stringify(location.state)}</span>
          <span data-testid="query">{searchParams.get('tab') || 'all'}</span>
          <button type="button" onClick={() => setSearchParams({ tab: 'active' })}>
            Filter Active
          </button>
        </div>
      )
    }

    function Teachers() {
      return <span data-testid="page">Teachers</span>
    }

    render(
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/i/:slug/:role/dashboard" element={<Dashboard />} />
            <Route path="/i/:slug/:role/students" element={<Students />} />
            <Route path="/i/:slug/:role/teachers" element={<Teachers />} />
          </Route>
        </Routes>
      </BrowserRouter>
    )

    expect(screen.getByTestId('page')).toHaveTextContent('Dashboard')
    expect(layoutMountSpy).toHaveBeenCalledTimes(1)
    expect(layoutUnmountSpy).not.toHaveBeenCalled()

    // Click Link -> should navigate in-memory via pushState without remounting Layout
    fireEvent.click(screen.getByRole('link', { name: 'Students' }))
    expect(screen.getByTestId('page')).toHaveTextContent('Students')
    expect(window.location.pathname).toBe('/i/demo/admin/students')
    expect(screen.getByTestId('state')).toHaveTextContent('{"from":"sidebar"}')
    expect(layoutMountSpy).toHaveBeenCalledTimes(1)
    expect(layoutUnmountSpy).not.toHaveBeenCalled()

    // Update query params -> Layout and Students remain mounted
    fireEvent.click(screen.getByRole('button', { name: 'Filter Active' }))
    expect(window.location.search).toBe('?tab=active')
    expect(screen.getByTestId('query')).toHaveTextContent('active')
    expect(layoutMountSpy).toHaveBeenCalledTimes(1)

    // Navigate to Teachers -> Layout remains mounted
    fireEvent.click(screen.getByRole('link', { name: 'Teachers' }))
    expect(screen.getByTestId('page')).toHaveTextContent('Teachers')
    expect(window.location.pathname).toBe('/i/demo/admin/teachers')
    expect(layoutMountSpy).toHaveBeenCalledTimes(1)
    expect(layoutUnmountSpy).not.toHaveBeenCalled()
  })

  it('syncs location on browser popstate without remounting', () => {
    function Probe() {
      const location = useLocation()
      return <span data-testid="loc">{`${location.pathname}${location.search}`}</span>
    }

    render(
      <BrowserRouter>
        <Probe />
      </BrowserRouter>
    )

    expect(screen.getByTestId('loc')).toHaveTextContent('/i/demo/admin/dashboard')

    act(() => {
      window.history.replaceState({ __edutechState: null }, '', '/i/demo/admin/finance?view=dues')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(screen.getByTestId('loc')).toHaveTextContent('/i/demo/admin/finance?view=dues')
  })

  it('does not hijack modified clicks on Link (e.g. Ctrl+Click / Cmd+Click)', () => {
    render(
      <BrowserRouter>
        <Link to="/i/demo/admin/students">Students</Link>
      </BrowserRouter>
    )

    const link = screen.getByRole('link', { name: 'Students' })
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })
    link.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(window.location.pathname).toBe('/i/demo/admin/dashboard')
  })
})
