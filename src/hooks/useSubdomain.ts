import { useMemo } from 'react'
import { useLocation } from '@/lib/router'
import { getBaseDomain } from '@/lib/domain'
import { useSuperAdminStore, type Institution } from '@/store/superAdminStore'

export type AccessMode = 'path' | 'subdomain' | 'custom-domain'

export interface ResolvedInstitution {
  institution: Institution
  mode: AccessMode
  slug: string
}

export function resolveInstitution(
  hostname: string,
  pathname: string,
  institutions: Institution[]
): ResolvedInstitution | null {
  // 1. Check custom domains (most specific)
  const customMatch = institutions.find(
    (inst) => inst.accessModes?.customDomain && hostname === inst.accessModes.customDomain
  )
  if (customMatch) {
    return { institution: customMatch, mode: 'custom-domain', slug: customMatch.slug }
  }

  // 2. Check subdomain (hostname-based)
  const baseDomain = getBaseDomain()
  const normalizedHost = hostname.toLowerCase()
  const isSubdomain = normalizedHost !== baseDomain
    && normalizedHost !== `www.${baseDomain}`
    && !normalizedHost.includes('localhost')
  if (isSubdomain) {
    const subdomain = normalizedHost.replace(`.${baseDomain}`, '').replace('.localhost', '')
    const inst = institutions.find((i) => i.subdomain === subdomain && i.accessModes?.subdomainBased)
    if (inst) return { institution: inst, mode: 'subdomain', slug: inst.slug }
  }

  // 3. Check path-based: /i/:slug
  const pathMatch = pathname.match(/^\/i\/([^/]+)/)
  if (pathMatch) {
    const slug = pathMatch[1]
    const inst = institutions.find((i) => i.slug === slug && i.accessModes?.pathBased)
    if (inst) return { institution: inst, mode: 'path', slug: inst.slug }
  }

  return null
}

export function useSubdomain() {
  const institutions = useSuperAdminStore((s) => s.institutions) ?? []
  const { pathname } = useLocation()

  const result = useMemo(() => {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : ''
    const resolved = resolveInstitution(hostname, pathname, institutions)
    if (resolved) {
      return { isSubdomain: true, institution: resolved.institution, subdomain: resolved.institution.subdomain, resolved }
    }
    return { isSubdomain: false, institution: null, subdomain: null, resolved: null }
  }, [institutions, pathname])

  return result
}
