import { describe, expect, it } from "vitest"
import { placeFloor, roomState, stageFootprint } from "./building-stage"

const sp = (id: string, area: number, kind = "RENTABLE") => ({ id, number: id, area, kind })
const fp = { w: 20, d: 10 }

describe("placeFloor", () => {
  it("без плана раскладывает все сдаваемые помещения внутри здания", () => {
    const spaces = [sp("1", 30), sp("2", 10), sp("3", 0), sp("hall", 40, "COMMON"), ...["4", "5", "6", "7"].map((n) => sp(n, 25))]
    const { outlines } = placeFloor("FLOOR", null, spaces, fp)
    expect(outlines.size).toBe(7)
    for (const o of outlines.values()) for (const p of o) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(10.001)
      expect(Math.abs(p.y)).toBeLessThanOrEqual(5.001)
    }
  })

  it("берёт контуры из сохранённого плана, а пропавшие ставит рядом", () => {
    const layout = JSON.stringify({ version: 2, width: 20, height: 10, elements: [
      { type: "rect", id: "a", spaceId: "1", x: 0, y: 0, width: 10, height: 10 },
      { type: "polygon", id: "b", kind: "common", points: [{ x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }] },
    ] })
    const { outlines, common } = placeFloor("FLOOR", layout, [sp("1", 100), sp("2", 20)], fp)
    expect(outlines.get("1")?.[0]).toEqual({ x: -10, y: -5 })
    expect(Math.min(...outlines.get("2")!.map((p) => p.y))).toBeGreaterThan(5)
    expect(common).toHaveLength(1)
  })

  it("битый или чужой план не ломает раскладку", () => {
    for (const json of ["{", "null", JSON.stringify({ version: 2, width: 1, height: 1, elements: [] })]) {
      expect(placeFloor("FLOOR", json, [sp("1", 20)], fp).outlines.size).toBe(1)
    }
  })

  it("пустой этаж и здание без площадей не дают NaN", () => {
    const f = stageFootprint([{ totalArea: null, spaces: [] }])
    expect(f.w).toBeGreaterThan(0)
    expect(placeFloor("FLOOR", null, [], f).outlines.size).toBe(0)
  })
})

describe("roomState", () => {
  const base = { occupied: true, status: "OCCUPIED", overdue: 0, waitsSignature: false }
  it("просрочка важнее подписи", () => expect(roomState({ ...base, overdue: 1, waitsSignature: true })).toBe("debt"))
  it("ждёт подписи", () => expect(roomState({ ...base, waitsSignature: true })).toBe("sign"))
  it("сдано", () => expect(roomState(base)).toBe("paid"))
  it("свободно и ремонт", () => {
    expect(roomState({ ...base, occupied: false, status: "VACANT" })).toBe("free")
    expect(roomState({ ...base, occupied: false, status: "MAINTENANCE" })).toBe("repair")
  })
})
