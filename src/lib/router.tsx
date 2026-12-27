'use client'

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'

export interface RouterLocation {
  pathname: string
  search: string
  hash: string
  state: unknown
}

export interface NavigateOptions {
  replace?: boolean
  state?: unknown
}

export type NavigateFunction = {
  (to: string, options?: NavigateOptions): void
  (delta: number): void
}

interface RouterAdapterContextValue {
  location: RouterLocation
  navigate: NavigateFunction
  isTestMemoryRouter: boolean
}

const RouterAdapterContext = createContext<RouterAdapterContextValue | null>(null)
const ParamsContext = createContext<Record<string, string | undefined>>({})
const OutletContext = createContext<ReactNode>(null)

// Stores transient navigation state (e.g., navigate('/students/update', { state: { studentId } }))
// across client-side SPA transitions.
let lastNavigationState: { pathname: string; state: unknown } | null = null

function parseUrlParts(raw: string): { pathname: string; search: string; hash: string } {
  const hashIdx = raw.indexOf('#')
  const hash = hashIdx >= 0 ? raw.slice(hashIdx) : ''
  const withoutHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw
  const searchIdx = withoutHash.indexOf('?')
  const search = searchIdx >= 0 ? withoutHash.slice(searchIdx) : ''
  const pathname = (searchIdx >= 0 ? withoutHash.slice(0, searchIdx) : withoutHash) || '/'
  return { pathname, search, hash }
}

function readWindowLocation(): RouterLocation {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '', hash: '', state: null }
  }
  const pathname = window.location.pathname || '/'
  const search = window.location.search || ''
  const hash = window.location.hash || ''
  const historyState = window.history.state as { __edutechState?: unknown } | null
  const state =
    historyState && '__edutechState' in historyState
      ? (historyState.__edutechState ?? null)
      : lastNavigationState && lastNavigationState.pathname === pathname
        ? lastNavigationState.state
        : null
  return { pathname, search, hash, state }
}

function resolveTargetUrl(to: string, currentPathname: string, currentSearch: string): string {
  if (to.startsWith('?')) return `${currentPathname}${to}`
  if (to.startsWith('#')) return `${currentPathname}${currentSearch}${to}`
  return to
}

function isExternalHref(to: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(to)
}

/**
 * Client-side History API router for the Next.js-hosted SPA.
 * Updates the browser URL with `window.history.pushState`/`replaceState`
 * without triggering Next.js RSC roundtrips or remounting the catch-all shell.
 */
export function BrowserRouter({ children }: { children: ReactNode }) {
  const existing = useContext(RouterAdapterContext)
  if (existing) {
    return <>{children}</>
  }
  return <BrowserRouterProvider>{children}</BrowserRouterProvider>
}

function BrowserRouterProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<RouterLocation>(() => readWindowLocation())

  useEffect(() => {
    const syncFromWindow = () => {
      const nextLoc = readWindowLocation()
      lastNavigationState =
        nextLoc.state !== null ? { pathname: nextLoc.pathname, state: nextLoc.state } : null
      setLocation(nextLoc)
    }

    window.addEventListener('popstate', syncFromWindow)
    window.addEventListener('hashchange', syncFromWindow)
    return () => {
      window.removeEventListener('popstate', syncFromWindow)
      window.removeEventListener('hashchange', syncFromWindow)
    }
  }, [])

  const navigate = useCallback<NavigateFunction>((toOrDelta: string | number, options?: NavigateOptions) => {
    if (typeof toOrDelta === 'number') {
      if (typeof window !== 'undefined') {
        window.history.go(toOrDelta)
      }
      return
    }

    if (typeof window !== 'undefined' && isExternalHref(toOrDelta)) {
      window.location.assign(toOrDelta)
      return
    }

    const curPathname = typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
    const curSearch = typeof window !== 'undefined' ? window.location.search || '' : ''
    const target = resolveTargetUrl(toOrDelta, curPathname, curSearch)
    const parsed = parseUrlParts(target)
    const nextState = options && 'state' in options ? (options.state ?? null) : null
    lastNavigationState = options && 'state' in options ? { pathname: parsed.pathname, state: nextState } : null

    if (typeof window !== 'undefined') {
      const payload = { __edutechState: nextState }
      if (options?.replace) {
        window.history.replaceState(payload, '', target)
      } else {
        window.history.pushState(payload, '', target)
      }
    }

    setLocation({ ...parsed, state: nextState })
  }, [])

  const value = useMemo<RouterAdapterContextValue>(
    () => ({
      location,
      navigate,
      isTestMemoryRouter: false,
    }),
    [location, navigate]
  )

  return <RouterAdapterContext.Provider value={value}>{children}</RouterAdapterContext.Provider>
}

export function MemoryRouter({
  initialEntries = ['/'],
  children,
}: {
  initialEntries?: string[]
  children: ReactNode
}) {
  const [history, setHistory] = useState<{ entries: RouterLocation[]; index: number }>(() => ({
    entries: initialEntries.map((entry) => ({ ...parseUrlParts(entry), state: null })),
    index: Math.max(0, initialEntries.length - 1),
  }))

  const navigate = useCallback<NavigateFunction>((toOrDelta: string | number, options?: NavigateOptions) => {
    setHistory((prev) => {
      if (typeof toOrDelta === 'number') {
        const nextIdx = Math.max(0, Math.min(prev.entries.length - 1, prev.index + toOrDelta))
        return { ...prev, index: nextIdx }
      }
      const base = prev.entries[prev.index]
      const target = resolveTargetUrl(toOrDelta, base.pathname, base.search)
      const parsed = parseUrlParts(target)
      const nextLoc: RouterLocation = { ...parsed, state: options?.state ?? null }
      if (options?.replace) {
        const copy = prev.entries.slice()
        copy[prev.index] = nextLoc
        return { entries: copy, index: prev.index }
      }
      const nextEntries = prev.entries.slice(0, prev.index + 1)
      nextEntries.push(nextLoc)
      return { entries: nextEntries, index: nextEntries.length - 1 }
    })
  }, [])

  const current = history.entries[history.index] || { pathname: '/', search: '', hash: '', state: null }

  const value = useMemo<RouterAdapterContextValue>(
    () => ({
      location: current,
      navigate,
      isTestMemoryRouter: true,
    }),
    [current, navigate]
  )

  return <RouterAdapterContext.Provider value={value}>{children}</RouterAdapterContext.Provider>
}

export function useLocation(): RouterLocation {
  const adapter = useContext(RouterAdapterContext)

  if (adapter) {
    return adapter.location
  }

  return readWindowLocation()
}

export function useNavigate(): NavigateFunction {
  const adapter = useContext(RouterAdapterContext)

  return useCallback<NavigateFunction>(
    (toOrDelta: string | number, options?: NavigateOptions) => {
      if (adapter) {
        if (typeof toOrDelta === 'number') {
          adapter.navigate(toOrDelta)
        } else {
          adapter.navigate(toOrDelta, options)
        }
        return
      }

      if (typeof toOrDelta === 'number') {
        if (typeof window !== 'undefined') {
          window.history.go(toOrDelta)
        }
        return
      }

      const curPathname = typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
      const curSearch = typeof window !== 'undefined' ? window.location.search || '' : ''
      const target = resolveTargetUrl(toOrDelta, curPathname, curSearch)
      const parsed = parseUrlParts(target)
      const nextState = options && 'state' in options ? (options.state ?? null) : null
      lastNavigationState = options && 'state' in options ? { pathname: parsed.pathname, state: nextState } : null

      if (typeof window !== 'undefined') {
        const payload = { __edutechState: nextState }
        if (options?.replace) {
          window.history.replaceState(payload, '', target)
        } else {
          window.history.pushState(payload, '', target)
        }
      }
    },
    [adapter]
  )
}

export function useParams<T extends Record<string, string | undefined> = Record<string, string | undefined>>(): T {
  return useContext(ParamsContext) as T
}

export function useSearchParams(): [
  URLSearchParams,
  (
    nextInit:
      | URLSearchParams
      | Record<string, string>
      | string
      | ((prev: URLSearchParams) => URLSearchParams),
    options?: { replace?: boolean }
  ) => void,
] {
  const location = useLocation()
  const navigate = useNavigate()

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search])

  const setSearchParams = useCallback(
    (
      nextInit:
        | URLSearchParams
        | Record<string, string>
        | string
        | ((prev: URLSearchParams) => URLSearchParams),
      options?: { replace?: boolean }
    ) => {
      const current = new URLSearchParams(location.search)
      let resolved: URLSearchParams
      if (typeof nextInit === 'function') {
        resolved = nextInit(current)
      } else if (nextInit instanceof URLSearchParams) {
        resolved = nextInit
      } else {
        resolved = new URLSearchParams(nextInit)
      }
      const query = resolved.toString()
      const nextUrl = `${location.pathname}${query ? `?${query}` : ''}${location.hash}`
      navigate(nextUrl, { replace: options?.replace ?? true })
    },
    [location.pathname, location.search, location.hash, navigate]
  )

  return [searchParams, setSearchParams]
}

export function useRouterAvailability(): boolean {
  const adapter = useContext(RouterAdapterContext)
  return Boolean(adapter)
}

export function Navigate({
  to,
  replace = false,
  state,
}: {
  to: string
  replace?: boolean
  state?: unknown
}) {
  const navigate = useNavigate()
  useEffect(() => {
    navigate(to, { replace, state })
  }, [navigate, to, replace, state])
  return null
}

type LinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  to: string
  replace?: boolean
  state?: unknown
}

export function Link({ to, replace, state, onClick, target, children, ...rest }: LinkProps) {
  const navigate = useNavigate()

  return (
    <a
      href={to}
      target={target}
      onClick={(e) => {
        onClick?.(e)
        if (
          !e.defaultPrevented &&
          !target &&
          e.button === 0 &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.shiftKey &&
          !e.altKey &&
          !isExternalHref(to)
        ) {
          e.preventDefault()
          navigate(to, { replace, state })
        }
      }}
      {...rest}
    >
      {children}
    </a>
  )
}

type NavLinkProps = Omit<LinkProps, 'className'> & {
  className?: string | ((props: { isActive: boolean }) => string)
  end?: boolean
}

export function NavLink({ to, className, end = false, ...rest }: NavLinkProps) {
  const location = useLocation()
  const targetPath = parseUrlParts(to).pathname
  const isActive = end
    ? location.pathname === targetPath
    : location.pathname === targetPath || location.pathname.startsWith(`${targetPath}/`)

  const resolvedClass = typeof className === 'function' ? className({ isActive }) : className
  return <Link to={to} className={resolvedClass} {...rest} />
}

export function Outlet() {
  return <>{useContext(OutletContext)}</>
}

export interface RouteProps {
  path?: string
  element?: ReactNode
  children?: ReactNode
  index?: boolean
}

export function Route(_props: RouteProps) {
  return null
}

interface CompiledBranch {
  path?: string
  elements: ReactNode[]
  score: number
}

function scoreSegment(seg: string): number {
  if (seg === '*') return 1
  if (seg.startsWith(':')) return 3
  return 10
}

function matchPathPattern(
  pattern: string,
  pathname: string
): { params: Record<string, string | undefined>; score: number } | null {
  const cleanPattern = pattern.replace(/\/+$/, '') || '/'
  const cleanPath = pathname.replace(/\/+$/, '') || '/'

  if (cleanPattern === '*') {
    return { params: { '*': cleanPath.slice(1) }, score: 1 }
  }
  if (cleanPattern === '/' && cleanPath === '/') {
    return { params: {}, score: 1000 }
  }

  const pSegs = cleanPattern === '/' ? [] : cleanPattern.slice(1).split('/')
  const uSegs = cleanPath === '/' ? [] : cleanPath.slice(1).split('/')

  const hasWildcard = pSegs.length > 0 && pSegs[pSegs.length - 1] === '*'
  if (!hasWildcard && pSegs.length !== uSegs.length) return null
  if (hasWildcard && uSegs.length < pSegs.length - 1) return null

  const params: Record<string, string | undefined> = {}
  let score = pSegs.length * 100

  for (let i = 0; i < pSegs.length; i++) {
    const pSeg = pSegs[i]
    if (pSeg === '*') {
      params['*'] = uSegs.slice(i).join('/')
      score += 1
      break
    }
    const uSeg = uSegs[i]
    if (pSeg.startsWith(':')) {
      const paramName = pSeg.slice(1)
      params[paramName] = decodeURIComponent(uSeg)
      score += 3
    } else if (pSeg === uSeg) {
      score += scoreSegment(pSeg) * 10
    } else {
      return null
    }
  }

  return { params, score }
}

function collectBranches(children: ReactNode, parentElements: ReactNode[] = []): CompiledBranch[] {
  const branches: CompiledBranch[] = []

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<RouteProps>(child)) return
    if (child.type === React.Fragment) {
      branches.push(...collectBranches(child.props.children, parentElements))
      return
    }

    const { path, element, children: nested } = child.props
    const nextElements = element !== undefined ? [...parentElements, element] : parentElements

    if (nested) {
      branches.push(...collectBranches(nested, nextElements))
    }

    if (path !== undefined) {
      branches.push({
        path,
        elements: nextElements,
        score: path === '*' ? 0 : 1,
      })
    }
  })

  return branches
}

export function Routes({ children }: { children: ReactNode }) {
  const location = useLocation()

  const match = useMemo(() => {
    const branches = collectBranches(children)
    let best: { branch: CompiledBranch; params: Record<string, string | undefined>; score: number } | null = null

    for (const branch of branches) {
      if (branch.path === undefined) continue
      const res = matchPathPattern(branch.path, location.pathname)
      if (!res) continue
      if (!best || res.score > best.score) {
        best = { branch, params: res.params, score: res.score }
      }
    }
    return best
  }, [children, location.pathname])

  if (!match) return null

  // Render elements from innermost to outermost via OutletContext
  let node: ReactNode = null
  for (let i = match.branch.elements.length - 1; i >= 0; i--) {
    const el = match.branch.elements[i] as ReactElement
    node = <OutletContext.Provider value={node}>{el}</OutletContext.Provider>
  }

  return <ParamsContext.Provider value={match.params}>{node}</ParamsContext.Provider>
}
