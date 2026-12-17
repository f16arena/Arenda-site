"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { Building2, ChevronDown, Plus, Check } from "lucide-react"
import { switchBuilding } from "@/app/actions/buildings"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useT } from "@/lib/i18n/client"

const ALL_BUILDINGS_COOKIE = "__all__"

export type BuildingOption = {
  id: string
  name: string
  address: string
}

export function BuildingSwitcher({
  current,
  options,
  canCreate,
  aggregateLabel,
  aggregateSubtitle,
}: {
  current: BuildingOption | null
  options: BuildingOption[]
  canCreate: boolean
  aggregateLabel?: string
  aggregateSubtitle?: string
}) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [, startTransition] = useTransition()

  if (options.length === 0 && !current) {
    if (canCreate) {
      return (
        <Link
          href="/admin/buildings"
          className="flex items-center gap-1 text-sm font-medium text-amber-300 hover:text-amber-200"
        >
          <Plus className="h-4 w-4" />
          {t("common.layout.createFirstBuilding")}
        </Link>
      )
    }
    return null
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex max-w-[46vw] items-center gap-1 text-slate-300 hover:text-white lg:max-w-[13rem]"
      >
        <span className="truncate text-sm font-medium leading-tight">{current?.name ?? aggregateLabel ?? t("common.layout.pickBuilding")}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[55]" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-8 z-[60] text-slate-900 dark:text-slate-100 w-[min(18rem,calc(100vw-1.5rem))] bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden sm:w-72">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                {t("common.layout.buildings")}
              </p>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {aggregateLabel && (
                <button
                  onClick={() => {
                    if (!current) {
                      setOpen(false)
                      return
                    }
                    startTransition(async () => {
                      try {
                        await switchBuilding(ALL_BUILDINGS_COOKIE)
                        toast.success(t("common.layout.switched", { name: aggregateLabel ?? "" }))
                        setOpen(false)
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : t("common.state.error"))
                      }
                    })
                  }}
                  className={cn(
                    "w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800",
                    !current && "bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-50 dark:hover:bg-blue-500/10",
                  )}
                >
                  <div className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-lg shrink-0",
                    !current ? "bg-blue-600" : "bg-slate-100 dark:bg-slate-800"
                  )}>
                    <Building2 className={cn("h-4 w-4", !current ? "text-white" : "text-slate-500 dark:text-slate-400")} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{aggregateLabel}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{aggregateSubtitle}</p>
                  </div>
                  {!current && <Check className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />}
                </button>
              )}
              {options.map((b) => {
                const isCurrent = current?.id === b.id
                return (
                  <button
                    key={b.id}
                    onClick={() => {
                      if (isCurrent) {
                        setOpen(false)
                        return
                      }
                      startTransition(async () => {
                        try {
                          await switchBuilding(b.id)
                          toast.success(t("common.layout.switched", { name: b.name }))
                          setOpen(false)
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : t("common.state.error"))
                        }
                      })
                    }}
                    className={cn(
                      "w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800",
                      isCurrent && "bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-50 dark:hover:bg-blue-500/10"
                    )}
                  >
                    <div className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-lg shrink-0",
                      isCurrent ? "bg-blue-600" : "bg-slate-100 dark:bg-slate-800"
                    )}>
                      <Building2 className={cn("h-4 w-4", isCurrent ? "text-white" : "text-slate-500 dark:text-slate-400")} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{b.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{b.address}</p>
                    </div>
                    {isCurrent && <Check className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />}
                  </button>
                )
              })}
            </div>
            <Link
              href="/admin/buildings"
              onClick={() => setOpen(false)}
              className="flex items-center justify-between px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800"
            >
              <span>{t("common.layout.manageBuildings")}</span>
              {canCreate && <Plus className="h-3.5 w-3.5" />}
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
