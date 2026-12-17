// Здание на главном экране: где стоит каждое помещение и в каком оно состоянии.
// Чистые функции без базы и без 3D — их проверяют тесты, а рисует
// components/building/stage-scene.ts.

import { isLayoutV2, type FloorLayoutV2, type Point } from "@/lib/floor-layout"
import { isZoneFloor } from "@/lib/zone-kinds"

/** debt — просрочка, sign — договор ждёт подписи, free — пусто, repair — ремонт/бронь, paid — сдано и долга нет */
export type RoomState = "paid" | "debt" | "sign" | "free" | "repair"

export type StageRoom = {
  id: string
  floorId: string
  number: string
  area: number
  state: RoomState
  /** Место на крыше, территории или объект без площади */
  isPlace: boolean
  tenant: { id: string; name: string; contractEnd: string | null; wholeFloor: boolean; rooms: number } | null
  /** Аренда в месяц: фактическая у занятых, по ставке этажа у свободных. null — нет доступа к деньгам */
  rent: number | null
  overdue: number | null
  /** Контур в метрах: x — вправо, y — к зрителю, ноль в центре этажа */
  outline: Point[]
}

export type StageFloor = {
  id: string
  name: string
  number: number
  kind: "FLOOR" | "ROOF" | "TERRITORY"
  /** Контуры коридоров, лестниц и прочих общих зон */
  common: Point[][]
  width: number
  depth: number
}

export type StageData = { floors: StageFloor[]; rooms: StageRoom[]; showMoney: boolean }

export type PlaceSource = {
  id: string
  number: string
  area: number
  kind: string
}

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
]

export function parseLayout(json: string | null): FloorLayoutV2 | null {
  if (!json) return null
  try {
    const parsed: unknown = JSON.parse(json)
    return isLayoutV2(parsed) && Array.isArray(parsed.elements) ? parsed : null
  } catch {
    return null
  }
}

/** Размер здания по самому большому этажу: все этажи одной ширины, иначе не складываются. */
export function stageFootprint(floors: { totalArea: number | null; spaces: { area: number }[] }[]): { w: number; d: number } {
  const area = Math.max(60, ...floors.map((f) => Math.max(f.totalArea ?? 0, f.spaces.reduce((s, x) => s + Math.max(0, x.area), 0))))
  const d = Math.sqrt(area / 2)
  return { w: area / d, d }
}

/** Ряд комнат по ширине: доля ширины = доля площади, но не уже пятой части средней. */
function row(items: PlaceSource[], x: number, y: number, w: number, h: number): [string, Point[]][] {
  const avg = items.reduce((s, i) => s + Math.max(0, i.area), 0) / Math.max(1, items.length) || 1
  const weights = items.map((i) => Math.max(i.area, avg * 0.5))
  const total = weights.reduce((s, v) => s + v, 0)
  let cx = x
  return items.map((item, i) => {
    const iw = (weights[i] / total) * w
    const out: [string, Point[]] = [item.id, rect(cx, y, iw, h)]
    cx += iw
    return out
  })
}

const byNumber = (a: PlaceSource, b: PlaceSource) => a.number.localeCompare(b.number, "ru", { numeric: true })

/** Делим список на два ряда примерно равной площади, не нарушая порядок номеров. */
function halves(items: PlaceSource[]): [PlaceSource[], PlaceSource[]] {
  const total = items.reduce((s, i) => s + Math.max(1, i.area), 0)
  let sum = 0
  let cut = 0
  while (cut < items.length - 1 && sum < total / 2) sum += Math.max(1, items[cut++].area)
  return [items.slice(0, cut), items.slice(cut)]
}

/**
 * Где стоит каждое помещение этажа. Есть сохранённый план (он пишется и из
 * 3D-редактора) — берём его контуры. Нет — раскладываем по площадям вдоль
 * коридора. Помещения, которых нет на плане, встают отдельным рядом перед
 * этажом: потерять их из виду нельзя.
 */
export function placeFloor(
  kind: string,
  layoutJson: string | null,
  spaces: PlaceSource[],
  footprint: { w: number; d: number },
): { outlines: Map<string, Point[]>; common: Point[][]; width: number; depth: number } {
  const outlines = new Map<string, Point[]>()
  const common: Point[][] = []
  const rentable = spaces.filter((s) => s.kind !== "COMMON").sort(byNumber)
  const known = new Set(rentable.map((s) => s.id))
  const zone = isZoneFloor(kind)

  const layout = parseLayout(layoutJson)
  if (layout) {
    const shapes = layout.elements.flatMap((el): { spaceId: string | null; points: Point[] }[] => {
      if (el.type === "rect") return [{ spaceId: el.spaceId ?? null, points: rect(el.x, el.y, el.width, el.height) }]
      if (el.type === "polygon" && el.points.length > 2) return [{ spaceId: el.spaceId ?? null, points: el.points }]
      return []
    })
    if (shapes.some((s) => s.spaceId && known.has(s.spaceId))) {
      const xs = shapes.flatMap((s) => s.points.map((p) => p.x))
      const ys = shapes.flatMap((s) => s.points.map((p) => p.y))
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      // Центр — от холста, а не от контура: этажи разной формы должны стоять друг над другом.
      const [cx, cy] = [layout.width / 2, layout.height / 2]
      for (const s of shapes) {
        const points = s.points.map((p) => ({ x: p.x - cx, y: p.y - cy }))
        if (s.spaceId && known.has(s.spaceId) && !outlines.has(s.spaceId)) outlines.set(s.spaceId, points)
        else common.push(points)
      }
      const missing = rentable.filter((s) => !outlines.has(s.id))
      if (missing.length) {
        for (const [id, o] of row(missing, x0 - cx, y1 - cy + 1.5, Math.max(x1 - x0, 8), 4)) outlines.set(id, o)
      }
      return { outlines, common, width: x1 - x0, depth: y1 - y0 }
    }
  }

  const { w, d } = footprint
  if (zone) {
    for (const [id, o] of row(rentable, -w / 2, -d * 0.25, w, d * 0.5)) outlines.set(id, o)
    return { outlines, common, width: w, depth: d * 0.5 }
  }
  const corridor = Math.min(3, d * 0.2)
  if (rentable.length <= 5) {
    for (const [id, o] of row(rentable, -w / 2, -d / 2 + corridor, w, d - corridor)) outlines.set(id, o)
    common.push(rect(-w / 2, -d / 2, w, corridor))
  } else {
    const [back, front] = halves(rentable)
    const h = (d - corridor) / 2
    for (const [id, o] of row(back, -w / 2, -d / 2, w, h)) outlines.set(id, o)
    for (const [id, o] of row(front, -w / 2, corridor / 2, w, h)) outlines.set(id, o)
    common.push(rect(-w / 2, -corridor / 2, w, corridor))
  }
  return { outlines, common, width: w, depth: d }
}

/** Состояние помещения одним словом. Просрочка важнее подписи, подпись важнее «всё хорошо». */
export function roomState(r: { occupied: boolean; status: string; overdue: number; waitsSignature: boolean }): RoomState {
  if (r.occupied) return r.overdue > 0 ? "debt" : r.waitsSignature ? "sign" : "paid"
  return r.status === "VACANT" ? "free" : "repair"
}
