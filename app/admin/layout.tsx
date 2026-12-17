import * as Sentry from "@sentry/nextjs"
import { Suspense } from "react"
import { auth } from "@/auth"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { AdminNav } from "@/components/layout/admin-nav"
import { TopNavBrand } from "@/components/layout/top-nav"
import { UserMenu } from "@/components/layout/user-menu"
import { I18nProvider } from "@/lib/i18n/client"
import { getLocale, getT } from "@/lib/i18n/server"
import { dictionaries, pickNamespaces } from "@/lib/i18n/messages"
import { NotificationBell } from "@/components/layout/notification-bell"
import { BuildingSwitcher } from "@/components/layout/building-switcher"
import { CommandPaletteLoader } from "@/components/layout/command-palette-loader"
import { ImpersonateBanner } from "@/components/layout/impersonate-banner"
import { PlatformViewBanner } from "@/components/layout/platform-view-banner"
import { SubscriptionBanner } from "@/components/layout/subscription-banner"
import { EmailNotVerifiedBanner } from "@/components/layout/email-not-verified-banner"
import { ThemeIconToggle } from "@/components/theme-icon-toggle"
import { LocaleSwitcher } from "@/components/i18n/locale-switcher"
import { AdminSelectOrg } from "@/components/superadmin/admin-select-org"
import { db } from "@/lib/db"
import { CURRENT_BUILDING_COOKIE, resolveCurrentBuildingIdFromSelection } from "@/lib/current-building"
import { isOwnerLike } from "@/lib/building-access"
import { getValidatedImpersonateData, getCurrentOrgId } from "@/lib/org"
import { safeServerValue } from "@/lib/server-fallback"
import { measureServerRoute, measureServerStep } from "@/lib/server-performance"
import { formatPersonShortName, getDisplayInitial } from "@/lib/display-name"
import {
  getCachedAdminShellBuildings,
  getCachedAdminShellOrg,
  getCachedAdminShellSections,
  getCachedAdminShellUser,
  getCachedUnreadNotificationCount,
} from "@/lib/admin-shell-cache"
import { isTenantRole } from "@/lib/role-capabilities"
import { DialogHost } from "@/components/ui/dialog-host"
import type { TextKey } from "@/lib/i18n/translate"
import type { Messages } from "@/lib/i18n/messages"

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return measureServerRoute("/admin/layout", () => renderAdminLayout(children))
}

async function renderAdminLayout(children: React.ReactNode) {
  const session = await auth()
  if (!session) redirect("/login")
  const isPlatformOwner = session.user.isPlatformOwner ?? false
  // Sentry user context — без email/PII (sendDefaultPii: false). Помогает группировать
  // ошибки по пользователям и понимать impact инцидентов.
  Sentry.setUser({
    id: session.user.id,
    role: session.user.role,
    organizationId: session.user.organizationId ?? undefined,
    isPlatformOwner,
  })
  // Платформенному админу разрешаем доступ к /admin независимо от role.
  if (!isPlatformOwner && isTenantRole(session.user.role)) {
    redirect("/cabinet")
  }
  // Параллельно: некешируемая проверка смены пароля и impersonate-контекст —
  // не держим их последовательно, чтобы не растягивать TTFB.
  const [passwordCheck, impersonate] = await Promise.all([
    db.user.findUnique({
      where: { id: session.user.id },
      select: { mustChangePassword: true },
    }).catch(() => null),
    isPlatformOwner ? getValidatedImpersonateData().catch(() => null) : Promise.resolve(null),
  ])
  // Принудительная смена пароля при первом входе (актуальное значение из БД).
  if (passwordCheck?.mustChangePassword) {
    redirect("/change-password")
  }
  const currentOrgId = isPlatformOwner
    ? (impersonate?.orgId ?? await getCurrentOrgId().catch(() => null))
    : (session.user.organizationId ?? null)

  // Платформенный админ без выбранной организации — показываем экран выбора
  if (isPlatformOwner && !currentOrgId && !impersonate) {
    const orgs = await measureServerStep("/admin/layout", "platform-org-picker", safeServerValue(
      db.organization.findMany({
        orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
        include: {
          plan: { select: { name: true } },
          _count: { select: { buildings: true, users: true } },
        },
      }),
      [],
      { source: "admin.layout.orgPicker", route: "/admin", userId: session.user.id },
    ))

    const mapped = orgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      isActive: o.isActive,
      isSuspended: o.isSuspended,
      planExpiresAt: o.planExpiresAt,
      planName: o.plan?.name ?? null,
      buildingsCount: o._count.buildings,
      usersCount: o._count.users,
      hasOwner: !!o.ownerUserId,
    }))

    const { t } = await getT()
    return (
      <AdminSelectOrg
        orgs={mapped}
        userName={formatPersonShortName(session.user.name, t("adminShell.scope.platform"))}
      />
    )
  }

  // Каркас отдаётся сразу; данные шапки (кешируются) стримятся
  // через Suspense, поэтому страница (children) начинает рендериться немедленно,
  // а не ждёт shell-данные. Это резко снижает TTFB всех /admin-страниц.
  const locale = await getLocale()

  return (
    // Общие слова, предметные названия и каркас — в браузер уходит только это,
    // словари конкретных разделов подключают их собственные layout-файлы.
    <I18nProvider locale={locale} messages={pickNamespaces(dictionaries[locale], ["common", "domain", "adminShell"])}>
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 print:h-auto print:overflow-visible">
      <CommandPaletteLoader />
      <Suspense fallback={
        <div className="shrink-0">
          <div className="h-[60px] bg-slate-900 lg:h-[66px]" />
          <div className="h-12 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      }>
        <HeaderChrome
          userId={session.user.id}
          userName={session.user.name}
          role={session.user.role}
          isPlatformOwner={isPlatformOwner}
          currentOrgId={currentOrgId}
          isImpersonating={!!impersonate}
        />
      </Suspense>
      <main className="flex-1 overflow-y-auto p-4 pb-24 sm:p-6 sm:pb-24 lg:pb-6 print:overflow-visible print:p-0">
        <div className="mx-auto max-w-[1352px]">{children}</div>
      </main>
      {/* Общие окна «подтвердить?»/«введите текст» — внутри провайдера
          словаря: их кнопки берут подписи из common.actions. */}
      <DialogHost />
    </div>
    </I18nProvider>
  )
}

async function HeaderChrome({
  userId,
  userName,
  role,
  isPlatformOwner,
  currentOrgId,
  isImpersonating,
}: {
  userId: string
  userName: string | null | undefined
  role: string
  isPlatformOwner: boolean
  currentOrgId: string | null
  isImpersonating: boolean
}) {
  const { t } = await getT()
  const [currentOrg, freshUser, allBuildings, unreadNotifications, allowedSections] = await measureServerStep("/admin/layout", "header-data", Promise.all([
    currentOrgId
      ? safeServerValue(
          getCachedAdminShellOrg(currentOrgId),
          null,
          { source: "admin.layout.currentOrg", route: "/admin", orgId: currentOrgId, userId },
        )
      : Promise.resolve(null),
    safeServerValue(
      getCachedAdminShellUser(userId),
      null,
      { source: "admin.layout.freshUser", route: "/admin", orgId: currentOrgId ?? undefined, userId },
    ),
    currentOrgId
      ? safeServerValue(
          getCachedAdminShellBuildings(userId, currentOrgId, role, isPlatformOwner),
          [] as Array<{ id: string; name: string; address: string }>,
          { source: "admin.layout.accessibleBuildings", route: "/admin", orgId: currentOrgId, userId },
        )
      : Promise.resolve([] as Array<{ id: string; name: string; address: string }>),
    safeServerValue(
      getCachedUnreadNotificationCount(userId),
      0,
      { source: "admin.layout.unreadNotifications", route: "/admin", orgId: currentOrgId ?? undefined, userId },
    ),
    getCachedAdminShellSections(userId, role, isPlatformOwner, currentOrgId),
  ]))

  const store = await cookies()
  const currentBuildingId = resolveCurrentBuildingIdFromSelection({
    cookieValue: store.get(CURRENT_BUILDING_COOKIE)?.value,
    accessibleBuildings: allBuildings,
    role,
    isPlatformOwner,
  })
  const building = allBuildings.find((item) => item.id === currentBuildingId) ?? null
  const isPlatformView = isPlatformOwner && !isImpersonating && !!currentOrg
  const organizationOwnerName = role === "OWNER"
    ? currentOrg?.directorName?.trim() || currentOrg?.shortName?.trim() || null
    : null
  const displayUserName = formatPersonShortName(organizationOwnerName || freshUser?.name?.trim() || userName)

  const now = new Date()
  const planExpiresAt = currentOrg?.planExpiresAtIso ? new Date(currentOrg.planExpiresAtIso) : null
  const isExpired = !!(planExpiresAt && planExpiresAt < now)
  const daysLeft = planExpiresAt
    ? Math.max(0, Math.ceil((planExpiresAt.getTime() - now.getTime()) / 86_400_000))
    : null
  const aggregateLabel = isOwnerLike(role, isPlatformOwner)
    ? t("adminShell.scope.allBuildings")
    : t("adminShell.scope.myBuildings")
  const aggregateSubtitle = isOwnerLike(role, isPlatformOwner)
    ? t("adminShell.scope.allSubtitle")
    : t("adminShell.scope.mySubtitle")
  const roleKey = `domain.roles.${role}` as TextKey<Messages>
  const roleLabel = t(roleKey) === roleKey ? role : t(roleKey)
  const logoUrl = currentOrg?.logoUrl ?? null

  return (
    <>
      {isImpersonating && currentOrg && <ImpersonateBanner orgName={currentOrg.name} />}
      {isPlatformView && currentOrg && <PlatformViewBanner orgName={currentOrg.name} />}
      {!isImpersonating && !isPlatformView && currentOrg && (
        <SubscriptionBanner
          daysLeft={daysLeft}
          isSuspended={currentOrg.isSuspended ?? false}
          isExpired={isExpired}
        />
      )}
      {freshUser?.email && !freshUser.emailVerifiedAtIso && (
        <EmailNotVerifiedBanner email={freshUser.email} profileHref="/admin/profile" />
      )}
      <AdminNav
        isOwner={role === "OWNER"}
        allowedSections={allowedSections}
        brand={
          // Есть логотип организации — показываем её имя, иначе Commrent.
          <TopNavBrand
            href="/admin"
            logoUrl={logoUrl}
            title={(logoUrl && (currentOrg?.shortName?.trim() || currentOrg?.name)) || "Commrent"}
          >
            <BuildingSwitcher
              current={building ? { id: building.id, name: building.name, address: building.address } : null}
              options={allBuildings}
              canCreate={role === "OWNER"}
              aggregateLabel={allBuildings.length > 1 || !building ? aggregateLabel : undefined}
              aggregateSubtitle={aggregateSubtitle}
            />
          </TopNavBrand>
        }
        actions={
          <>
            <NotificationBell unreadCount={unreadNotifications} />
            <UserMenu
              name={displayUserName}
              role={roleLabel}
              initial={getDisplayInitial(displayUserName)}
              profileHref="/admin/profile"
              profileLabel={t("adminShell.shell.profile")}
              logoutLabel={t("common.actions.logout")}
              settings={<><LocaleSwitcher /><ThemeIconToggle /></>}
            />
          </>
        }
      />
    </>
  )
}
