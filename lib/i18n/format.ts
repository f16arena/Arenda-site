/**
 * Даты и деньги на языке пользователя.
 *
 * Прежние formatDate/formatPeriod из lib/utils жёстко русские (date-fns +
 * locale ru). Здесь то же самое через Intl — он знает казахские месяцы и
 * порядок: «22 сентября 2026 г.» ↔ «2026 ж. 22 қыркүйек».
 */

import { INTL_LOCALE, type Locale } from "./config"

// Многие браузеры не знают казахского (Intl молча подставляет русский), и текст
// с сервера расходился с текстом в браузере. Поэтому казахские названия — свои,
// а числа в обоих языках пишутся одинаково и берутся из русского формата.
const KK_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"]
const KK_WEEKDAYS = ["Дс", "Сс", "Ср", "Бс", "Жм", "Сб", "Жс"]

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value)
}

/** 120 000 ₸ — одинаково в обоих языках, но через одну функцию. */
export function formatMoneyL(locale: Locale, amount: number): string {
  return `${formatNumberL(locale, amount)}\u00a0₸`
}

/** 1 234 567 */
export function formatNumberL(_locale: Locale, value: number, fractionDigits = 0): string {
  return new Intl.NumberFormat(INTL_LOCALE.ru, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value)
}

/** «22 сентября 2026 г.» / «2026 ж. 22 қыркүйек» */
export function formatDateL(locale: Locale, value: Date | string): string {
  const date = toDate(value)
  if (locale === "kk" && !Number.isNaN(date.getTime())) {
    return `${date.getFullYear()} ж. ${date.getDate()} ${KK_MONTHS[date.getMonth()]}`
  }
  return date.toLocaleDateString(INTL_LOCALE.ru, {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

/** «22.09.2026» — в таблицах, где длинная дата не помещается. */
export function formatDateShortL(_locale: Locale, value: Date | string): string {
  return toDate(value).toLocaleDateString(INTL_LOCALE.ru, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
}

/**
 * Месяц начисления по строке «2026-09»: «сентябрь 2026 г.» / «2026 ж.
 * қыркүйек». Первая буква заглавная — так месяц стоит в заголовках.
 */
export function formatPeriodL(locale: Locale, period: string): string {
  const [year, month] = period.split("-").map(Number)
  if (locale === "kk" && KK_MONTHS[month - 1]) return `${year} ж. ${KK_MONTHS[month - 1]}`
  return capitalize(new Date(year, month - 1, 1).toLocaleDateString(INTL_LOCALE.ru, {
    month: "long",
    year: "numeric",
  }))
}

/** Названия месяцев для календаря: «Январь…» / «Қаңтар…». */
export function monthNamesL(locale: Locale): string[] {
  if (locale === "kk") return KK_MONTHS.map(capitalize)
  const fmt = new Intl.DateTimeFormat(INTL_LOCALE.ru, { month: "long" })
  return Array.from({ length: 12 }, (_, i) => capitalize(fmt.format(new Date(2026, i, 1))))
}

/** Дни недели с понедельника: «Пн Вт…» / «Дс Сс…». */
export function weekdayNamesL(locale: Locale): string[] {
  if (locale === "kk") return [...KK_WEEKDAYS]
  const fmt = new Intl.DateTimeFormat(INTL_LOCALE.ru, { weekday: "short" })
  // 21.09.2026 — понедельник.
  return Array.from({ length: 7 }, (_, i) => capitalize(fmt.format(new Date(2026, 8, 21 + i)).replace(".", "")))
}

/**
 * Подпись идентификатора налогоплательщика. В казахском это не транслит, а
 * свои аббревиатуры: БИН → БСН, ИИН → ЖСН. В реквизитах пишут именно так.
 */
export function taxIdLabelL(locale: Locale, label: string): string {
  if (locale === "ru") return label
  return label
    .replace(/БИН/g, "БСН")
    .replace(/ИИН/g, "ЖСН")
}
