import { notFound } from 'next/navigation'
import ClientShellLoader from '../ClientShellLoader'

export const dynamic = 'force-dynamic'

export default async function CatchAllPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>
}) {
  const { slug } = await params
  if (slug?.[0] === '_next') {
    notFound()
  }
  return <ClientShellLoader />
}
