import "server-only"
import { db } from "@/lib/db"
import { calculateTenantMonthlyRent } from "@/lib/rent"
import { shortCompanyName } from "@/lib/company-name"
import { isObjectSpace, isZoneFloor, normalizeFloorKind } from "@/lib/zone-kinds"
import { placeFloor, roomState, stageFootprint, type StageData, type StageRoom } from "@/lib/building-stage"

const tenantSelect = {
  id: true,
  companyName: true,
  contractEnd: true,
  deletedAt: true,
  customRate: true,
  fixedMonthlyRent: true,
  rentSchedule: true,
  space: { select: { area: true, floor: { select: { ratePerSqm: true } } } },
  tenantSpaces: { select: { space: { select: { area: true, floor: { select: { ratePerSqm: true } } } } } },
  fullFloors: { select: { fixedMonthlyRent: true } },
} as const

/**
 * Данные 3D-здания для главной. Доступ к зданию проверяет вызывающий код.
 * showMoney=false — у сотрудника нет раздела «Финансы»: суммы и просрочку не отдаём вовсе.
 */
export async function getBuildingStage(buildingId: string, showMoney: boolean): Promise<StageData> {
  const floors = await db.floor.findMany({
    where: { buildingId },
    orderBy: { number: "asc" },
    select: {
      id: true, name: true, number: true, kind: true, ratePerSqm: true, totalArea: true, layoutJson: true,
      fullFloorTenant: { select: tenantSelect },
      spaces: {
        select: {
          id: true, number: true, area: true, status: true, kind: true,
          tenant: { select: tenantSelect },
          tenantSpaces: { select: { tenant: { select: tenantSelect } } },
        },
      },
    },
  })

  type Tenant = NonNullable<(typeof floors)[number]["fullFloorTenant"]>
  const alive = (t: Tenant | null | undefined) => (t && !t.deletedAt ? t : null)
  const occupant = (f: (typeof floors)[number], s: (typeof floors)[number]["spaces"][number]) => {
    const own = alive(s.tenantSpaces[0]?.tenant) ?? alive(s.tenant)
    return { tenant: own ?? alive(f.fullFloorTenant), wholeFloor: !own }
  }

  const rented = floors.flatMap((f) => f.spaces.filter((s) => s.kind !== "COMMON").map((s) => occupant(f, s).tenant?.id)).filter((id): id is string => !!id)
  const roomsOf = new Map<string, number>()
  for (const id of rented) roomsOf.set(id, (roomsOf.get(id) ?? 0) + 1)
  const tenantIds = [...roomsOf.keys()]

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const [overdue, contracts] = tenantIds.length === 0 ? [[], []] : await Promise.all([
    showMoney
      ? db.charge.groupBy({
          by: ["tenantId"],
          where: { tenantId: { in: tenantIds }, isPaid: false, deletedAt: null, dueDate: { lt: today } },
          _sum: { amount: true },
        })
      : Promise.resolve([]),
    db.contract.findMany({
      where: { tenantId: { in: tenantIds }, deletedAt: null, status: { in: ["SIGNED", "SENT", "VIEWED", "SIGNED_BY_TENANT"] } },
      select: { tenantId: true, status: true },
    }),
  ])
  const overdueOf = new Map(overdue.map((o) => [o.tenantId, o._sum.amount ?? 0]))
  const signed = new Set(contracts.filter((c) => c.status === "SIGNED").map((c) => c.tenantId))
  const waiting = new Set(contracts.filter((c) => c.status !== "SIGNED" && !signed.has(c.tenantId)).map((c) => c.tenantId))

  const footprint = stageFootprint(floors.filter((f) => !isZoneFloor(f.kind)))
  const rooms: StageRoom[] = []
  const stageFloors = floors.map((f) => {
    const placed = placeFloor(f.kind, f.layoutJson, f.spaces, footprint)
    for (const s of f.spaces) {
      const outline = placed.outlines.get(s.id)
      if (!outline) continue
      const { tenant, wholeFloor } = occupant(f, s)
      const debt = tenant ? overdueOf.get(tenant.id) ?? 0 : 0
      rooms.push({
        id: s.id,
        floorId: f.id,
        number: s.number,
        area: s.area,
        isPlace: isZoneFloor(f.kind) || isObjectSpace(s.kind),
        state: roomState({ occupied: !!tenant || s.status === "OCCUPIED", status: s.status, overdue: debt, waitsSignature: !!tenant && waiting.has(tenant.id) }),
        tenant: tenant && {
          id: tenant.id,
          name: shortCompanyName(tenant.companyName),
          contractEnd: tenant.contractEnd?.toISOString() ?? null,
          wholeFloor,
          rooms: roomsOf.get(tenant.id) ?? 1,
        },
        rent: showMoney ? (tenant ? calculateTenantMonthlyRent(tenant) : s.area * f.ratePerSqm) : null,
        overdue: showMoney ? debt : null,
        outline,
      })
    }
    return { id: f.id, name: f.name, number: f.number, kind: normalizeFloorKind(f.kind), common: placed.common, width: placed.width, depth: placed.depth }
  })
  return { floors: stageFloors, rooms, showMoney }
}
