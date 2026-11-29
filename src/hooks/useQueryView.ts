import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { UNSAFE_LocationContext, UNSAFE_NavigationContext } from 'react-router-dom'

/**
 * Syncs view/tab selection with a URL query parameter (`?view=` by default, with
 * `?tab=` fallback) when mounted inside React Router, and falls back to plain
 * local React state when rendered standalone in isolated tests.
 */
export function useQueryView<T extends string>(
  defaultValue: T,
  validValues: readonly T[],
  paramName = 'view'
): [T, (next: T) => void] {
  const locationCtx = useContext(UNSAFE_LocationContext)
  const navCtx = useContext(UNSAFE_NavigationContext)
  const search = locationCtx?.location?.search ?? ''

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

      const loc = locationCtx?.location
      const navigator = navCtx?.navigator
      if (!loc || !navigator) return

      const params = new URLSearchParams(loc.search)
      if (paramName === 'view') params.delete('tab')
      if (next === defaultValue) {
        params.delete(paramName)
      } else {
        params.set(paramName, next)
      }
      const nextQuery = params.toString()
      const nextSearch = nextQuery ? `?${nextQuery}` : ''
      if (nextSearch === loc.search) return
      lastSearchRef.current = nextSearch
      navigator.replace(
        {
          pathname: loc.pathname,
          search: nextSearch,
          hash: loc.hash,
        },
        loc.state
      )
    },
    [locationCtx, navCtx, paramName, defaultValue]
  )

  return [value, setView]
}
