import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useRouterAvailability } from '@/lib/router'

/**
 * Syncs view/tab selection with a URL query parameter (`?view=` by default, with
 * `?tab=` fallback) when mounted inside a router, and falls back to plain
 * local React state when rendered standalone in isolated tests.
 */
export function useQueryView<T extends string>(
  defaultValue: T,
  validValues: readonly T[],
  paramName = 'view'
): [T, (next: T) => void] {
  const hasRouter = useRouterAvailability()
  const location = useLocation()
  const navigate = useNavigate()
  const search = hasRouter ? location.search : ''

  const validRef = useRef<readonly string[]>(validValues)
  validRef.current = validValues

  const resolveFromSearch = useCallback(
    (rawSearch: string): T | null => {
      if (!rawSearch) return null
      const params = new URLSearchParams(rawSearch)
      const raw = params.get(paramName) ?? (paramName === 'view' ? params.get('tab') : null)
      if (raw && validRef.current.includes(raw)) {
        return raw as T
      }
      return null
    },
    [paramName]
  )

  const [value, setValue] = useState<T>(() => resolveFromSearch(search) ?? defaultValue)
  const lastSearchRef = useRef(search)

  useEffect(() => {
    if (search === lastSearchRef.current) return
    lastSearchRef.current = search
    const matched = resolveFromSearch(search)
    if (matched !== null) {
      setValue(matched)
    } else if (!new URLSearchParams(search).has(paramName)) {
      setValue(defaultValue)
    }
  }, [search, defaultValue, paramName, resolveFromSearch])

  const setView = useCallback(
    (next: T) => {
      if (!validRef.current.includes(next)) return
      setValue(next)

      if (!hasRouter) return

      const params = new URLSearchParams(location.search)
      if (paramName === 'view') params.delete('tab')
      if (next === defaultValue) {
        params.delete(paramName)
      } else {
        params.set(paramName, next)
      }
      const nextQuery = params.toString()
      const nextSearch = nextQuery ? `?${nextQuery}` : ''
      if (nextSearch === location.search) return
      lastSearchRef.current = nextSearch
      navigate(`${location.pathname}${nextSearch}${location.hash}`, {
        replace: true,
        state: location.state,
      })
    },
    [hasRouter, location.pathname, location.search, location.hash, location.state, navigate, paramName, defaultValue]
  )

  return [value, setView]
}
