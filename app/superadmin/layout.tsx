import { redirect } from "next/navigation"
import { auth } from "@/auth"
import Link from "next/link"
import type { ReactNode } from "react"
import { ArrowLeft } from "lucide-react"
import { SuperadminNav } from "@/components/layout/superadmin-nav"
import { TopNavBrand } from "@/components/layout/top-nav"
import { UserMenu } from "@/components/layout/user-menu"
import { ThemeIconToggle } from "@/components/theme-icon-toggle"
import { formatPersonShortName, getDisplayInitial } from "@/lib/display-name"
import { I18nProvider } from "@/lib/i18n/client"
import { getLocale, getT } from "@/lib/i18n/server"
import { dictionaries, pickNamespaces } from "@/lib/i18n/messages"
import { LocaleSwitcher } from "@/components/i18n/locale-switcher"
import { DialogHost } from "@/components/ui/dialog-host"

/**
 * Панель владельца платформы. Язык — как везде: государственный по умолчанию,
 * русский переключается. Раздел словаря — superadmin; общие кнопки и
 * предметные названия берутся из common и domain, поэтому все три раздела
 * уезжают в провайдер: без них клиентские части покажут ключи вместо слов.
 */
export default async function SuperadminLayout({ children }: { children: ReactNode }) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!session.user.isPlatformOwner) redirect("/admin")
  const displayUserName = formatPersonShortName(session.user.name)
  const locale = await getLocale()
  const { t } = await getT(locale)

  return (
    <I18nProvider locale={locale} messages={pickNamespaces(dictionaries[locale], ["common", "domain", "superadmin"])}>
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 print:h-auto print:overflow-visible">
      <SuperadminNav
        brand={
          <TopNavBrand href="/superadmin" title="Commrent">
            <p className="truncate text-sm font-medium leading-tight text-slate-300">{t("superadmin.nav.role")}</p>
          </TopNavBrand>
        }
        actions={
          <UserMenu
            name={displayUserName}
            role={t("superadmin.nav.role")}
            initial={getDisplayInitial(displayUserName)}
            profileHref="/superadmin/profile"
            profileLabel={t("superadmin.nav.profile")}
            logoutLabel={t("common.actions.logout")}
            settings={<><LocaleSwitcher /><ThemeIconToggle /></>}
          >
            <Link
              href="/admin"
              className="flex min-h-11 items-center gap-3 px-4 text-[15px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-[18px] w-[18px]" aria-hidden />
              {t("superadmin.nav.backToCabinet")}
            </Link>
          </UserMenu>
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
