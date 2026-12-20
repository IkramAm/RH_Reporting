import type { Cancellation, CancellationSourceCategory } from './reporting-types'
import { monthKeyOfDate, parsePeriodKey, toMonthKey } from './production-period'

export const CANCELLATION_SOURCE_CATEGORIES: CancellationSourceCategory[] = [
  'INTERNE',
  'CS',
  'AGENCE',
  'CLIENT',
  'Non renseignée / À vérifier',
]

export const UNKNOWN_CANCELLATION_SOURCE: CancellationSourceCategory = 'Non renseignée / À vérifier'

const SOURCE_KEYS: Record<string, CancellationSourceCategory> = {
  INTERNE: 'INTERNE',
  CS: 'CS',
  AGENCE: 'AGENCE',
  CLIENT: 'CLIENT',
}

export function normalizeCancellationSource(raw: unknown): CancellationSourceCategory {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim()
  const key = cleaned.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  return SOURCE_KEYS[key] ?? UNKNOWN_CANCELLATION_SOURCE
}

export function cancellationReasonLabel(item: Cancellation): string {
  return item.reason || 'Motif non renseigné'
}

export function cancellationPeriod(item: Cancellation): string {
  return item.monthKey || monthKeyOfDate(item.date)
}

export function cancellationEmployeeKey(item: Cancellation): string {
  return item.employeeId || item.employee
}

export type CancellationKpis = {
  total: number
  employees: number
  clients: number
  withReplacement: number
  withoutReplacement: number
  bySource: Record<CancellationSourceCategory, number>
}

export function cancellationKpis(cancellations: Cancellation[]): CancellationKpis {
  const bySource = Object.fromEntries(CANCELLATION_SOURCE_CATEGORIES.map(source => [source, 0])) as Record<CancellationSourceCategory, number>
  const employees = new Set<string>()
  const clients = new Set<string>()
  let withReplacement = 0
  for (const item of cancellations) {
    bySource[item.source] += 1
    if (cancellationEmployeeKey(item)) employees.add(cancellationEmployeeKey(item))
    if (item.client) clients.add(item.client)
    if (item.hasReplacement) withReplacement += 1
  }
  return {
    total: cancellations.length,
    employees: employees.size,
    clients: clients.size,
    withReplacement,
    withoutReplacement: cancellations.length - withReplacement,
    bySource,
  }
}

export function shiftMonthKey(key: string, delta: number): string {
  const period = parsePeriodKey(key)
  if (!period) return ''
  const date = new Date(period.year, period.month - 1 + delta, 1)
  return toMonthKey(date.getFullYear(), date.getMonth() + 1)
}

export function monthsBetweenKeys(startKey: string, endKey: string): string[] {
  const start = parsePeriodKey(startKey)
  const end = parsePeriodKey(endKey)
  if (!start || !end || start.key > end.key) return []
  const months: string[] = []
  let current = start.key
  for (let guard = 0; current && current <= end.key && guard < 240; guard += 1) {
    months.push(current)
    current = shiftMonthKey(current, 1)
  }
  return months
}

export type CancellationPeriodSelection = {
  mode: 'all' | 'month' | 'range' | 'compare'
  availableMonths: string[]
  selectedMonth: string
  rangeFrom: string
  rangeTo: string
  compareMonths: string[]
}

export type CancellationEvolution = {
  current: number
  previous: number
  deltaPct: number | null
  currentMonths: string[]
  previousMonths: string[]
  hasComparable: boolean
  label: string
}

export function cancellationEvolutionMonths(selection: CancellationPeriodSelection): { currentMonths: string[]; previousMonths: string[]; label: string } {
  if (selection.mode === 'month' && selection.selectedMonth) {
    const previous = shiftMonthKey(selection.selectedMonth, -1)
    return { currentMonths: [selection.selectedMonth], previousMonths: previous ? [previous] : [], label: 'Mois sélectionné' }
  }
  if (selection.mode === 'range' && selection.rangeFrom && selection.rangeTo) {
    const currentMonths = monthsBetweenKeys(selection.rangeFrom, selection.rangeTo)
    const previousMonths = currentMonths
      .map((_, index) => shiftMonthKey(selection.rangeFrom, -(index + 1)))
      .filter(Boolean)
      .sort()
    return { currentMonths, previousMonths, label: 'Période sélectionnée' }
  }
  if (selection.mode === 'compare') {
    const currentMonths = [...new Set(selection.compareMonths.filter(Boolean))].sort()
    const previousMonths = [...new Set(currentMonths.map(key => shiftMonthKey(key, -1)).filter(Boolean))].sort()
    return { currentMonths, previousMonths, label: 'Mois sélectionnés' }
  }
  const ordered = [...new Set(selection.availableMonths.filter(Boolean))].sort()
  const latest = ordered[ordered.length - 1] || ''
  const previous = latest ? shiftMonthKey(latest, -1) : ''
  return { currentMonths: latest ? [latest] : [], previousMonths: previous ? [previous] : [], label: 'Dernier mois importé' }
}

export function cancellationEvolution(base: Cancellation[], selection: CancellationPeriodSelection): CancellationEvolution {
  const { currentMonths, previousMonths, label } = cancellationEvolutionMonths(selection)
  const currentSet = new Set(currentMonths)
  const previousSet = new Set(previousMonths)
  let current = 0
  let previous = 0
  for (const item of base) {
    const month = cancellationPeriod(item)
    if (month && currentSet.has(month)) current += 1
    if (month && previousSet.has(month)) previous += 1
  }
  const hasComparable = currentMonths.length > 0 && previousMonths.length > 0 && previousMonths.every(month => selection.availableMonths.includes(month))
  const deltaPct = !hasComparable ? null : previous > 0 ? ((current - previous) / previous) * 100 : current === 0 ? 0 : null
  return { current, previous, deltaPct, currentMonths, previousMonths, hasComparable, label }
}
