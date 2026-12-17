"use client"

import type { ReactNode } from "react"
import { Activity, BarChart3, Building2, Package } from "lucide-react"
import { useT } from "@/lib/i18n/client"
import { TopNav } from "@/components/layout/top-nav"

const NAV = [
  {
    key: "overview", label: "superadmin.nav.overview", icon: BarChart3,
    items: [{ href: "/superadmin", label: "superadmin.nav.overview", exact: true }],
  },
  {
    key: "clients", label: "superadmin.nav.groupClients", icon: Building2,
    items: [
      { href: "/superadmin/orgs", label: "superadmin.nav.orgs" },
      { href: "/superadmin/users", label: "superadmin.nav.owners" },
      { href: "/superadmin/subscriptions", label: "superadmin.nav.subscriptions" },
    ],
  },
  {
    key: "billing", label: "superadmin.nav.groupBilling", icon: Package,
    items: [
      { href: "/superadmin/plans", label: "superadmin.nav.plans" },
      { href: "/superadmin/addons", label: "superadmin.nav.addons" },
      { href: "/superadmin/services", label: "superadmin.nav.services" },
      { href: "/superadmin/founders", label: "superadmin.nav.founders" },
    ],
  },
  {
    key: "platform", label: "superadmin.nav.groupPlatform", icon: Activity,
    items: [
      { href: "/superadmin/system-health", label: "superadmin.nav.systemHealth" },
      { href: "/superadmin/errors", label: "superadmin.nav.errors" },
      { href: "/superadmin/performance", label: "superadmin.nav.performance" },
      { href: "/superadmin/site-images", label: "superadmin.nav.siteImages" },
      { href: "/superadmin/audit", label: "superadmin.nav.audit" },
    ],
  },
] as const

export function SuperadminNav({ brand, actions }: { brand: ReactNode; actions: ReactNode }) {
  const { t } = useT()
  return (
    <TopNav
      brand={brand}
      actions={actions}
      label={t("superadmin.nav.brand")}
      sections={NAV.map((s) => ({
        key: s.key,
        label: t(s.label),
        icon: s.icon,
        items: s.items.map((i) => ({ href: i.href, label: t(i.label), exact: "exact" in i })),
      }))}
    />
  )
}
