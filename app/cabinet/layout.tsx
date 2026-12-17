import { auth } from "@/auth"
import { redirect } from "next/navigation"
import Link from "next/link"
import { CircleHelp } from "lucide-react"
import { CabinetNav } from "@/components/layout/cabinet-nav"
import { TopNavBrand } from "@/components/layout/top-nav"
import { UserMenu } from "@/components/layout/user-menu"
import { NotificationBell } from "@/components/layout/notification-bell"
import { EmailNotVerifiedBanner } from "@/components/layout/email-not-verified-banner"
import { ThemeIconToggle } from "@/components/theme-icon-toggle"
import { db } from "@/lib/db"
import { formatPersonShortName, getDisplayInitial } from "@/lib/display-name"
import { I18nProvider } from "@/lib/i18n/client"
import { getLocale, getT } from "@/lib/i18n/server"
import { dictionaries, pickNamespaces } from "@/lib/i18n/messages"
import { LocaleSwitcher } from "@/components/i18n/locale-switcher"
import { DialogHost } from "@/components/ui/dialog-host"

export default async function CabinetLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()
  if (!session) redirect("/login")
  // Платформенный админ никогда не должен попадать в кабинет арендатора,
  // даже если у него role=TENANT в БД.
  if (session.user.isPlatformOwner) redirect("/superadmin")
  if (session.user.role !== "TENANT") redirect("/admin")
  const displayUserName = formatPersonShortName(session.user.name)
  const locale = await getLocale()
  const { t } = await getT(locale)

  const [tenant, unreadNotifications, userMail, org] = await Promise.all([
    db.tenant.findUnique({
      where: { userId: session.user.id },
      select: { companyName: true },
    }),
    db.notification.count({
      where: { userId: session.user.id, isRead: false },
    }).catch(() => 0),
    db.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, emailVerifiedAt: true, mustChangePassword: true },
    }).catch(() => null),
    session.user.organizationId
      ? db.organization.findUnique({
          where: { id: session.user.organizationId },
          select: { isActive: true, isSuspended: true },
        }).catch(() => null)
      : Promise.resolve(null),
  ])

  // Организация деактивирована/приостановлена — закрываем кабинет (как для /admin).
  if (org && (!org.isActive || org.isSuspended)) {
    redirect("/login")
  }

  // Принудительная смена пароля при первом входе.
  if (userMail?.mustChangePassword) {
    redirect("/change-password")
  }

  return (
    // В браузер уходят только общие слова и кабинет — не словарь админки.
    <I18nProvider
      locale={locale}
      messages={pickNamespaces(dictionaries[locale], [
        "common",
        "domain",
        "cabinet",
        "cabinetHome",
        "cabinetCalendar",
        "cabinetSupport",
      ])}
    >
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 print:h-auto print:overflow-visible">
      {userMail && !userMail.emailVerifiedAt && (
        <EmailNotVerifiedBanner email={userMail.email} profileHref="/cabinet/profile" />
      )}
      <CabinetNav
        brand={
          <TopNavBrand href="/cabinet" title="Commrent">
            <p className="max-w-[46vw] truncate text-sm font-medium leading-tight text-slate-300 lg:max-w-[13rem]">
              {tenant?.companyName ?? t("cabinet.shell.cabinetTitle")}
            </p>
          </TopNavBrand>
        }
        actions={
          <>
            <NotificationBell unreadCount={unreadNotifications} />
            <UserMenu
              name={displayUserName}
              role={t("cabinet.shell.tenantRole")}
              initial={getDisplayInitial(displayUserName)}
              profileHref="/cabinet/profile"
              profileLabel={t("cabinet.nav.profile")}
              logoutLabel={t("common.actions.logout")}
              settings={<><LocaleSwitcher /><ThemeIconToggle /></>}
            >
              <Link
                href="/cabinet/faq"
                className="flex min-h-11 items-center gap-3 px-4 text-[15px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <CircleHelp className="h-[18px] w-[18px]" aria-hidden />
                {t("cabinet.nav.faq")}
              </Link>
            </UserMenu>
          </>
        }
      />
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
