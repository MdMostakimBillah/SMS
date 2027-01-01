import ClientShellLoader from '../ClientShellLoader'

export const dynamic = 'force-static'
export const revalidate = false
export const dynamicParams = true

export function generateStaticParams() {
  return [{ slug: [] }]
}

export default function CatchAllPage() {
  return <ClientShellLoader />
}
