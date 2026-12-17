"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { useLocale, useT } from "@/lib/i18n/client"
import { formatDateShortL, formatMoneyL, formatNumberL } from "@/lib/i18n/format"
import type { RoomState, StageData, StageRoom } from "@/lib/building-stage"
import type { StageScene } from "./stage-scene"

const STATES: RoomState[] = ["paid", "debt", "sign", "free", "repair"]
/** Больше подписей на экране уже закрывают само здание */
const MAX_LABELS = 14
/** Что важнее показать, если подписи не помещаются */
const RANK: Record<RoomState, number> = { debt: 1, sign: 2, free: 3, repair: 5, paid: 4 }
const DOT: Record<RoomState, string> = {
  paid: "bg-[#3f74b8]", debt: "bg-[#cf4534]", sign: "bg-[#db9a2c]", free: "bg-[#3f9a68]", repair: "bg-[#94a1ad]",
}
const BORDER: Record<RoomState, string> = {
  paid: "border-l-[#3f74b8]", debt: "border-l-[#cf4534]", sign: "border-l-[#db9a2c]", free: "border-l-[#3f9a68]", repair: "border-l-[#94a1ad]",
}
const NOTE: Record<RoomState, string> = {
  paid: "bg-blue-50 text-blue-900 dark:bg-blue-500/15 dark:text-blue-100",
  debt: "bg-red-50 text-red-800 dark:bg-red-500/15 dark:text-red-200",
  sign: "bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-100",
  free: "bg-emerald-50 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-100",
  repair: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
}

export type StageActions = { moveIn: boolean; listing: boolean; pay: boolean; documents: boolean; tenant: boolean; model: boolean }

const pill = "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors"
const btn = "flex min-h-11 items-center justify-center rounded-md px-4 text-center text-[15px] font-semibold transition-colors"
const primary = `${btn} bg-blue-600 text-white hover:bg-blue-700`
const outline = `${btn} border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800`

export function BuildingStage({ buildingId, data, can }: { buildingId: string; data: StageData; can: StageActions }) {
  const { t } = useT()
  const [mode, setMode] = useState<"3d" | "plan">("3d")
  const [broken, setBroken] = useState(false)
  const [floor, setFloor] = useState("")
  const [filter, setFilter] = useState<RoomState | null>(null)
  const [selected, setSelected] = useState<string | null>(() =>
    [...data.rooms].sort((a, b) => RANK[a.state] - RANK[b.state])[0]?.id ?? null)

  const room = data.rooms.find((r) => r.id === selected) ?? null
  const floors = data.floors.filter((f) => data.rooms.some((r) => r.floorId === f.id))
  const show3d = mode === "3d" && !broken
  const states = STATES.filter((s) => data.rooms.some((r) => r.state === s))

  const group = "flex max-w-full overflow-x-auto rounded-md border border-slate-300 bg-white p-0.5 [scrollbar-width:none] dark:border-slate-700 dark:bg-slate-900"
  const tab = (active: boolean) => cn(pill, "min-h-9 rounded-[5px]", active ? "bg-slate-900 text-white dark:bg-blue-600" : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white")

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3 dark:border-slate-800">
        <div className={group} role="group" aria-label={t("adminShell.stage.viewLabel")}>
          {(["3d", "plan"] as const).map((m) => (
            <button key={m} type="button" disabled={m === "3d" && broken} aria-pressed={show3d === (m === "3d")} onClick={() => setMode(m)} className={cn(tab(show3d === (m === "3d")), "disabled:opacity-40")}>
              {t(m === "3d" ? "adminShell.stage.view3d" : "adminShell.stage.viewPlan")}
            </button>
          ))}
        </div>
        {floors.length > 1 && (
          <div className={group} role="group" aria-label={t("adminShell.stage.floorLabel")}>
            {[{ id: "", name: t("adminShell.stage.allFloors") }, ...[...floors].reverse()].map((f) => (
              <button key={f.id} type="button" aria-pressed={floor === f.id} onClick={() => setFloor(f.id)} className={tab(floor === f.id)}>{f.name}</button>
            ))}
          </div>
        )}
        <div className="flex max-w-full flex-wrap gap-1 xl:ml-auto" role="group" aria-label={t("adminShell.stage.filterLabel")}>
          {states.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={filter === s}
              onClick={() => setFilter(filter === s ? null : s)}
              className={cn(pill, "border", filter === s ? "border-slate-900 bg-slate-100 text-slate-900 dark:border-white dark:bg-slate-800 dark:text-white" : "border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800")}
            >
              <i className={cn("h-3 w-3 shrink-0 rounded-full", DOT[s])} />
              {t(`adminShell.stage.states.${s}`)}
              <span className="tabular-nums">{data.rooms.filter((r) => r.state === s).length}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {show3d
            ? <Stage3d data={data} floor={floor} filter={filter} selected={selected} onPick={setSelected} onFail={() => setBroken(true)} />
            : <Plan data={data} floor={floor} filter={filter} selected={selected} onPick={setSelected} />}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-200 px-4 py-2.5 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <p>{t(broken ? "adminShell.stage.no3d" : show3d ? "adminShell.stage.hint3d" : "adminShell.stage.hintPlan")}</p>
            {can.model && (
              <Link href={`/admin/builder/${buildingId}`} className="font-semibold text-blue-700 hover:underline dark:text-blue-300">
                {t("adminShell.stage.openModel")}
              </Link>
            )}
          </div>
        </div>
        <aside aria-live="polite" className="border-t border-slate-200 p-5 dark:border-slate-800 lg:border-l lg:border-t-0">
          {room && <RoomPanel room={room} floorName={data.floors.find((f) => f.id === room.floorId)?.name ?? ""} can={can} />}
        </aside>
      </div>
    </section>
  )
}

type ViewProps = { data: StageData; floor: string; filter: RoomState | null; selected: string | null; onPick: (id: string) => void }

function Stage3d({ data, floor, filter, selected, onPick, onFail }: ViewProps & { onFail: () => void }) {
  const { t } = useT()
  const hostRef = useRef<HTMLDivElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<StageScene | null>(null)
  const [ready, setReady] = useState(false)
  const failRef = useRef(onFail)
  const pickRef = useRef(onPick)
  useEffect(() => {
    failRef.current = onFail
    pickRef.current = onPick
  })

  useEffect(() => {
    let stopped = false
    import("./stage-scene")
      .then(({ StageScene: Scene }) => {
        if (stopped || !hostRef.current || !labelsRef.current) return
        sceneRef.current = new Scene(hostRef.current, labelsRef.current, data, (id) => pickRef.current(id))
        setReady(true)
      })
      // Нет WebGL или не догрузился файл — показываем план, работа не встаёт.
      .catch(() => { if (!stopped) failRef.current() })
    return () => {
      stopped = true
      sceneRef.current?.dispose()
      sceneRef.current = null
      setReady(false)
    }
  }, [data])

  useEffect(() => {
    if (ready) sceneRef.current?.update(floor, filter, selected)
  }, [ready, floor, filter, selected])

  // В большом здании подписываем только то, что требует внимания: остальное
  // видно по цвету, а подробности открываются нажатием или выбором этажа.
  const inView = data.rooms.filter((r) => (!floor || r.floorId === floor) && (!filter || r.state === filter))
  const visible = inView.length <= MAX_LABELS
    ? inView
    : [...inView].sort((a, b) => (a.id === selected ? -1 : b.id === selected ? 1 : RANK[a.state] - RANK[b.state])).slice(0, MAX_LABELS)
  return (
    <div ref={hostRef} className="relative h-[360px] overflow-hidden bg-gradient-to-b from-[#e8eef4] to-[#f7f9fb] dark:from-[#1b2c40] dark:to-[#14263b] sm:h-[460px] xl:h-[540px]">
      {!ready && <p className="absolute inset-0 flex items-center justify-center text-slate-500 dark:text-slate-400">{t("adminShell.stage.loading")}</p>}
      <div ref={labelsRef} className={cn("pointer-events-none absolute inset-0", !ready && "opacity-0")}>
        {visible.map((r) => (
          <button
            key={r.id}
            type="button"
            data-room={r.id}
            data-rank={selected === r.id ? 0 : RANK[r.state]}
            aria-pressed={selected === r.id}
            onClick={() => onPick(r.id)}
            style={{ visibility: "hidden" }}
            className={cn(
              "pointer-events-auto absolute left-0 top-0 max-w-[170px] rounded border border-l-4 bg-white px-2 py-1 text-left text-[13px] leading-tight text-slate-900 shadow-sm",
              BORDER[r.state],
              selected === r.id ? "border-y-slate-900 border-r-slate-900" : "border-y-slate-200 border-r-slate-200",
            )}
          >
            <b className="block truncate font-semibold">{r.tenant?.name ?? t(`adminShell.stage.states.${r.state}`)}</b>
            <span className="block truncate text-slate-500">{r.number}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/** То же здание плоско: этажи сверху вниз, ширина помещения — по площади. */
function Plan({ data, floor, filter, selected, onPick }: ViewProps) {
  const { t } = useT()
  const locale = useLocale()
  const floors = [...data.floors].reverse().filter((f) => (!floor || f.id === floor) && data.rooms.some((r) => r.floorId === f.id))
  return (
    <div className="space-y-4 p-4">
      {floors.map((f) => (
        <div key={f.id}>
          <p className="mb-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300">{f.name}</p>
          <div className="flex flex-wrap gap-1.5">
            {data.rooms.filter((r) => r.floorId === f.id).sort((a, b) => a.number.localeCompare(b.number, "ru", { numeric: true })).map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={selected === r.id}
                onClick={() => onPick(r.id)}
                style={{ flexGrow: Math.max(1, r.area) }}
                className={cn(
                  "min-w-[130px] basis-[130px] rounded border border-l-4 px-3 py-2 text-left transition-opacity",
                  BORDER[r.state],
                  selected === r.id ? "border-y-slate-900 border-r-slate-900 bg-slate-100 dark:border-y-white dark:border-r-white dark:bg-slate-800" : "border-y-slate-200 border-r-slate-200 dark:border-y-slate-700 dark:border-r-slate-700",
                  filter && filter !== r.state && "opacity-35",
                )}
              >
                <span className="block text-xs text-slate-500 dark:text-slate-400">{r.number}{r.area > 0 && ` · ${formatNumberL(locale, r.area, r.area % 1 ? 1 : 0)} м²`}</span>
                <span className="block font-semibold text-slate-900 dark:text-slate-100">{r.tenant?.name ?? t(`adminShell.stage.states.${r.state}`)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function RoomPanel({ room, floorName, can }: { room: StageRoom; floorName: string; can: StageActions }) {
  const { t, tp } = useT()
  const locale = useLocale()
  const money = (v: number) => formatMoneyL(locale, v)
  const place = /^\d/.test(room.number) ? t("adminShell.stage.room", { number: room.number }) : room.number
  const rows: [string, string][] = []
  if (room.tenant && room.rent !== null) rows.push([t("adminShell.stage.rent"), money(room.rent)])
  if (room.area > 0) rows.push([t("adminShell.stage.area"), `${formatNumberL(locale, room.area, room.area % 1 ? 1 : 0)} м²`])
  if (room.tenant) rows.push([t("adminShell.stage.until"), room.tenant.contractEnd ? formatDateShortL(locale, room.tenant.contractEnd) : t("adminShell.stage.noDate")])
  if (!room.tenant && room.state === "free" && room.rent && room.area > 0) rows.push([t("adminShell.stage.perSqm"), money(room.rent / room.area)])

  const note = {
    paid: t("adminShell.stage.note.paid"),
    debt: t("adminShell.stage.note.debt", { amount: money(room.overdue ?? 0) }),
    sign: t("adminShell.stage.note.sign"),
    free: room.rent ? t("adminShell.stage.note.free", { amount: money(room.rent) }) : t("adminShell.stage.note.freeNoRate"),
    repair: t("adminShell.stage.note.repair"),
  }[room.state]

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">{place}, {floorName}</p>
        <h2 className="mt-0.5 break-words text-xl font-bold text-slate-900 dark:text-white">{room.tenant?.name ?? t(`adminShell.stage.title.${room.state === "repair" ? "repair" : room.state === "free" ? "free" : "occupied"}`)}</h2>
      </div>
      <p className={cn("rounded-md px-4 py-3 font-semibold", NOTE[room.state])}>{note}</p>
      <dl className="divide-y divide-slate-200 text-[15px] dark:divide-slate-800">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5">
            <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">{v}</dd>
          </div>
        ))}
      </dl>
      {room.tenant && room.tenant.rooms > 1 && room.rent !== null && (
        <p className="text-sm text-slate-500 dark:text-slate-400">{tp("adminShell.stage.sharedRent", room.tenant.rooms)}</p>
      )}
      <div className="grid gap-2">
        {room.state === "free" && can.moveIn && <Link href={`/admin/tenants/new?space=${room.id}`} className={primary}>{t("adminShell.stage.act.moveIn")}</Link>}
        {room.state === "free" && can.listing && <Link href="/admin/listings" className={outline}>{t("adminShell.stage.act.listing")}</Link>}
        {room.state === "debt" && can.pay && <Link href="/admin/finances?filter=overdue" className={primary}>{t("adminShell.stage.act.pay")}</Link>}
        {room.state === "sign" && can.documents && <Link href="/admin/contracts" className={primary}>{t("adminShell.stage.act.contract")}</Link>}
        {room.tenant && can.tenant && <Link href={`/admin/tenants/${room.tenant.id}`} className={room.state === "paid" ? primary : outline}>{t("adminShell.stage.act.tenant")}</Link>}
        {!room.tenant && room.state !== "free" && <Link href="/admin/spaces" className={outline}>{t("adminShell.stage.act.spaces")}</Link>}
      </div>
    </div>
  )
}
