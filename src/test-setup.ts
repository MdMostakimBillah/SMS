import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Provide safe defaults for Next.js App Router hooks in Vitest jsdom tests.
// Tests using <MemoryRouter> or standalone renders resolve via src/lib/router.tsx.
vi.mock('next/navigation', () => ({
  useRouter: () => null,
  usePathname: () => null,
  useSearchParams: () => null,
  useParams: () => ({}),
}))
