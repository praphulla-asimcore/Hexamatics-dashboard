'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { HexaLogo } from '@/components/HexaLogo'

const NAV_LINKS = [
  { href: '/financials', label: 'Financial Statements', icon: 'M4 19V9m6 10V5m6 14v-7m4 7H2' },
  { href: '/consolidation', label: 'Group Consolidation', icon: 'M12 2l9 5v10l-9 5-9-5V7l9-5zm0 6l-4 2.2v4.6l4 2.2 4-2.2v-4.6L12 8z' },
]

function initials(s?: string | null) {
  if (!s) return 'HX'
  const parts = s.split(/[\s@.]+/).filter(Boolean)
  return ((parts[0]?.[0] ?? 'H') + (parts[1]?.[0] ?? '')).toUpperCase()
}

export function NavBar() {
  const pathname = usePathname()
  const { data: session } = useSession()
  const who = session?.user?.name ?? session?.user?.email

  return (
    <nav className="sticky top-0 z-50 px-3 sm:px-5 pt-3 print:hidden">
      <div className="glass-strong glass-edge rounded-2xl max-w-screen-2xl mx-auto h-14 px-3 sm:px-4 flex items-center gap-4 shadow-[0_12px_40px_-12px_rgba(139,24,232,0.45)]">
        <Link href="/financials" className="flex items-center gap-3 flex-shrink-0">
          <HexaLogo className="h-7" />
          <span className="hidden md:flex flex-col leading-none border-l border-white/10 pl-3">
            <span className="hx-label !text-[9px]">Group Finance</span>
            <span className="hx-mono text-[11px] text-gray-400">CFO&nbsp;Console</span>
          </span>
        </Link>

        <div className="flex items-center gap-1 overflow-x-auto">
          {NAV_LINKS.map((link) => {
            const active = pathname.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`relative flex items-center gap-2 px-3 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap transition ${
                  active
                    ? 'text-white bg-gradient-to-r from-hexa-pink/25 via-hexa-purple/25 to-hexa-blue/20 ring-1 ring-white/15 shadow-[0_0_24px_-6px_rgba(176,107,255,0.8)]'
                    : 'text-gray-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <svg viewBox="0 0 24 24" className={`w-4 h-4 ${active ? 'text-fuchsia-300' : 'text-gray-500'}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d={link.icon} />
                </svg>
                {link.label}
                {active && <span className="absolute -bottom-[7px] left-1/2 -translate-x-1/2 h-[2px] w-8 rounded-full bg-gradient-to-r from-hexa-pink via-hexa-purple to-cyan-400" />}
              </Link>
            )
          })}
        </div>

        <div className="flex-1" />

        <div className="hidden lg:flex items-center gap-2 hx-mono text-[10.5px] text-emerald-300/80">
          <span className="hx-dot hx-dot-pass !w-1.5 !h-1.5" /> ZOHO&nbsp;LINK
        </div>

        {session && (
          <div className="flex items-center gap-2.5 pl-3 border-l border-white/10">
            <div className="w-8 h-8 rounded-xl bg-hexa-gradient grid place-items-center text-[11px] font-bold text-white shadow-[0_0_16px_-4px_rgba(232,23,122,0.8)]">
              {initials(who)}
            </div>
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-xs text-gray-200 max-w-[160px] truncate">{who}</span>
              <button onClick={() => signOut({ callbackUrl: '/login' })} className="text-[10.5px] text-left text-gray-500 hover:text-fuchsia-300 transition">
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </nav>
  )
}
