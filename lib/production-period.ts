import type { ParsedSheet } from './reporting-types'

const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const monthNames = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
const monthShort = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec']

export type PeriodInfo = { year: number; month: number; key: string }

const validYear = (year: number) => Number.isInteger(year) && year >= 1990 && year <= 2100
const validMonth = (month: number) => Number.isInteger(month) && month >= 1 && month <= 12

export function toMonthKey(year: number, month: number): string {
  return validYear(year) && validMonth(month) ? `${year}-${String(month).padStart(2, '0')}` : ''
}

export function monthKeyOfDate(date: Date | null | undefined): string {
  return date instanceof Date && !Number.isNaN(date.getTime()) ? toMonthKey(date.getFullYear(), date.getMonth() + 1) : ''
}

export function parsePeriodKey(key: string): PeriodInfo | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key)
  if (!match) return null
  const year = Number(match[1]), month = Number(match[2])
  return validYear(year) && validMonth(month) ? { year, month, key } : null
}

export function monthNumberFromValue(value: unknown): number {
  const raw = normalize(value)
  if (!raw) return 0
  const numeric = Number(raw)
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12) return numeric
  const full = monthNames.indexOf(raw)
  if (full >= 0) return full + 1
  if (raw.length >= 3) {
    const short = monthShort.findIndex(name => name.startsWith(raw.slice(0, 4)) || raw.startsWith(name))
    if (short >= 0) return short + 1
  }
  return 0
}

function yearFromValue(value: unknown): number {
  const raw = String(value ?? '').trim()
  if (!raw) return 0
  const numeric = Number(raw)
  if (Number.isInteger(numeric) && validYear(numeric)) return numeric
  const match = /\b((?:19|20)\d{2})\b/.exec(raw)
  return match ? Number(match[1]) : 0
}

export function recordPeriod(record: Record<string, unknown>, mapping: Record<string, string>): string {
  const year = mapping.year ? yearFromValue(record[mapping.year]) : 0
  const month = mapping.month ? monthNumberFromValue(record[mapping.month]) : 0
  if (year && month) return toMonthKey(year, month)
  const generated = record.__generatedDate
  if (generated instanceof Date) return monthKeyOfDate(generated)
  return ''
}

export function sheetMonths(sheet: ParsedSheet): string[] {
  const months = new Set<string>()
  for (const record of sheet.records) {
    const key = recordPeriod(record, sheet.mapping)
    if (key) months.add(key)
  }
  return [...months].sort()
}

export function periodFromFilename(name: string): PeriodInfo | null {
  const base = (name.split(/[\\/]/).pop() || name).replace(/\.(xlsx|xlsm|xls|csv|zip|url)+$/gi, '')
  const make = (year: number, month: number): PeriodInfo | null => { const key = toMonthKey(year, month); return key ? { year, month, key } : null }
  const yyyymmdd = /(?:^|\D)((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\D|$)/.exec(base)
  if (yyyymmdd) return make(Number(yyyymmdd[1]), Number(yyyymmdd[2]))
  const yymmdd = /(?:^|\D)(\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\D|$)/.exec(base)
  if (yymmdd) {
    const yy = Number(yymmdd[1])
    if (yy >= 20 && yy <= 49) return make(2000 + yy, Number(yymmdd[2]))
  }
  const yyyymm = /(?:^|\D)((?:19|20)\d{2})[-_. ]?(0[1-9]|1[0-2])(?:\D|$)/.exec(base)
  if (yyyymm) return make(Number(yyyymm[1]), Number(yyyymm[2]))
  const mmyyyy = /(?:^|\D)(0?[1-9]|1[0-2])[-_. ]((?:19|20)\d{2})(?:\D|$)/.exec(base)
  if (mmyyyy) return make(Number(mmyyyy[2]), Number(mmyyyy[1]))
  const normalized = normalize(base)
  const monthName = monthNames.findIndex(month => new RegExp(`(?:^| )${month}(?: |$)`).test(normalized))
  const yearMatch = /\b((?:19|20)\d{2})\b/.exec(normalized)
  if (monthName >= 0 && yearMatch) return make(Number(yearMatch[1]), monthName + 1)
  return null
}

export function formatMonthLabel(key: string): string {
  const period = parsePeriodKey(key)
  if (!period) return key || '—'
  const label = new Date(period.year, period.month - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function formatMonthShort(key: string): string {
  const period = parsePeriodKey(key)
  if (!period) return key || '—'
  return new Date(period.year, period.month - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })
}

export function formatPeriodRange(keys: string[]): string {
  const sorted = [...new Set(keys.filter(Boolean))].sort()
  if (!sorted.length) return ''
  if (sorted.length === 1) return formatMonthLabel(sorted[0])
  return `${formatMonthLabel(sorted[0])} – ${formatMonthLabel(sorted[sorted.length - 1])}`
}
