"use client"

import { useEffect, useState, type ReactNode } from "react"
import { Building2, ClipboardCheck, FileText, Search, SlidersHorizontal, Users, Wallet } from "lucide-react"
import { useT } from "@/lib/i18n/client"
import type { TextKey } from "@/lib/i18n/translate"
import type { Messages } from "@/lib/i18n/messages"
import { openCommandPalette } from "@/components/layout/command-palette-loader"
import { TopNav, type TopNavSection } from "@/components/layout/top-nav"

type NavKey = TextKey<Messages>
type CounterKey = "requests" | "messages" | "tasks" | "complaints" | "documents"
type Counters = Partial<Record<CounterKey, number>>

type NavItem = {
  href: string
  label: NavKey
  exact?: boolean
  /** Раздел прав: без него пункт видят все сотрудники */
  section?: string
  /** Живой счётчик из /api/admin/nav-counters */
  counter?: CounterKey
  alsoActive?: string[]
}
type NavSection = { key: string; label: NavKey; icon: typeof Building2; ownerOnly?: boolean; items: NavItem[] }

// Шесть разделов вместо двадцати с лишним пунктов: здание, люди, деньги,
// документы, работа, настройки. Внутри раздела — вкладки под шапкой.
const NAV: NavSection[] = [
  {
    key: "building", label: "adminShell.nav.mainBuilding", icon: Building2,
    items: [
      { href: "/admin", label: "adminShell.nav.overview", exact: true, section: "dashboard" },
      { href: "/admin/buildings", label: "adminShell.nav.buildings", section: "buildings" },
      { href: "/admin/spaces", label: "adminShell.nav.spaces", section: "spaces", alsoActive: ["/admin/floors"] },
      { href: "/admin/builder/projects", label: "adminShell.nav.builder", section: "buildings", alsoActive: ["/admin/builder"] },
      { href: "/admin/listings", label: "adminShell.nav.listings", section: "leads" },
    ],
  },
  {
    key: "tenants", label: "adminShell.nav.tenants", icon: Users,
    items: [{ href: "/admin/tenants", label: "adminShell.nav.tenants", section: "tenants" }],
  },
  {
    key: "money", label: "adminShell.nav.mainMoney", icon: Wallet,
    items: [
      { href: "/admin/finances", label: "adminShell.nav.month", section: "finances" },
      { href: "/admin/finances/deposits", label: "adminShell.nav.deposits", section: "finances" },
      { href: "/admin/finances/installments", label: "adminShell.nav.installments", section: "finances" },
      { href: "/admin/finances/recurring", label: "adminShell.nav.recurring", section: "finances" },
      { href: "/admin/meters", label: "adminShell.nav.meters", section: "meters" },
      { href: "/admin/finances/balance", label: "adminShell.nav.balance", section: "finances" },
      { href: "/admin/analytics", label: "adminShell.nav.analytics", section: "analytics" },
    ],
  },
  {
    key: "documents", label: "adminShell.nav.documents", icon: FileText,
    items: [
      { href: "/admin/documents", label: "adminShell.nav.allDocuments", section: "documents", counter: "documents" },
      { href: "/admin/contracts", label: "adminShell.nav.contracts", section: "documents" },
      { href: "/admin/storage", label: "adminShell.nav.storage", section: "documents" },
    ],
  },
  {
    key: "work", label: "adminShell.nav.mainWork", icon: ClipboardCheck,
    items: [
      { href: "/admin/requests", label: "adminShell.nav.requests", section: "requests", counter: "requests" },
      { href: "/admin/complaints", label: "adminShell.nav.complaints", section: "requests", counter: "complaints" },
      { href: "/admin/tasks", label: "adminShell.nav.tasks", section: "tasks", counter: "tasks" },
      { href: "/admin/calendar", label: "adminShell.nav.calendar", section: "dashboard" },
      { href: "/admin/messages", label: "adminShell.nav.messages", section: "messages", counter: "messages" },
      { href: "/admin/faq", label: "adminShell.nav.faq" },
    ],
  },
  {
    key: "settings", label: "adminShell.nav.settings", icon: SlidersHorizontal, ownerOnly: true,
    items: [
      { href: "/admin/settings", label: "adminShell.nav.organization" },
      { href: "/admin/staff", label: "adminShell.nav.staff", alsoActive: ["/admin/users", "/admin/roles"] },
      { href: "/admin/import/tenants", label: "adminShell.nav.importData", alsoActive: ["/admin/import", "/admin/finances/import"] },
      { href: "/admin/onboarding", label: "adminShell.nav.onboarding", alsoActive: ["/admin/data-quality", "/admin/system-health"] },
      { href: "/admin/subscription", label: "adminShell.nav.subscription" },
      { href: "/admin/emergency", label: "adminShell.nav.emergency" },
      { href: "/admin/audit", label: "adminShell.nav.history", alsoActive: ["/admin/email-logs"] },
      { href: "/admin/api-keys", label: "adminShell.nav.apiKeys" },
    ],
  },
]

export function AdminNav({ brand, actions, isOwner, allowedSections }: {
  brand: ReactNode
  actions: ReactNode
  isOwner: boolean
  allowedSections: string[]
}) {
  const { t } = useT()
  const [counters, setCounters] = useState<Counters>({})

  // Живые счётчики: при загрузке, раз в минуту и при возврате на вкладку.
  useEffect(() => {
    let cancelled = false
    const load = () => {
      if (document.visibilityState === "hidden") return
      fetch("/api/admin/nav-counters")
        .then((res) => (res.ok ? res.json() : null))
        .then((data: Counters | null) => {
          if (!cancelled && data) setCounters(data)
        })
        .catch(() => { /* сеть или вход — просто не покажем цифры */ })
    }
    load()
    const interval = window.setInterval(load, 60_000)
    document.addEventListener("visibilitychange", load)
    return () => {
      cancelled = true
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", load)
    }
  }, [])

  const allowed = new Set(allowedSections)
  const sections: TopNavSection[] = NAV
    .filter((s) => !s.ownerOnly || isOwner)
    .map((s) => ({
      key: s.key,
      label: t(s.label),
      icon: s.icon,
      items: s.items
        .filter((i) => isOwner || !i.section || allowed.has(i.section))
        .map((i) => ({
          href: i.href,
          label: t(i.label),
          exact: i.exact,
          alsoActive: i.alsoActive,
          count: i.counter ? counters[i.counter] ?? 0 : 0,
        })),
    }))
    .filter((s) => s.items.length > 0)

  return (
    <TopNav
      brand={brand}
      sections={sections}
      label={t("adminShell.shell.panelTitle")}
      actions={
        <>
          <button
            type="button"
            onClick={openCommandPalette}
            title="Ctrl+K"
            aria-label={t("adminShell.shell.find")}
            className="flex h-10 items-center gap-2 rounded-md px-2.5 text-[15px] font-semibold text-slate-200 hover:bg-slate-800 hover:text-white sm:border sm:border-slate-600 sm:px-3"
          >
            <Search className="h-[18px] w-[18px]" aria-hidden />
            <span className="hidden sm:inline lg:hidden xl:inline">{t("adminShell.shell.find")}</span>
          </button>
          {actions}
        </>
      }
    />
  )
}
