"use client"

import Link from "next/link"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { ChevronDown, LogOut, User } from "lucide-react"

/** Имя в шапке: профиль, язык, тема и выход. Одно меню на все кабинеты. */
export function UserMenu({ name, role, initial, profileHref, profileLabel, logoutLabel, settings, children }: {
  name: string
  role?: string
  initial: string
  profileHref: string
  profileLabel: string
  logoutLabel: string
  /** Переключатели языка и темы */
  settings?: ReactNode
  /** Дополнительные ссылки над выходом */
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointer)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("pointerdown", onPointer)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  const row = "flex min-h-11 w-full items-center gap-3 px-4 text-left text-[15px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={name}
        className="flex h-11 items-center gap-2 rounded-md px-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">{initial}</span>
        <span className="hidden max-w-[9rem] truncate text-[15px] 2xl:inline">{name}</span>
        <ChevronDown className="hidden h-4 w-4 sm:block" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-[60] w-64 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <p className="truncate font-semibold text-slate-900 dark:text-white">{name}</p>
            {role && <p className="truncate text-sm text-slate-500 dark:text-slate-400">{role}</p>}
          </div>
          <Link href={profileHref} onClick={() => setOpen(false)} className={row}>
            <User className="h-[18px] w-[18px]" aria-hidden />
            {profileLabel}
          </Link>
          {children && <div onClick={() => setOpen(false)}>{children}</div>}
          {settings && (
            <div className="flex items-center gap-1 border-t border-slate-200 px-2.5 py-1.5 dark:border-slate-800">{settings}</div>
          )}
          {/* Выход через API route: браузер делает полную навигацию и получает
              Set-Cookie с очисткой. Server action ненадёжен с cookie на
              slug-поддоменах. */}
          <form action="/api/logout" method="post" className="border-t border-slate-200 dark:border-slate-800">
            <button type="submit" className={row}>
              <LogOut className="h-[18px] w-[18px]" aria-hidden />
              {logoutLabel}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
