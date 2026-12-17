"use client"

import dynamic from "next/dynamic"
import { useEffect, useState } from "react"

const CommandPalette = dynamic(
  () => import("./command-palette").then((mod) => mod.CommandPalette),
  { ssr: false },
)

const OPEN_EVENT = "commrent:open-search"

/** Открыть поиск кнопкой (то же, что Ctrl+K). */
export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export function CommandPaletteLoader() {
  const [enabled, setEnabled] = useState(false)
  const [openSignal, setOpenSignal] = useState(0)

  useEffect(() => {
    const open = () => {
      setEnabled(true)
      setOpenSignal((n) => n + 1)
    }
    window.addEventListener(OPEN_EVENT, open)
    return () => window.removeEventListener(OPEN_EVENT, open)
  }, [])

  // До первого открытия Ctrl+K ловим сами, потом — сам поиск.
  useEffect(() => {
    if (enabled) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        openCommandPalette()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled])

  return enabled ? <CommandPalette openSignal={openSignal} /> : null
}
