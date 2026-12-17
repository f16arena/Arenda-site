"use client"

import dynamic from "next/dynamic"
import { useState } from "react"
import { Bell } from "lucide-react"
import { useT } from "@/lib/i18n/client"

const NotificationPanel = dynamic(
  () => import("./notification-panel").then((mod) => mod.NotificationPanel),
  {
    ssr: false,
    loading: () => <PanelSkeleton />,
  },
)

/** Заглушка на время загрузки панели. Свой компонент — чтобы взять словарь. */
function PanelSkeleton() {
  const { t } = useT()
  return (
    <div className="fixed inset-x-3 top-16 z-[60] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[420px] rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
      {t("common.layout.loadingNotifications")}
    </div>
  )
}

export function NotificationBell({ unreadCount = 0 }: { unreadCount?: number }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [clientUnread, setClientUnread] = useState<number | null>(null)
  const unread = clientUnread ?? unreadCount

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((value) => !value)}
        className="relative flex h-11 w-11 items-center justify-center rounded-md text-slate-300 hover:bg-slate-800 hover:text-white"
        aria-label={t("common.layout.notifications")}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <NotificationPanel
          initialUnreadCount={unread}
          onClose={() => setOpen(false)}
          onUnreadChange={setClientUnread}
        />
      )}
    </div>
  )
}
