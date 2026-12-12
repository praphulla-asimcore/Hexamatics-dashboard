import { NavBar } from '@/components/NavBar'
import { ConsolidationClient } from '@/components/consol/ConsolidationClient'

export const dynamic = 'force-dynamic'

export default function ConsolidationPage() {
  // Auth is handled by middleware; write actions are checked again by the API (admin only).
  return (
    <div className="min-h-screen">
      <NavBar />
      <ConsolidationClient />
    </div>
  )
}
