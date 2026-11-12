import { auth } from "@/auth"
import { db } from "@/lib/db"
import { canEdit, canView, fallbackCanEdit, fallbackCanView, getAllowedSections, SECTIONS, type Section } from "@/lib/acl"
import { parsePlanFeatures } from "@/lib/plan-capabilities"
import { requireOrgAccess } from "@/lib/org"
import { capabilityKeyFromPermission, capabilityPermissionKey, userCapabilityRole } from "@/lib/capability-keys"
import { planFeatureLabel } from "@/lib/plan-capabilities"
import { getT } from "@/lib/i18n/server"
import type { Messages } from "@/lib/i18n/messages"
import type { Translator } from "@/lib/i18n/translate"
import { redirect } from "next/navigation"

export {
  CAPABILITY_PERMISSION_PREFIX,
  capabilityKeyFromPermission,
  capabilityPermissionKey,
} from "@/lib/capability-keys"

export type CapabilityLevel = "view" | "edit" | "sensitive"
export type CapabilityRisk = "normal" | "business" | "sensitive"

export type ActionCapability = {
  key: string
  label: string
  description: string
  section: Section
  level: CapabilityLevel
  group: string
  requiredFeature?: string
  risk?: CapabilityRisk
}

export type ActionCapabilityGroup = {
  key: string
  label: string
  description: string
  capabilities: readonly ActionCapability[]
}

/**
 * Справочник точных прав.
 *
 * Ключ (`key`) — часть контракта: он лежит в таблице role_permissions, в ролях
 * организаций и в проверках app/actions/**. Переводить и переименовывать его
 * нельзя.
 *
 * Подписи для интерфейса живут в словаре — adminRefs.capabilities.<код>.label
 * и .description (см. capabilityLabel ниже). Русский текст остаётся здесь по
 * двум причинам: он идёт в журнал действий как исторический след (details.label
 * в app/actions/permissions.ts) и работает запасным, если право появится
 * раньше перевода.
 */
export const ACTION_CAPABILITY_GROUPS: readonly ActionCapabilityGroup[] = [
  {
    key: "access",
    label: "Пользователи и доступ",
    description: "Кто может приглашать людей, менять должности и управлять правами.",
    capabilities: [
      cap("users.invite", "Приглашать пользователей", "Создание нового пользователя внутри организации.", "users", "edit", "access", "roleBuilder"),
      cap("users.edit", "Редактировать пользователей", "Изменение контактов, роли и привязки к зданиям.", "users", "edit", "access", "roleBuilder"),
      cap("users.resetPassword", "Сбрасывать пароль", "Выдача нового пароля сотруднику или администратору.", "users", "sensitive", "access", "roleBuilder", "sensitive"),
      cap("users.deactivate", "Отключать пользователей", "Блокировка или повторная активация доступа.", "users", "sensitive", "access", "roleBuilder", "sensitive"),
      cap("users.delete", "Удалять пользователей", "Удаление профиля или деактивация связанного пользователя.", "users", "sensitive", "access", "roleBuilder", "sensitive"),
      cap("roles.create", "Создавать должности", "Добавление новой должности владельцем.", "roles", "sensitive", "access", "roleBuilder", "business"),
      cap("roles.editSections", "Менять доступ к разделам", "Включение страниц и права редактирования для должности.", "roles", "sensitive", "access", "roleBuilder", "business"),
      cap("roles.editActions", "Менять точные действия", "Включение отдельных кнопок и серверных действий.", "roles", "sensitive", "access", "roleBuilder", "business"),
      cap("roles.delete", "Удалять должности", "Удаление должности, если она никому не назначена.", "roles", "sensitive", "access", "roleBuilder", "business"),
    ],
  },
  {
    key: "objects",
    label: "Здания и помещения",
    description: "Создание объектов, этажей, помещений и привязка арендаторов.",
    capabilities: [
      cap("buildings.create", "Создавать здания", "Добавление нового объекта в портфель.", "buildings", "sensitive", "objects", "multiBuilding", "business"),
      cap("buildings.edit", "Редактировать здания", "Изменение адреса, контактов, ответственного и префиксов.", "buildings", "edit", "objects"),
      cap("buildings.toggle", "Включать и отключать здания", "Деактивация здания без удаления данных.", "buildings", "sensitive", "objects", "multiBuilding", "business"),
      cap("buildings.delete", "Удалять здания", "Удаление пустого здания без этажей и помещений.", "buildings", "sensitive", "objects", "multiBuilding", "sensitive"),
      cap("floors.create", "Создавать этажи", "Добавление этажа и базовой ставки.", "buildings", "edit", "objects"),
      cap("floors.edit", "Редактировать этажи", "Изменение названия, ставки, площади и плана этажа.", "buildings", "edit", "objects"),
      cap("floors.delete", "Удалять этажи", "Удаление этажа с защитой от занятых помещений.", "buildings", "sensitive", "objects", undefined, "sensitive"),
      cap("spaces.edit", "Редактировать помещения", "Номер, площадь, статус и описание помещения.", "spaces", "edit", "objects"),
      cap("spaces.assignTenant", "Назначать арендатора в помещение", "Связь помещения с арендатором и статусом занятости.", "spaces", "sensitive", "objects", undefined, "business"),
      cap("spaces.delete", "Удалять помещения", "Удаление свободных помещений.", "spaces", "sensitive", "objects", undefined, "sensitive"),
      cap("leads.manage", "Вести лиды", "Создание и изменение заявок потенциальных арендаторов.", "tenants", "edit", "objects", "leadsPipeline"),
      cap("leads.bookSpace", "Бронировать помещение по лиду", "Временное удержание помещения под потенциального арендатора.", "spaces", "edit", "objects", "leadsPipeline"),
    ],
  },
  {
    key: "tenants",
    label: "Арендаторы",
    description: "Карточки арендаторов, контакты, условия аренды и привязки.",
    capabilities: [
      cap("tenants.create", "Создавать арендаторов", "Добавление нового арендатора.", "tenants", "edit", "tenants"),
      cap("tenants.editContacts", "Менять контакты арендатора", "ФИО, телефон, email и доступ в кабинет.", "tenants", "edit", "tenants"),
      cap("tenants.editCompany", "Менять данные компании", "Правовая форма, ИИН/БИН, адреса, руководитель и реквизиты.", "tenants", "edit", "tenants"),
      cap("tenants.editRentalTerms", "Менять условия аренды", "Ставка, фиксированная сумма, НДС, день оплаты и пеня.", "tenants", "sensitive", "tenants", undefined, "business"),
      cap("tenants.assignSpaces", "Привязывать помещения и этажи", "Несколько помещений, несколько этажей и аренда целого этажа.", "tenants", "sensitive", "tenants", undefined, "business"),
      cap("tenants.blacklist", "Добавлять в чёрный список", "Пометка проблемного арендатора.", "tenants", "sensitive", "tenants", undefined, "business"),
      cap("tenants.delete", "Удалять арендаторов", "Удаление карточки с проверкой долгов и документов.", "tenants", "sensitive", "tenants", undefined, "sensitive"),
    ],
  },
  {
    key: "finance",
    label: "Финансы",
    description: "Начисления, оплаты, касса, выписки и отчеты.",
    capabilities: [
      cap("finance.createInvoice", "Создавать счета и начисления", "Ручные начисления и ежемесячные счета.", "finances", "edit", "finance", "invoices"),
      cap("finance.recordPayment", "Вносить оплату", "Ручное внесение оплаты и закрытие начислений.", "finances", "sensitive", "finance", "invoices", "business"),
      cap("finance.confirmPayment", "Подтверждать чеки", "Подтверждение оплаты, отправленной арендатором.", "finances", "sensitive", "finance", "paymentReports", "business"),
      cap("finance.disputePayment", "Отправлять оплату в спор", "Пометка оплаты как спорной с причиной.", "finances", "sensitive", "finance", "paymentReports", "business"),
      cap("finance.rejectPayment", "Отклонять оплату", "Отклонение чека или заявленной оплаты.", "finances", "sensitive", "finance", "paymentReports", "business"),
      cap("finance.cashPayment", "Подтверждать наличные", "Наличная оплата с контролем администратора.", "finances", "sensitive", "finance", "cashPayments", "business"),
      cap("finance.manageCashAccounts", "Управлять счетами и кассой", "Банк, касса, карта, переводы и корректировки.", "finances", "sensitive", "finance", "cashAccounting", "business"),
      cap("finance.manageExpenses", "Вносить расходы", "Создание расходов здания и списание с денежных счетов.", "finances", "edit", "finance", "cashAccounting", "business"),
      cap("finance.importBank", "Импортировать выписку банка", "Загрузка банковской выписки и авто-матчинг платежей.", "finances", "edit", "finance", "bankImport"),
      cap("finance.manageTariffs", "Менять коммунальные тарифы", "Ставки за свет, воду, уборку и другие услуги.", "finances", "edit", "finance", "meters"),
      cap("finance.deleteRecords", "Удалять финансовые записи", "Удаление начислений, оплат и расходов.", "finances", "sensitive", "finance", undefined, "sensitive"),
      cap("finance.export", "Выгружать финансы (Excel)", "Excel-выгрузка финансов и отчётов.", "finances", "view", "finance"),
      cap("finance.export1c", "Экспорт 1С", "Выгрузка данных в формате 1С-Enterprise.", "finances", "view", "finance"),
      cap("finance.exportZip", "Скачать ZIP документов", "Все счета и АВР за месяц одним архивом.", "finances", "view", "finance"),
      cap("finance.installments", "Рассрочка долга", "Реструктуризация задолженности арендатора в рассрочку.", "finances", "edit", "finance", undefined, "business"),
      cap("finance.deposits", "Гарантийные депозиты", "Раздел депозитов: начисление, возврат, контроль.", "finances", "edit", "finance", undefined, "business"),
      cap("finance.viewBalance", "Баланс счетов и кассы", "Просмотр баланса банковских счетов и кассы.", "finances", "view", "finance"),
    ],
  },
  {
    key: "documents",
    label: "Документы",
    description: "Шаблоны, договоры, счета, акты, подписи и хранилище.",
    capabilities: [
      cap("documents.create", "Создавать документы", "Договоры, счета, АВР и акты сверки.", "documents", "edit", "documents", "documentTemplates"),
      cap("documents.deleteUnsigned", "Удалять неподписанные документы", "Удаление ошибочного черновика или документа без подписи.", "documents", "edit", "documents"),
      cap("documents.deleteSigned", "Удалять подписанные документы", "Удаление подписанного документа только владельцем.", "documents", "sensitive", "documents", undefined, "sensitive"),
      cap("documents.uploadTemplate", "Загружать шаблоны", "Загрузка DOCX/XLSX/PDF-шаблонов организации.", "documents", "sensitive", "documents", "documentTemplates", "business"),
      cap("documents.generateBulk", "Массово формировать документы", "Пакетное создание документов.", "documents", "edit", "documents", "bulkDocuments"),
      cap("documents.sign", "Подписывать документы", "Запуск и контроль подписей NCALayer.", "contracts", "sensitive", "documents", "ncalayerSigning", "business"),
      cap("documents.addendum", "Создавать доп. соглашения", "Изменение условий только через документ-основание.", "contracts", "sensitive", "documents", "addendums", "business"),
      cap("documents.esf", "Отправлять в ЭСФ", "Выписка/отправка счёта-фактуры в ИС ЭСФ КГД.", "documents", "sensitive", "documents", undefined, "business"),
      cap("storage.upload", "Загружать файлы", "Файлы организации, арендаторов, чеки и вложения.", "documents", "edit", "documents", "storage"),
      cap("storage.delete", "Удалять файлы", "Удаление файла из DB-хранилища с проверкой связей.", "documents", "sensitive", "documents", "storage", "sensitive"),
    ],
  },
  {
    key: "operations",
    label: "Операционная работа",
    description: "Заявки, задачи, счетчики, сообщения, FAQ и здоровье системы.",
    capabilities: [
      cap("requests.manage", "Обрабатывать заявки", "Статусы, комментарии и работа с обращениями арендаторов.", "requests", "edit", "operations", "requests"),
      cap("tasks.manage", "Управлять задачами", "Создание, назначение и закрытие задач.", "tasks", "edit", "operations", "tasks"),
      cap("meters.manage", "Управлять счетчиками", "Создание, показания, тарифы и удаление счетчиков.", "meters", "edit", "operations", "meters"),
      cap("messages.send", "Писать сообщения", "Коммуникация с арендаторами внутри системы.", "messages", "edit", "operations"),
      cap("complaints.manage", "Разбирать жалобы", "Статусы и ответы по жалобам.", "complaints", "edit", "operations"),
      cap("staff.manageSalary", "Начислять зарплаты", "Начисление и отметка выплат сотрудникам.", "staff", "sensitive", "operations", undefined, "sensitive"),
      cap("faq.manage", "Редактировать FAQ", "База инструкций для владельца, администратора и арендатора.", "settings", "edit", "operations"),
      cap("settings.updateOrganization", "Менять настройки организации", "Название, адрес, контакты, НДС и реквизиты.", "settings", "sensitive", "operations", undefined, "business"),
      cap("settings.updateBankDetails", "Менять банковские реквизиты", "Счета, БИК, ИИК и данные арендодателя.", "settings", "sensitive", "operations", undefined, "business"),
      cap("systemHealth.view", "Видеть проверку системы", "Health, guardrails, ошибки и качество данных.", "analytics", "view", "operations", "supportMode"),
    ],
  },
] as const

export const ACTION_CAPABILITIES: readonly ActionCapability[] = ACTION_CAPABILITY_GROUPS.flatMap((group) => group.capabilities)

/** Переводчик страницы: const { t } = await getT() или useT(). */
type RefsTranslator = Translator<Messages>["t"]

/** Строка словаря по собранному ключу; нет перевода — берём запасной текст. */
function refText(t: RefsTranslator, key: string, fallback: string): string {
  const value = t(key as Parameters<RefsTranslator>[0])
  return value === key ? fallback : value
}

/** Подпись права на языке пользователя. */
export function capabilityLabel(t: RefsTranslator, capability: { key: string; label: string }): string {
  return refText(t, `adminRefs.capabilities.${capability.key}.label`, capability.label)
}

/** Пояснение к праву — строка под подписью в матрице. */
export function capabilityDescription(t: RefsTranslator, capability: { key: string; description: string }): string {
  return refText(t, `adminRefs.capabilities.${capability.key}.description`, capability.description)
}

/** Подпись группы прав («Финансы», «Документы»…). */
export function capabilityGroupLabel(t: RefsTranslator, group: { key: string; label: string }): string {
  return refText(t, `adminRefs.capabilityGroups.${group.key}.label`, group.label)
}

export function capabilityGroupDescription(t: RefsTranslator, group: { key: string; description: string }): string {
  return refText(t, `adminRefs.capabilityGroups.${group.key}.description`, group.description)
}

export const ACTION_CAPABILITY_BY_KEY = new Map(ACTION_CAPABILITIES.map((capability) => [capability.key, capability]))

export type ActionCapabilityKey = (typeof ACTION_CAPABILITIES)[number]["key"] | string

export type ResolvedActionCapability = ActionCapability & {
  allowed: boolean
  source: "owner" | "user_allow" | "user_deny" | "role_explicit" | "section" | "locked" | "unknown"
  locked: boolean
}

type PermissionRow = {
  role: string
  section: string
  canView: boolean
  canEdit: boolean
}

export async function canPerformCapability(
  role: string,
  capabilityKey: string,
  isPlatformOwner = false,
  userId?: string | null,
  orgId?: string | null,
) {
  if (role === "OWNER" || isPlatformOwner) return true
  const capability = ACTION_CAPABILITY_BY_KEY.get(capabilityKey)
  if (!capability) return false

  // Права — свои у каждой организации (миграция 20260920140000).
  const organizationId = orgId ?? (await auth())?.user?.organizationId ?? null
  if (!organizationId) return false

  if (userId) {
    const userExplicit = await db.rolePermission.findUnique({
      where: {
        organizationId_role_section: {
          organizationId,
          role: userCapabilityRole(userId),
          section: capabilityPermissionKey(capabilityKey),
        },
      },
      select: { canView: true, canEdit: true },
    })
    if (userExplicit) return userExplicit.canView || userExplicit.canEdit
  }

  const explicit = await db.rolePermission.findUnique({
    where: {
      organizationId_role_section: { organizationId, role, section: capabilityPermissionKey(capabilityKey) },
    },
    select: { canView: true, canEdit: true },
  })
  if (explicit) return explicit.canView || explicit.canEdit

  return capability.level === "view"
    ? canView(role, capability.section, organizationId)
    : canEdit(role, capability.section, organizationId)
}

export async function requireCapability(capabilityKey: string) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const allowed = await canPerformCapability(
    session.user.role,
    capabilityKey,
    session.user.isPlatformOwner,
    session.user.id,
    session.user.organizationId ?? null,
  )
  if (!allowed) {
    // Сообщение читает человек, а не разработчик: называем право на его языке.
    const { t } = await getT()
    const capability = ACTION_CAPABILITY_BY_KEY.get(capabilityKey)
    throw new Error(t("adminRefs.errors.noCapability", {
      capability: capability ? capabilityLabel(t, capability) : capabilityKey,
    }))
  }

  return { id: session.user.id, role: session.user.role, isPlatformOwner: !!session.user.isPlatformOwner }
}

export async function getAllowedCapabilitiesForUser({
  userId,
  role,
  isPlatformOwner = false,
  orgId,
}: {
  userId: string
  role: string
  isPlatformOwner?: boolean
  orgId?: string | null
}) {
  const features = orgId
    ? await db.organization.findUnique({
        where: { id: orgId },
        select: { plan: { select: { features: true } } },
      }).then((org) => org?.plan?.features ?? null).catch(() => null)
    : null

  return resolveActionCapabilities({
    userId,
    role,
    isPlatformOwner,
    planFeatures: features,
    orgId,
  })
}

export async function getAllowedCapabilityKeysForUser(args: {
  userId: string
  role: string
  isPlatformOwner?: boolean
  orgId?: string | null
}) {
  const resolved = await getAllowedCapabilitiesForUser(args)
  return resolved.filter((capability) => capability.allowed && !capability.locked).map((capability) => capability.key)
}

export async function getAllowedSectionsForUser({
  userId,
  role,
  isPlatformOwner = false,
  orgId,
}: {
  userId: string
  role: string
  isPlatformOwner?: boolean
  orgId?: string | null
}) {
  if (role === "OWNER" || isPlatformOwner) return [...SECTIONS]

  // undefined — «не передали, возьми из сессии»; null — «организации нет».
  // Различие важно: из кеша (unstable_cache) auth() вызывать нельзя.
  const organizationId = orgId !== undefined ? orgId : ((await auth())?.user?.organizationId ?? null)
  const sections = organizationId
    ? new Set(await getAllowedSections(role, organizationId))
    : new Set<Section>()
  const userRole = userCapabilityRole(userId)
  const overrides = await db.rolePermission.findMany({
    where: { organizationId: organizationId ?? "__none__", role: userRole },
    select: { section: true, canView: true, canEdit: true },
  }).catch(() => [] as Array<{ section: string; canView: boolean; canEdit: boolean }>)

  for (const override of overrides) {
    const capabilityKey = capabilityKeyFromPermission(override.section)
    if (capabilityKey && (override.canView || override.canEdit)) {
      const capability = ACTION_CAPABILITY_BY_KEY.get(capabilityKey)
      if (capability) sections.add(capability.section)
      continue
    }

    if (SECTIONS.includes(override.section as Section)) {
      if (override.canView || override.canEdit) sections.add(override.section as Section)
      else sections.delete(override.section as Section)
    }
  }

  return Array.from(sections)
}

// Публичное демо (/demo) пускает любого посетителя владельцем демо-организации.
// Действия, которые уходят наружу (письма, ЭСФ, приглашения, рассылки, файлы,
// подпись ЭЦП), в демо закрыты — иначе демо превращается в бесплатный
// рассыльщик/хостинг от имени платформы.
const DEMO_BLOCKED_CAPABILITIES = new Set([
  "documents.esf", "documents.sign", "messages.send", "users.invite", "users.resetPassword",
  "storage.upload", "documents.uploadTemplate", "finance.importBank", "settings.updateBankDetails",
  "roles.create", "roles.editActions", "roles.editSections",
])
let demoOrgIdCache: string | null | undefined
async function isDemoOrg(orgId: string): Promise<boolean> {
  if (demoOrgIdCache === undefined) {
    const demo = await db.organization.findUnique({ where: { slug: "demo" }, select: { id: true } }).catch(() => null)
    demoOrgIdCache = demo?.id ?? null
  }
  return demoOrgIdCache === orgId
}

export async function requireCapabilityAndFeature(capabilityKey: string) {
  const session = await requireCapability(capabilityKey)
  const { orgId } = await requireOrgAccess()
  if (DEMO_BLOCKED_CAPABILITIES.has(capabilityKey) && (await isDemoOrg(orgId))) {
    const { t } = await getT()
    throw new Error(t("adminRefs.errors.demoBlocked"))
  }
  const capability = ACTION_CAPABILITY_BY_KEY.get(capabilityKey)
  if (capability?.requiredFeature) {
    await requireOrgFeature(orgId, capability.requiredFeature)
  }
  return { ...session, orgId }
}

async function resolveActionCapabilities({
  userId,
  role,
  isPlatformOwner,
  planFeatures,
  orgId,
}: {
  userId: string
  role: string
  isPlatformOwner: boolean
  planFeatures?: string | null
  orgId?: string | null
}): Promise<ResolvedActionCapability[]> {
  if (role === "OWNER" || isPlatformOwner) {
    return ACTION_CAPABILITIES.map((capability) => ({
      ...capability,
      allowed: true,
      locked: isCapabilityLocked(capability, planFeatures),
      source: "owner",
    }))
  }

  const userRole = userCapabilityRole(userId)
  const organizationId = orgId !== undefined ? orgId : ((await auth())?.user?.organizationId ?? null)
  const rows = await db.rolePermission.findMany({
    where: { organizationId: organizationId ?? "__none__", role: { in: [role, userRole] } },
    select: { role: true, section: true, canView: true, canEdit: true },
  }).catch(() => [] as PermissionRow[])

  const roleRows = new Map<string, PermissionRow>()
  const userRows = new Map<string, PermissionRow>()
  for (const row of rows) {
    if (row.role === userRole) userRows.set(row.section, row)
    else if (row.role === role) roleRows.set(row.section, row)
  }

  return ACTION_CAPABILITIES.map((capability) => {
    const locked = isCapabilityLocked(capability, planFeatures)
    if (locked) {
      return { ...capability, allowed: false, locked, source: "locked" }
    }

    const permissionKey = capabilityPermissionKey(capability.key)
    const userOverride = userRows.get(permissionKey)
    if (userOverride) {
      const allowed = userOverride.canView || userOverride.canEdit
      return { ...capability, allowed, locked, source: allowed ? "user_allow" : "user_deny" }
    }

    const roleExplicit = roleRows.get(permissionKey)
    if (roleExplicit) {
      return { ...capability, allowed: roleExplicit.canView || roleExplicit.canEdit, locked, source: "role_explicit" }
    }

    const sectionExplicit = roleRows.get(capability.section)
    const allowed = sectionExplicit
      ? (capability.level === "view" ? sectionExplicit.canView : sectionExplicit.canEdit)
      : (capability.level === "view" ? fallbackCanView(role, capability.section) : fallbackCanEdit(role, capability.section))

    return { ...capability, allowed, locked, source: "section" }
  })
}

function isCapabilityLocked(capability: ActionCapability, planFeatures?: string | null) {
  return !!capability.requiredFeature && !isFeatureAvailableInPlan(planFeatures, capability.requiredFeature)
}

export async function requireOrgFeature(orgId: string, featureKey: string) {
  const available = await isOrgFeatureAvailable(orgId, featureKey)
  if (!available) {
    // Название возможности, а не её код: код владельцу ничего не говорит.
    const { t } = await getT()
    throw new Error(t("adminRefs.errors.featureLocked", { feature: planFeatureLabel(t, featureKey) }))
  }
}

export async function isOrgFeatureAvailable(orgId: string, featureKey: string) {
  const org = await db.organization.findUnique({
    where: { id: orgId },
    select: { plan: { select: { features: true } } },
  })
  return isFeatureAvailableInPlan(org?.plan?.features, featureKey)
}

export function isFeatureAvailableInPlan(features: string | null | undefined, featureKey: string) {
  if (!features) return true
  const raw = parseJsonObject(features)
  if (!Object.prototype.hasOwnProperty.call(raw, featureKey)) return true
  return parsePlanFeatures(features).flags[featureKey] === true
}

function cap(
  key: string,
  label: string,
  description: string,
  section: Section,
  level: CapabilityLevel,
  group: string,
  requiredFeature?: string,
  risk: CapabilityRisk = "normal",
): ActionCapability {
  return { key, label, description, section, level, group, requiredFeature, risk }
}

function parseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw)
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}
