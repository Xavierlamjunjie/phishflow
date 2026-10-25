import { LayoutPreview } from '@/ui/LayoutPreview'
import { TokensPreview } from '@/ui/TokensPreview'

// TEMPORARY: `?tokens` shows the design-token preview and `?layout` the static dashboard layout (Task 9).
// Both are removed in Task 9 Step 5.
const params = new URLSearchParams(window.location.search)

export function App() {
  if (params.has('tokens')) return <TokensPreview />
  if (params.has('layout')) return <LayoutPreview />
  return (
    <main className="flex h-screen items-center justify-center">
      <h1 className="text-2xl font-semibold">PhishFlow</h1>
    </main>
  )
}
