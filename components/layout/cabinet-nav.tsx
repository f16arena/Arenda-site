"use client"

import type { ReactNode } from "react"
import { ClipboardCheck, FileText, Gauge, Home, MessageCircle, Wallet } from "lucide-react"
import { useT } from "@/lib/i18n/client"
import { TopNav } from "@/components/layout/top-nav"

// Профиль и помощь — в меню под именем, поэтому здесь их нет.
const NAV = [
  { href: "/cabinet", label: "cabinet.nav.home", icon: Home, exact: true },
  { href: "/cabinet/finances", label: "cabinet.nav.finances", icon: Wallet },
  { href: "/cabinet/documents", label: "cabinet.nav.documents", icon: FileText },
  { href: "/cabinet/meters", label: "cabinet.nav.meters", icon: Gauge },
  { href: "/cabinet/requests", label: "cabinet.nav.requests", icon: ClipboardCheck },
  { href: "/cabinet/messages", label: "cabinet.nav.messages", icon: MessageCircle },
] as const

export function CabinetNav({ brand, actions }: { brand: ReactNode; actions: ReactNode }) {
  const { t } = useT()
  return (
    <TopNav
      brand={brand}
      actions={actions}
      label={t("cabinet.shell.cabinetTitle")}
      sections={NAV.map((n) => ({
        key: n.href,
        label: t(n.label),
        icon: n.icon,
        items: [{ href: n.href, label: t(n.label), exact: "exact" in n }],
      }))}
    />
  )
}
