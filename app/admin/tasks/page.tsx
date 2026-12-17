export const dynamic = "force-dynamic"

import { db } from "@/lib/db"
import { STATUS_COLORS, PRIORITY_COLORS } from "@/lib/utils"
import { Calendar, CheckSquare } from "lucide-react"
import { cn } from "@/lib/utils"
import { TaskDialog } from "./task-dialog"
import { updateTaskStatus, deleteTask } from "@/app/actions/tasks"
import { DeleteAction } from "@/components/ui/delete-action"
import { EmptyState } from "@/components/ui/empty-state"
import { PaginationControls } from "@/components/ui/pagination-controls"
import { PageHeader } from "@/components/ui/page"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { auth } from "@/auth"
import { requireOrgAccess } from "@/lib/org"
import { getAllowedCapabilityKeysForUser } from "@/lib/capabilities"
import { taskScope } from "@/lib/tenant-scope"
import { getCurrentBuildingId } from "@/lib/current-building"
import { assertBuildingInOrg } from "@/lib/scope-guards"
import { getAccessibleBuildingIdsForSession } from "@/lib/building-access"
import { DEFAULT_PAGE_SIZE, normalizePage, pageSkip } from "@/lib/pagination"
import { safeServerValue } from "@/lib/server-fallback"
import { getT, getLocale } from "@/lib/i18n/server"
import { formatMoneyL, formatDateShortL } from "@/lib/i18n/format"
import type { Prisma } from "@/app/generated/prisma/client"
import Link from "next/link"

const TASK_FILTERS = [
  { key: "all", statuses: null, color: "text-slate-700 dark:text-slate-300" },
  { key: "new", statuses: ["NEW"], color: "text-blue-700 dark:text-blue-300" },
  { key: "active", statuses: ["IN_PROGRESS"], color: "text-amber-700 dark:text-amber-300" },
  { key: "done", statuses: ["DONE"], color: "text-emerald-700 dark:text-emerald-300" },
] as const

// Подписи из словаря; значение вне списка (старые записи) показываем как есть.
const STATUS_KEYS = ["NEW", "IN_PROGRESS", "DONE", "CLOSED", "POSTPONED"] as const
const PRIORITY_KEYS = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const
const CATEGORY_KEYS = ["REPAIR", "PLUMBING", "ELECTRICAL", "CLEANING", "SECURITY", "OTHER"] as const

type TaskFilterKey = (typeof TASK_FILTERS)[number]["key"]

function normalizeFilter(value: string | string[] | undefined): TaskFilterKey {
  const raw = Array.isArray(value) ? value[0] : value
  return TASK_FILTERS.some((filter) => filter.key === raw) ? raw as TaskFilterKey : "all"
}

export default async function TasksPage({
  searchParams,
}: {
  searchParams?: Promise<{ status?: string | string[]; page?: string | string[] }>
}) {
  const { orgId } = await requireOrgAccess()
  const { t } = await getT()
  const locale = await getLocale()
  const statusLabel = (value: string) =>
    STATUS_KEYS.includes(value as (typeof STATUS_KEYS)[number])
      ? t(`domain.statuses.${value as (typeof STATUS_KEYS)[number]}`)
      : value
  // Приоритеты у задач названы как в форме создания — берём подписи оттуда.
  const priorityLabel = (value: string) =>
    PRIORITY_KEYS.includes(value as (typeof PRIORITY_KEYS)[number])
      ? t(`adminService.tasks.dialog.priorities.${value as (typeof PRIORITY_KEYS)[number]}`)
      : value
  const categoryLabel = (value: string) =>
    CATEGORY_KEYS.includes(value as (typeof CATEGORY_KEYS)[number])
      ? t(`adminService.tasks.categories.${value as (typeof CATEGORY_KEYS)[number]}`)
      : value
  // Гранулярные права: кнопки-действия показываются только при наличии своего права.
  const session = await auth()
  const caps = session?.user
    ? new Set(await getAllowedCapabilityKeysForUser({
        userId: session.user.id,
        role: session.user.role,
        isPlatformOwner: !!session.user.isPlatformOwner,
        orgId,
      }))
    : new Set<string>()
  const canManage = caps.has("tasks.manage")
  const safe = <T,>(source: string, promise: Promise<T>, fallback: T) =>
    safeServerValue(promise, fallback, { source, route: "/admin/tasks", orgId })
  const resolvedSearchParams = await searchParams
  const selectedFilter = normalizeFilter(resolvedSearchParams?.status)
  const page = normalizePage(resolvedSearchParams?.page)
  const selectedFilterConfig = TASK_FILTERS.find((filter) => filter.key === selectedFilter) ?? TASK_FILTERS[0]
  const currentBuildingId = await getCurrentBuildingId()
  if (currentBuildingId) await assertBuildingInOrg(currentBuildingId, orgId)
  const accessibleBuildingIds = await getAccessibleBuildingIdsForSession(orgId)
  const visibleBuildingIds = currentBuildingId ? [currentBuildingId] : accessibleBuildingIds
  const selectedStatuses = selectedFilterConfig.statuses as readonly string[] | null
  const baseWhere: Prisma.TaskWhereInput = {
    AND: [
      taskScope(orgId),
      {
        OR: [
          { buildingId: { in: visibleBuildingIds } },
          { buildingId: null, createdBy: { organizationId: orgId } },
        ],
      },
    ],
  }
  const tasksWhere: Prisma.TaskWhereInput = selectedStatuses
    ? { AND: [baseWhere, { status: { in: [...selectedStatuses] } }] }
    : baseWhere

  const [tasks, totalTasks, statusGroups, totalAllTasks, staffUsers, buildingOptions] = await Promise.all([
    safe(
      "admin.tasks.items",
      db.task.findMany({
        where: tasksWhere,
        select: {
          id: true, title: true, description: true, category: true,
          priority: true, status: true, floorNumber: true, spaceNumber: true,
          estimatedCost: true, actualCost: true, dueDate: true, createdAt: true,
          createdBy: { select: { name: true } },
          assignedTo: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: pageSkip(page),
        take: DEFAULT_PAGE_SIZE,
      }),
      [],
    ),
    safe("admin.tasks.total", db.task.count({ where: tasksWhere }), 0),
    safe(
      "admin.tasks.statusGroups",
      db.task.groupBy({
        by: ["status"],
        where: baseWhere,
        _count: { _all: true },
      }),
      [],
    ),
    safe("admin.tasks.totalAll", db.task.count({ where: baseWhere }), 0),
    safe(
      "admin.tasks.staffUsers",
      db.user.findMany({
        where: { role: { not: "TENANT" }, isActive: true, organizationId: orgId },
        select: { id: true, name: true },
      }),
      [],
    ),
    safe(
      "admin.tasks.buildingOptions",
      db.building.findMany({
        where: { id: { in: visibleBuildingIds }, organizationId: orgId, isActive: true },
        select: { id: true, name: true },
        orderBy: { createdAt: "asc" },
      }),
      [],
    ),
  ])

  const countByStatus = new Map(statusGroups.map((group) => [group.status, group._count._all]))

  const filterCounts = TASK_FILTERS.reduce<Record<TaskFilterKey, number>>((acc, filter) => {
    const statuses = filter.statuses as readonly string[] | null
    acc[filter.key] = statuses
      ? statuses.reduce((sum, status) => sum + (countByStatus.get(status) ?? 0), 0)
      : totalAllTasks
    return acc
  }, { all: 0, new: 0, active: 0, done: 0 })

  const stats = {
    total: totalAllTasks,
    new: filterCounts.new,
    inProgress: filterCounts.active,
    done: filterCounts.done,
  }

  return (
    <div className="space-y-5">
      <PageHeader
        icon={CheckSquare}
        title={t("adminService.tasks.title")}
        subtitle={t("adminService.tasks.subtitle", { total: stats.total, inProgress: stats.inProgress })}
        actions={canManage ? <TaskDialog staffUsers={staffUsers} buildings={buildingOptions} currentBuildingId={currentBuildingId} /> : undefined}
      />

      {/* Status tabs */}
      <div className="flex flex-wrap gap-2">
        {TASK_FILTERS.map((tab) => {
          const active = selectedFilter === tab.key
          return (
          <Link
            key={tab.key}
            href={tab.key === "all" ? "/admin/tasks" : `/admin/tasks?status=${tab.key}`}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors",
              active
                ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50",
            )}
          >
            {t(`adminService.tasks.filters.${tab.key}`)}
            <span className={`rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-semibold ${tab.color}`}>
              {filterCounts[tab.key]}
            </span>
          </Link>
        )})}
      </div>

      {/* Tasks list */}
      <div className="space-y-3">
        {tasks.map((task) => (
          <Card
            key={task.id}
            className="block p-5 hover:shadow-sm transition-shadow"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{task.title}</h3>
                  <Badge className={cn(STATUS_COLORS[task.status] ?? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400")}>
                    {statusLabel(task.status)}
                  </Badge>
                  <Badge className={cn(PRIORITY_COLORS[task.priority] ?? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400")}>
                    {priorityLabel(task.priority)}
                  </Badge>
                  {task.category && (
                    <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                      {categoryLabel(task.category)}
                    </Badge>
                  )}
                </div>
                {task.description && (
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{task.description}</p>
                )}
                <div className="flex items-center gap-4 mt-2 text-xs text-slate-400 dark:text-slate-500 flex-wrap">
                  {task.floorNumber !== null && <span>{t("adminService.tasks.floor", { number: task.floorNumber })}</span>}
                  {task.spaceNumber && <span>{t("adminService.tasks.space", { number: task.spaceNumber })}</span>}
                  {task.assignedTo && <span>{t("adminService.tasks.assignee")} <span className="text-slate-600 dark:text-slate-400">{task.assignedTo.name}</span></span>}
                  <span>{t("adminService.tasks.createdBy")} {task.createdBy.name}</span>
                  {task.dueDate && (
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {t("adminService.tasks.due", { date: formatDateShortL(locale, task.dueDate) })}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                {task.estimatedCost !== null && (
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">~{formatMoneyL(locale, task.estimatedCost)}</p>
                )}
                {task.actualCost !== null && (
                  <p className="text-xs text-slate-400 dark:text-slate-500">{t("adminService.tasks.fact", { amount: formatMoneyL(locale, task.actualCost) })}</p>
                )}
                {/* Quick status change */}
                {canManage && (
                <div className="flex items-center gap-2">
                  {task.status === "NEW" && (
                    <form action={async () => { "use server"; await updateTaskStatus(task.id, "IN_PROGRESS") }}>
                      <button type="submit" className="text-xs px-2 py-1 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-500/30">
                        {t("adminService.tasks.toWork")}
                      </button>
                    </form>
                  )}
                  {task.status === "IN_PROGRESS" && (
                    <form action={async () => { "use server"; await updateTaskStatus(task.id, "DONE") }}>
                      <button type="submit" className="text-xs px-2 py-1 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 dark:hover:bg-emerald-500/30">
                        {t("adminService.tasks.markDone")}
                      </button>
                    </form>
                  )}
                  <DeleteAction
                    action={deleteTask.bind(null, task.id)}
                    entity={t("adminService.tasks.deleteEntity")}
                    successMessage={t("adminService.tasks.deleted")}
                  />
                </div>
                )}
              </div>
            </div>
          </Card>
        ))}

        {tasks.length === 0 && (
          <Card className="block py-16 text-center">
            {totalAllTasks === 0 ? (
              <EmptyState
                icon={<CheckSquare className="h-5 w-5" />}
                title={t("adminService.tasks.emptyTitle")}
                description={t("adminService.tasks.emptyDescription")}
                actions={[
                  { href: "/admin/staff", label: t("adminService.tasks.emptyCheckStaff") },
                  { href: "/admin/faq", label: t("adminService.tasks.emptyHowTo"), variant: "secondary" },
                ]}
              />
            ) : (
              <EmptyState
                icon={<CheckSquare className="h-5 w-5" />}
                title={t("adminService.tasks.filterEmptyTitle")}
                description={t("adminService.tasks.filterEmptyDescription")}
                actions={[
                  { href: "/admin/tasks", label: t("adminService.tasks.showAll") },
                ]}
              />
            )}
          </Card>
        )}
      </div>
      <PaginationControls
        basePath="/admin/tasks"
        page={page}
        pageSize={DEFAULT_PAGE_SIZE}
        total={totalTasks}
        params={{ status: selectedFilter }}
      />
    </div>
  )
}
