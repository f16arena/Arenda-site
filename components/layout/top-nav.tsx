"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef, type ElementType, type ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Общая шапка всех кабинетов: тёмная полоса с разделами и строка вкладок
 * раздела под ней. На телефоне разделы переезжают вниз экрана.
 *
 * Здесь только вид. Какие разделы показать и кому — решает вызывающий
 * (admin-nav, cabinet-nav, superadmin-nav).
 */
export type TopNavItem = {
  href: string
  label: string
  exact?: boolean
  /** Другие страницы этого же пункта: вкладка подсвечивается и на них */
  alsoActive?: string[]
  count?: number
}

export type TopNavSection = {
  key: string
  label: string
  icon: ElementType
  items: TopNavItem[]
}

function under(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`)
}

/** Насколько точно пункт совпал с адресом (длина пути); 0 — не совпал. */
function matchLength(pathname: string, item: TopNavItem): number {
  const own = item.exact ? pathname === item.href : under(pathname, item.href)
  const bases = [...(own ? [item.href] : []), ...(item.alsoActive ?? []).filter((p) => under(pathname, p))]
  return bases.reduce((max, p) => Math.max(max, p.length), 0)
}

/** Активен ровно один пункт — самый точный: /admin/finances/deposits, а не /admin/finances. */
export function findActiveHref(pathname: string, sections: TopNavSection[]): string | null {
  let best: { href: string; length: number } | null = null
  for (const item of sections.flatMap((s) => s.items)) {
    const length = matchLength(pathname, item)
    if (length > 0 && (!best || length > best.length)) best = { href: item.href, length }
  }
  return best?.href ?? null
}

function Badge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null
  return (
    <span className={cn(
      "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-bold leading-none text-white",
      className,
    )}>
      {count > 99 ? "99+" : count}
    </span>
  )
}

export function TopNav({ brand, sections, actions, label }: {
  brand: ReactNode
  sections: TopNavSection[]
  actions: ReactNode
  /** Название меню для программ чтения с экрана */
  label: string
}) {
  const pathname = usePathname()
  const activeHref = findActiveHref(pathname, sections)
  const current = sections.find((s) => s.items.some((i) => i.href === activeHref))
  const tabsRef = useRef<HTMLDivElement>(null)

  // Вкладок может быть больше, чем влезает на телефон: текущая должна быть видна.
  useEffect(() => {
    const row = tabsRef.current
    const tab = row?.querySelector<HTMLElement>("[aria-current=page]")
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2
  }, [activeHref])

  const total = (s: TopNavSection) => s.items.reduce((sum, i) => sum + (i.count ?? 0), 0)

  return (
    <>
      <header className="shrink-0 bg-slate-900 text-white print:hidden">
        <div className="mx-auto flex h-[60px] max-w-[1400px] items-center gap-2 px-4 sm:px-6 lg:h-[66px]">
          {brand}
          <nav className="ml-3 hidden h-full min-w-0 lg:flex" aria-label={label}>
            {sections.map((s) => {
              const active = s === current
              return (
                <Link
                  key={s.key}
                  href={s.items[0].href}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "flex items-center gap-2 whitespace-nowrap border-b-[3px] border-t-[3px] border-t-transparent px-2.5 text-[15px] font-semibold transition-colors min-[1400px]:px-3.5 min-[1400px]:text-base",
                    active ? "border-b-blue-400 text-white" : "border-b-transparent text-slate-300 hover:text-white",
                  )}
                >
                  <s.icon className="hidden h-[18px] w-[18px] shrink-0 min-[1400px]:block" aria-hidden />
                  {s.label}
                  <Badge count={total(s)} />
                </Link>
              )
            })}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>
        </div>
      </header>

      {current && current.items.length > 1 && (
        <div className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 print:hidden">
          <div ref={tabsRef} className="mx-auto flex max-w-[1400px] overflow-x-auto px-1 [scrollbar-width:none] sm:px-3">
            {current.items.map((item) => {
              const active = item.href === activeHref
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-12 items-center gap-2 whitespace-nowrap border-b-[3px] px-3 text-[15px] transition-colors",
                    active
                      ? "border-blue-600 font-semibold text-slate-900 dark:border-blue-400 dark:text-white"
                      : "border-transparent font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white",
                  )}
                >
                  {item.label}
                  <Badge count={item.count ?? 0} />
                </Link>
              )
            })}
          </div>
        </div>
      )}

      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-slate-300 bg-white pb-[env(safe-area-inset-bottom)] [scrollbar-width:none] dark:border-slate-700 dark:bg-slate-900 lg:hidden print:hidden"
      >
        {sections.map((s) => {
          const active = s === current
          return (
            <Link
              key={s.key}
              href={s.items[0].href}
              aria-current={active ? "true" : undefined}
              className={cn(
                "relative flex h-[60px] min-w-fit flex-auto flex-col items-center justify-center gap-1 whitespace-nowrap border-t-[3px] px-0.5 text-[11.5px] font-semibold",
                active
                  ? "border-blue-600 text-slate-900 dark:border-blue-400 dark:text-white"
                  : "border-transparent text-slate-500 dark:text-slate-400",
              )}
            >
              <span className="relative">
                <s.icon className="h-[21px] w-[21px]" aria-hidden />
                <Badge count={total(s)} className="absolute -right-3.5 -top-2 h-4 min-w-4 px-1 text-[11px]" />
              </span>
              <span className="max-w-full truncate">{s.label}</span>
            </Link>
          )
        })}
      </nav>
    </>
  )
}

/** Логотип слева: название и, у владельца, выбор здания под ним. */
export function TopNavBrand({ href, logoUrl, title, children }: {
  href: string
  logoUrl?: string | null
  title: string
  children?: ReactNode
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Link href={href} aria-label={title} className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl || "/commrent-mark.png"} alt="" className="h-full w-full object-contain p-0.5" />
      </Link>
      <div className="min-w-0">
        <p className="max-w-[46vw] truncate text-base font-bold leading-tight lg:max-w-[13rem]">{title}</p>
        {children}
      </div>
    </div>
  )
}
