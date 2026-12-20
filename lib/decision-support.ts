import type { Analysis, Cancellation, CancellationSourceCategory, Control, Employee, Production } from './reporting-types'
import { CANCELLATION_SOURCE_CATEGORIES, cancellationPeriod, shiftMonthKey } from './cancellations'
import { formatMonthLabel, monthKeyOfDate, parsePeriodKey } from './production-period'

export type TeamId = 'equipe-1' | 'equipe-2' | 'equipe-3'
export type TeamMemberRef = { id: string; defaultName: string }
export type TeamDefinition = { id: TeamId; label: string; color: string; members: TeamMemberRef[] }

export const TEAMS: TeamDefinition[] = [
  {
    id: 'equipe-1', label: 'Équipe 1', color: '#738da0',
    members: [
      { id: 'FR77969', defaultName: 'AMZIL IKRAM' },
      { id: 'FR96904', defaultName: 'EL-BAZTAM IMANE' },
      { id: 'FR19876', defaultName: 'MOTAY IBTISSAM' },
      { id: 'FR49738', defaultName: 'MEZIANE BADR' },
    ],
  },
  {
    id: 'equipe-2', label: 'Équipe 2', color: '#829987',
    members: [
      { id: 'FR18278', defaultName: 'SEKKAKI AZZELARAB' },
      { id: 'FR66663', defaultName: 'MATRANE SALMA' },
      { id: 'FR53492', defaultName: 'ELLIOUA WEJDANE' },
    ],
  },
  {
    id: 'equipe-3', label: 'Équipe 3', color: '#c98d98',
    members: [
      { id: 'FR49884', defaultName: 'KHALIL KHAOULA' },
      { id: 'FR74940', defaultName: 'KOUKANE SARA' },
      { id: 'FR93269', defaultName: 'TOUNSI SALMA' },
      { id: 'FR73319', defaultName: 'MAKROUM EL-MEHDI' },
      { id: 'FR66651', defaultName: 'HAJJANY MERYEM' },
    ],
  },
]

const idKey = (value: string | undefined | null) => String(value ?? '').trim().toUpperCase()
const teamByEmployee = new Map<string, TeamDefinition>()
for (const team of TEAMS) for (const member of team.members) teamByEmployee.set(idKey(member.id), team)

export function teamForEmployeeId(employeeId: string | undefined | null): TeamDefinition | undefined {
  return teamByEmployee.get(idKey(employeeId))
}

export function teamById(teamId: TeamId): TeamDefinition | undefined {
  return TEAMS.find(team => team.id === teamId)
}

export type SourceCounts = Record<CancellationSourceCategory, number>
const emptySourceCounts = (): SourceCounts => CANCELLATION_SOURCE_CATEGORIES.reduce((counts, source) => { counts[source] = 0; return counts }, {} as SourceCounts)

export type MonthInfo = { key: string; label: string; lastDay: number; maxDay: number; partial: boolean }

export type TeamMonthlyPoint = {
  month: string
  label: string
  partial: boolean
  maxDay: number
  volume: number
  target: number
  controls: number
  ok: number
  ko: number
  pending: number
  conformity: number | null
  cancellations: number
  internalCancellations: number
}

export type TeamClientMetric = {
  client: string
  production: number
  controls: number
  ok: number
  ko: number
  pending: number
  conformity: number | null
}

export type TeamMemberPerformance = {
  id: string
  displayId: string
  name: string
  teamId: TeamId
  production: number
  monthlyAverage: number
  monthlyTarget: number
  monthlyVolumes: { month: string; volume: number }[]
  referenceMonthVolume: number
  targetAchieved: boolean | null
  achievementPct: number | null
  controls: number
  ok: number
  ko: number
  pending: number
  conformity: number | null
  cancellations: number
  cancellationsBySource: SourceCounts
  topClients: { client: string; volume: number }[]
  topKoReasons: { reason: string; count: number }[]
}

export type TeamPerformance = {
  team: TeamDefinition
  size: number
  production: number
  averageMonthlyVolume: number
  monthlyTarget: number
  targetPerCollaborator: number
  targetBasisMonths: string[]
  productionMonths: string[]
  referenceMonth: string
  referencePartial: boolean
  referenceVolume: number
  referenceTargetAchieved: boolean | null
  controls: number
  ok: number
  ko: number
  pending: number
  conformity: number | null
  cancellations: number
  internalCancellations: number
  cancellationsBySource: SourceCounts
  monthly: TeamMonthlyPoint[]
  collaborators: TeamMemberPerformance[]
  clients: TeamClientMetric[]
  koReasons: { reason: string; count: number; clients: string[]; employees: string[] }[]
}

export type AlertSeverity = 'critical' | 'warning' | 'positive'
export type AlertCategory = 'Conformité' | 'Production' | 'Annulations' | 'Objectif'

export type PilotAlert = {
  id: string
  severity: AlertSeverity
  category: AlertCategory
  title: string
  detail: string
  recommendation: string
  teamIds: TeamId[]
  client?: string
  employeeId?: string
  employeeName?: string
  month?: string
}

export type PilotageTrend = { type: 'positive' | 'negative'; title: string; detail: string }

export type PeriodSnapshot = {
  month: string
  partial: boolean
  maxDay: number
  production: number
  controls: number
  ok: number
  ko: number
  pending: number
  conformity: number | null
  cancellations: number
  internalCancellations: number
}

export type PilotageMonthPoint = {
  month: string
  label: string
  partial: boolean
  maxDay: number
  production: number
  controls: number
  ok: number
  ko: number
  pending: number
  conformity: number | null
  cancellations: number
  internalCancellations: number
  productionDeltaPct: number | null
  koDelta: number | null
  conformityDeltaPts: number | null
  cancellationsDeltaPct: number | null
}

export type PilotageProblem = {
  id: string
  label: string
  secondary?: string
  teamLabel?: string
  teamIds: TeamId[]
  controls: number
  ko: number
  conformity: number | null
  koDelta: number | null
  production: number
  productionDeltaPct: number | null
  cancellations?: number
  issue: string
  recommendation: string
  severity: AlertSeverity | 'none'
}

export type PilotageData = {
  months: MonthInfo[]
  latestMonth: string
  previousMonth: string
  previousComparable: boolean
  compareDay: number | null
  focusPartial: boolean
  previousPartial: boolean
  totals: {
    production: number
    controls: number
    ok: number
    ko: number
    pending: number
    conformity: number | null
    cancellations: number
    internalCancellations: number
    productionMonths: number
    averageMonthlyProduction: number
  }
  focus: PeriodSnapshot
  previous: PeriodSnapshot
  comparison: {
    productionDelta: number | null
    productionDeltaPct: number | null
    koDelta: number | null
    koDeltaPct: number | null
    conformityDeltaPts: number | null
    cancellationsDelta: number | null
    cancellationsDeltaPct: number | null
    internalDelta: number | null
    internalDeltaPct: number | null
    productionComparable: boolean
    controlsComparable: boolean
    cancellationsComparable: boolean
  }
  monthly: PilotageMonthPoint[]
  alerts: PilotAlert[]
  trends: PilotageTrend[]
  clientProblems: PilotageProblem[]
  collaboratorProblems: PilotageProblem[]
  teamProblems: PilotageProblem[]
  summary: { month: string; partial: boolean; bullets: string[] }
}

type ControlAgg = { controls: number; ok: number; ko: number; pending: number }
const emptyControlAgg = (): ControlAgg => ({ controls: 0, ok: 0, ko: 0, pending: 0 })
const addControl = (agg: ControlAgg, item: Control) => {
  agg.controls++
  if (item.status === 'OK') agg.ok++
  else if (item.status === 'KO') agg.ko++
  else agg.pending++
}
const rateOf = (ok: number, ko: number): number | null => ok + ko > 0 ? ok / (ok + ko) * 100 : null

const productionMonthKey = (item: Production) => item.monthKey || monthKeyOfDate(item.date)
const controlMonthKey = (item: Control) => monthKeyOfDate(item.date)

function lastDayOfMonth(monthKey: string): number {
  const period = parsePeriodKey(monthKey)
  return period ? new Date(period.year, period.month, 0).getDate() : 31
}

export function analysisMonthInfos(analysis: Analysis): MonthInfo[] {
  const keys = new Set<string>()
  for (const item of analysis.production) { const month = productionMonthKey(item); if (month) keys.add(month) }
  for (const item of analysis.controls) { const month = controlMonthKey(item); if (month) keys.add(month) }
  for (const item of analysis.cancellations) { const month = cancellationPeriod(item); if (month) keys.add(month) }
  return [...keys].sort().map(key => {
    let prodControlMax = 0
    let cancellationMax = 0
    for (const item of analysis.production) if (productionMonthKey(item) === key && item.date) prodControlMax = Math.max(prodControlMax, item.date.getDate())
    for (const item of analysis.controls) if (controlMonthKey(item) === key && item.date) prodControlMax = Math.max(prodControlMax, item.date.getDate())
    for (const item of analysis.cancellations) if (cancellationPeriod(item) === key && item.date) cancellationMax = Math.max(cancellationMax, item.date.getDate())
    const maxDay = prodControlMax || cancellationMax
    const lastDay = lastDayOfMonth(key)
    return { key, label: formatMonthLabel(key), lastDay, maxDay, partial: maxDay > 0 && maxDay < lastDay - 3 }
  })
}

function inDayLimit(date: Date | null, dayLimit: number | null): boolean {
  if (!dayLimit) return true
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return true
  return date.getDate() <= dayLimit
}

function productionRowsForMonth(production: Production[], month: string, dayLimit: number | null = null): Production[] {
  if (!month) return []
  return production.filter(item => productionMonthKey(item) === month && inDayLimit(item.date, dayLimit))
}

function controlRowsForMonth(controls: Control[], month: string, dayLimit: number | null = null): Control[] {
  if (!month) return []
  return controls.filter(item => controlMonthKey(item) === month && inDayLimit(item.date, dayLimit))
}

function cancellationRowsForMonth(cancellations: Cancellation[], month: string, dayLimit: number | null = null): Cancellation[] {
  if (!month) return []
  return cancellations.filter(item => cancellationPeriod(item) === month && inDayLimit(item.date, dayLimit))
}

const productionVolume = (rows: Production[]) => rows.reduce((sum, item) => sum + item.volume, 0)

function aggregateControls(rows: Control[]): ControlAgg {
  const agg = emptyControlAgg()
  for (const item of rows) addControl(agg, item)
  return agg
}

function aggregateCancellations(rows: Cancellation[]): { total: number; internal: number } {
  let internal = 0
  for (const item of rows) if (item.source === 'INTERNE') internal++
  return { total: rows.length, internal }
}

function pctDelta(current: number, previous: number): number | null {
  return previous > 0 ? ((current - previous) / previous) * 100 : null
}

const fmtNumber = (value: number, digits = 0) => value.toLocaleString('fr-FR', { maximumFractionDigits: digits })
const fmtPct = (value: number) => `${fmtNumber(value, 1)} %`
const fmtSignedPct = (value: number) => `${value > 0 ? '+' : ''}${fmtNumber(value, 1)} %`
const fmtSignedPts = (value: number) => `${value > 0 ? '+' : ''}${fmtNumber(value, 1)} pts`
const fmtSignedInt = (value: number) => `${value > 0 ? '+' : ''}${fmtNumber(value, 0)}`
const fmtRate = (value: number | null) => value === null ? '—' : fmtPct(value)

function topReasonFrom(rows: Control[]): string {
  const counts = new Map<string, number>()
  for (const item of rows) if (item.status === 'KO') {
    const reason = item.reason || 'Motif non renseigné'
    counts.set(reason, (counts.get(reason) || 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'))[0]?.[0] || ''
}

function groupControlsByClient(rows: Control[]): Map<string, ControlAgg> {
  const map = new Map<string, ControlAgg>()
  for (const item of rows) {
    const agg = map.get(item.client) || emptyControlAgg()
    addControl(agg, item)
    map.set(item.client, agg)
  }
  return map
}

function groupControlsByEmployee(rows: Control[]): Map<string, ControlAgg> {
  const map = new Map<string, ControlAgg>()
  for (const item of rows) {
    const key = idKey(item.employeeId)
    if (!key) continue
    const agg = map.get(key) || emptyControlAgg()
    addControl(agg, item)
    map.set(key, agg)
  }
  return map
}

function groupControlsByTeam(rows: Control[]): Map<TeamId, ControlAgg> {
  const map = new Map<TeamId, ControlAgg>()
  for (const item of rows) {
    const team = teamForEmployeeId(item.employeeId)
    if (!team) continue
    const agg = map.get(team.id) || emptyControlAgg()
    addControl(agg, item)
    map.set(team.id, agg)
  }
  return map
}

function groupProductionByClient(rows: Production[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const item of rows) map.set(item.client, (map.get(item.client) || 0) + item.volume)
  return map
}

function groupProductionByEmployee(rows: Production[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const item of rows) {
    const key = idKey(item.employeeId)
    if (!key) continue
    map.set(key, (map.get(key) || 0) + item.volume)
  }
  return map
}

function groupProductionByTeam(rows: Production[]): Map<TeamId, number> {
  const map = new Map<TeamId, number>()
  for (const item of rows) {
    const team = teamForEmployeeId(item.employeeId)
    if (!team) continue
    map.set(team.id, (map.get(team.id) || 0) + item.volume)
  }
  return map
}

function groupCancellationsByTeam(rows: Cancellation[]): Map<TeamId, { total: number; internal: number }> {
  const map = new Map<TeamId, { total: number; internal: number }>()
  for (const item of rows) {
    const team = teamForEmployeeId(item.employeeId)
    if (!team) continue
    const entry = map.get(team.id) || { total: 0, internal: 0 }
    entry.total++
    if (item.source === 'INTERNE') entry.internal++
    map.set(team.id, entry)
  }
  return map
}

export function buildTeamPerformances(analysis: Analysis, employees: Employee[]): TeamPerformance[] {
  const employeeById = new Map<string, Employee>()
  for (const employee of employees) if (employee.id.trim() && employee.name.trim()) employeeById.set(idKey(employee.id), employee)
  const monthInfos = analysisMonthInfos(analysis)
  const infoByMonth = new Map(monthInfos.map(info => [info.key, info]))
  const productionMonthSet = new Set<string>()
  for (const item of analysis.production) { const month = productionMonthKey(item); if (month) productionMonthSet.add(month) }
  const productionMonths = [...productionMonthSet].sort()
  const completeMonths = productionMonths.filter(month => !infoByMonth.get(month)?.partial)
  const targetBasisMonths = completeMonths.length ? completeMonths : productionMonths
  const referenceMonth = targetBasisMonths.length ? targetBasisMonths[targetBasisMonths.length - 1] : ''

  return TEAMS.map(team => {
    const memberRefs = team.members.map(member => {
      const employee = employeeById.get(idKey(member.id))
      return {
        id: idKey(member.id),
        displayId: employee?.id.trim() || member.id,
        name: employee ? [employee.name, employee.firstName].filter(Boolean).join(' ') : member.defaultName,
      }
    })
    const memberIds = new Set(memberRefs.map(member => member.id))
    const teamProduction = analysis.production.filter(item => memberIds.has(idKey(item.employeeId)))
    const teamControls = analysis.controls.filter(item => memberIds.has(idKey(item.employeeId)))
    const teamCancellations = analysis.cancellations.filter(item => memberIds.has(idKey(item.employeeId)))

    const productionByMonth = new Map<string, number>()
    for (const item of teamProduction) {
      const month = productionMonthKey(item)
      if (month) productionByMonth.set(month, (productionByMonth.get(month) || 0) + item.volume)
    }
    const controlsByMonth = new Map<string, ControlAgg>()
    for (const item of teamControls) {
      const month = controlMonthKey(item)
      if (!month) continue
      const agg = controlsByMonth.get(month) || emptyControlAgg()
      addControl(agg, item)
      controlsByMonth.set(month, agg)
    }
    const cancellationsByMonth = new Map<string, { total: number; internal: number }>()
    for (const item of teamCancellations) {
      const month = cancellationPeriod(item)
      if (!month) continue
      const entry = cancellationsByMonth.get(month) || { total: 0, internal: 0 }
      entry.total++
      if (item.source === 'INTERNE') entry.internal++
      cancellationsByMonth.set(month, entry)
    }

    const production = productionVolume(teamProduction)
    const basisVolume = targetBasisMonths.reduce((sum, month) => sum + (productionByMonth.get(month) || 0), 0)
    const averageMonthlyVolume = targetBasisMonths.length ? basisVolume / targetBasisMonths.length : 0
    const targetPerCollaborator = memberRefs.length ? averageMonthlyVolume / memberRefs.length : 0
    const referenceVolume = productionByMonth.get(referenceMonth) || 0
    const controlsAgg = aggregateControls(teamControls)
    const cancellationSources = emptySourceCounts()
    for (const item of teamCancellations) cancellationSources[item.source] += 1
    const internalCancellations = cancellationSources.INTERNE

    const collaborators: TeamMemberPerformance[] = memberRefs.map(member => {
      const memberProduction = teamProduction.filter(item => idKey(item.employeeId) === member.id)
      const memberControls = teamControls.filter(item => idKey(item.employeeId) === member.id)
      const memberCancellations = teamCancellations.filter(item => idKey(item.employeeId) === member.id)
      const volumesByMonth = new Map<string, number>()
      for (const item of memberProduction) {
        const month = productionMonthKey(item)
        if (month) volumesByMonth.set(month, (volumesByMonth.get(month) || 0) + item.volume)
      }
      const monthlyVolumes = productionMonths.map(month => ({ month, volume: volumesByMonth.get(month) || 0 }))
      const basisSum = targetBasisMonths.reduce((sum, month) => sum + (volumesByMonth.get(month) || 0), 0)
      const monthlyAverage = targetBasisMonths.length ? basisSum / targetBasisMonths.length : 0
      const referenceMonthVolume = volumesByMonth.get(referenceMonth) || 0
      const memberControlsAgg = aggregateControls(memberControls)
      const memberSources = emptySourceCounts()
      for (const item of memberCancellations) memberSources[item.source] += 1

      const clientVolumes = new Map<string, number>()
      for (const item of memberProduction) clientVolumes.set(item.client, (clientVolumes.get(item.client) || 0) + item.volume)
      const koReasons = new Map<string, number>()
      for (const item of memberControls) if (item.status === 'KO') {
        const reason = item.reason || 'Motif non renseigné'
        koReasons.set(reason, (koReasons.get(reason) || 0) + 1)
      }

      return {
        id: member.id,
        displayId: member.displayId,
        name: member.name,
        teamId: team.id,
        production: productionVolume(memberProduction),
        monthlyAverage,
        monthlyTarget: targetPerCollaborator,
        monthlyVolumes,
        referenceMonthVolume,
        targetAchieved: targetPerCollaborator > 0 ? referenceMonthVolume >= targetPerCollaborator : null,
        achievementPct: targetPerCollaborator > 0 ? referenceMonthVolume / targetPerCollaborator * 100 : null,
        controls: memberControlsAgg.controls,
        ok: memberControlsAgg.ok,
        ko: memberControlsAgg.ko,
        pending: memberControlsAgg.pending,
        conformity: rateOf(memberControlsAgg.ok, memberControlsAgg.ko),
        cancellations: memberCancellations.length,
        cancellationsBySource: memberSources,
        topClients: [...clientVolumes].map(([client, volume]) => ({ client, volume })).sort((a, b) => b.volume - a.volume || a.client.localeCompare(b.client, 'fr')),
        topKoReasons: [...koReasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'fr')),
      }
    })

    const clientMap = new Map<string, TeamClientMetric>()
    for (const item of teamProduction) {
      const entry = clientMap.get(item.client) || { client: item.client, production: 0, controls: 0, ok: 0, ko: 0, pending: 0, conformity: null }
      entry.production += item.volume
      clientMap.set(item.client, entry)
    }
    for (const item of teamControls) {
      const entry = clientMap.get(item.client) || { client: item.client, production: 0, controls: 0, ok: 0, ko: 0, pending: 0, conformity: null }
      entry.controls++
      if (item.status === 'OK') entry.ok++
      else if (item.status === 'KO') entry.ko++
      else entry.pending++
      clientMap.set(item.client, entry)
    }
    const clients = [...clientMap.values()].map(entry => ({ ...entry, conformity: rateOf(entry.ok, entry.ko) }))
      .sort((a, b) => b.production - a.production || b.controls - a.controls || a.client.localeCompare(b.client, 'fr'))

    const reasonMap = new Map<string, { count: number; clients: Set<string>; employees: Set<string> }>()
    for (const item of teamControls) if (item.status === 'KO') {
      const reason = item.reason || 'Motif non renseigné'
      const entry = reasonMap.get(reason) || { count: 0, clients: new Set<string>(), employees: new Set<string>() }
      entry.count++
      entry.clients.add(item.client)
      entry.employees.add(item.employee)
      reasonMap.set(reason, entry)
    }
    const koReasons = [...reasonMap].map(([reason, entry]) => ({ reason, count: entry.count, clients: [...entry.clients].sort((a, b) => a.localeCompare(b, 'fr')), employees: [...entry.employees].sort((a, b) => a.localeCompare(b, 'fr')) }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'fr'))

    const monthly: TeamMonthlyPoint[] = productionMonths.map(month => {
      const info = infoByMonth.get(month)
      const ctrl = controlsByMonth.get(month) || emptyControlAgg()
      const cancel = cancellationsByMonth.get(month) || { total: 0, internal: 0 }
      return {
        month,
        label: formatMonthLabel(month),
        partial: info?.partial ?? false,
        maxDay: info?.maxDay ?? 0,
        volume: productionByMonth.get(month) || 0,
        target: averageMonthlyVolume,
        controls: ctrl.controls,
        ok: ctrl.ok,
        ko: ctrl.ko,
        pending: ctrl.pending,
        conformity: rateOf(ctrl.ok, ctrl.ko),
        cancellations: cancel.total,
        internalCancellations: cancel.internal,
      }
    })

    return {
      team,
      size: memberRefs.length,
      production,
      averageMonthlyVolume,
      monthlyTarget: averageMonthlyVolume,
      targetPerCollaborator,
      targetBasisMonths,
      productionMonths,
      referenceMonth,
      referencePartial: infoByMonth.get(referenceMonth)?.partial ?? false,
      referenceVolume,
      referenceTargetAchieved: averageMonthlyVolume > 0 ? referenceVolume >= averageMonthlyVolume : null,
      controls: controlsAgg.controls,
      ok: controlsAgg.ok,
      ko: controlsAgg.ko,
      pending: controlsAgg.pending,
      conformity: rateOf(controlsAgg.ok, controlsAgg.ko),
      cancellations: teamCancellations.length,
      internalCancellations,
      cancellationsBySource: cancellationSources,
      monthly,
      collaborators,
      clients,
      koReasons,
    }
  })
}

const severityRank: Record<AlertSeverity | 'none', number> = { critical: 0, warning: 1, none: 2, positive: 3 }
const alertSort = (a: PilotAlert, b: PilotAlert) => severityRank[a.severity] - severityRank[b.severity]

function snapshotOf(month: string, info: MonthInfo | undefined, productionRows: Production[], controlRows: Control[], cancellationRows: Cancellation[]): PeriodSnapshot {
  const ctrl = aggregateControls(controlRows)
  const cancel = aggregateCancellations(cancellationRows)
  return {
    month,
    partial: info?.partial ?? false,
    maxDay: info?.maxDay ?? 0,
    production: productionVolume(productionRows),
    controls: ctrl.controls,
    ok: ctrl.ok,
    ko: ctrl.ko,
    pending: ctrl.pending,
    conformity: rateOf(ctrl.ok, ctrl.ko),
    cancellations: cancel.total,
    internalCancellations: cancel.internal,
  }
}

const emptySnapshot = (): PeriodSnapshot => ({ month: '', partial: false, maxDay: 0, production: 0, controls: 0, ok: 0, ko: 0, pending: 0, conformity: null, cancellations: 0, internalCancellations: 0 })

export function buildDecisionSupport(analysis: Analysis, employees: Employee[]): { pilotage: PilotageData; teams: TeamPerformance[] } {
  const teams = buildTeamPerformances(analysis, employees)
  const pilotage = buildPilotageData(analysis, teams)
  return { pilotage, teams }
}

function buildPilotageData(analysis: Analysis, teams: TeamPerformance[]): PilotageData {
  const production = analysis.production
  const controls = analysis.controls
  const cancellations = analysis.cancellations
  const monthInfos = analysisMonthInfos(analysis)
  const infoByMonth = new Map(monthInfos.map(info => [info.key, info]))
  const months = monthInfos.map(info => info.key)
  const latestMonth = months[months.length - 1] || ''
  const focusInfo = latestMonth ? infoByMonth.get(latestMonth) : undefined
  const previousMonth = latestMonth ? shiftMonthKey(latestMonth, -1) : ''
  const previousExists = Boolean(previousMonth && months.includes(previousMonth))
  const previousInfo = previousMonth ? infoByMonth.get(previousMonth) : undefined
  const focusPartial = focusInfo?.partial ?? false
  const previousPartial = previousInfo?.partial ?? false
  const effectiveMaxDay = (info: MonthInfo | undefined) => info ? (info.maxDay || info.lastDay) : 31
  const compareDay = previousExists && (focusPartial || previousPartial) ? Math.min(effectiveMaxDay(focusInfo), effectiveMaxDay(previousInfo)) : null
  const focusLabel = latestMonth ? formatMonthLabel(latestMonth) : '—'
  const previousLabel = previousExists ? formatMonthLabel(previousMonth) : '—'
  const windowNote = compareDay ? ` (comparaison au ${compareDay} du mois)` : ''

  const focusProdRows = latestMonth ? productionRowsForMonth(production, latestMonth, compareDay) : []
  const previousProdRows = previousExists ? productionRowsForMonth(production, previousMonth, compareDay) : []
  const focusCtrlRows = latestMonth ? controlRowsForMonth(controls, latestMonth, compareDay) : []
  const previousCtrlRows = previousExists ? controlRowsForMonth(controls, previousMonth, compareDay) : []
  const focusCancelRows = latestMonth ? cancellationRowsForMonth(cancellations, latestMonth, compareDay) : []
  const previousCancelRows = previousExists ? cancellationRowsForMonth(cancellations, previousMonth, compareDay) : []

  const focusProdFull = latestMonth ? productionRowsForMonth(production, latestMonth, null) : []
  const focusCtrlFull = latestMonth ? controlRowsForMonth(controls, latestMonth, null) : []
  const focusCancelFull = latestMonth ? cancellationRowsForMonth(cancellations, latestMonth, null) : []

  const focus = latestMonth ? snapshotOf(latestMonth, focusInfo, focusProdRows, focusCtrlRows, focusCancelRows) : emptySnapshot()
  const previous = previousExists ? snapshotOf(previousMonth, previousInfo, previousProdRows, previousCtrlRows, previousCancelRows) : emptySnapshot()

  const productionComparable = previousExists && focusProdRows.length > 0 && previousProdRows.length > 0
  const controlsComparable = previousExists && focusCtrlRows.length > 0 && previousCtrlRows.length > 0
  const cancellationsComparable = previousExists && focusCancelRows.length > 0 && previousCancelRows.length > 0

  const allControls = aggregateControls(controls)
  const allCancellations = aggregateCancellations(cancellations)
  const allProduction = productionVolume(production)
  const productionMonthSet = new Set<string>()
  for (const item of production) { const month = productionMonthKey(item); if (month) productionMonthSet.add(month) }
  const productionMonthCount = productionMonthSet.size
  const totals = {
    production: allProduction,
    controls: allControls.controls,
    ok: allControls.ok,
    ko: allControls.ko,
    pending: allControls.pending,
    conformity: rateOf(allControls.ok, allControls.ko),
    cancellations: allCancellations.total,
    internalCancellations: allCancellations.internal,
    productionMonths: productionMonthCount,
    averageMonthlyProduction: productionMonthCount ? allProduction / productionMonthCount : 0,
  }

  const comparison = {
    productionDelta: productionComparable ? focus.production - previous.production : null,
    productionDeltaPct: productionComparable ? pctDelta(focus.production, previous.production) : null,
    koDelta: controlsComparable ? focus.ko - previous.ko : null,
    koDeltaPct: controlsComparable ? pctDelta(focus.ko, previous.ko) : null,
    conformityDeltaPts: controlsComparable && focus.conformity !== null && previous.conformity !== null ? focus.conformity - previous.conformity : null,
    cancellationsDelta: cancellationsComparable ? focus.cancellations - previous.cancellations : null,
    cancellationsDeltaPct: cancellationsComparable ? pctDelta(focus.cancellations, previous.cancellations) : null,
    internalDelta: cancellationsComparable ? focus.internalCancellations - previous.internalCancellations : null,
    internalDeltaPct: cancellationsComparable ? pctDelta(focus.internalCancellations, previous.internalCancellations) : null,
    productionComparable,
    controlsComparable,
    cancellationsComparable,
  }

  const rawMonthData = new Map<string, { productionRows: Production[]; controlRows: Control[]; cancellationRows: Cancellation[]; production: number; controlAgg: ControlAgg; cancellationAgg: { total: number; internal: number } }>()
  for (const month of months) {
    const prodRows = productionRowsForMonth(production, month, null)
    const ctrlRows = controlRowsForMonth(controls, month, null)
    const cancelRows = cancellationRowsForMonth(cancellations, month, null)
    rawMonthData.set(month, { productionRows: prodRows, controlRows: ctrlRows, cancellationRows: cancelRows, production: productionVolume(prodRows), controlAgg: aggregateControls(ctrlRows), cancellationAgg: aggregateCancellations(cancelRows) })
  }

  const monthly: PilotageMonthPoint[] = months.map(month => {
    const info = infoByMonth.get(month)
    const raw = rawMonthData.get(month)!
    const prevKey = shiftMonthKey(month, -1)
    const prevInfo = prevKey ? infoByMonth.get(prevKey) : undefined
    const prevRaw = prevKey ? rawMonthData.get(prevKey) : undefined
    let productionDeltaPct: number | null = null
    let koDelta: number | null = null
    let conformityDeltaPts: number | null = null
    let cancellationsDeltaPct: number | null = null
    if (prevRaw && prevInfo) {
      const dayLimit = (info?.partial || prevInfo.partial) ? Math.min(effectiveMaxDay(info), effectiveMaxDay(prevInfo)) : null
      const curProd = dayLimit ? productionRowsForMonth(production, month, dayLimit) : raw.productionRows
      const prevProd = dayLimit ? productionRowsForMonth(production, prevKey, dayLimit) : prevRaw.productionRows
      if (curProd.length > 0 && prevProd.length > 0) {
        productionDeltaPct = pctDelta(productionVolume(curProd), productionVolume(prevProd))
      }
      const curCtrl = aggregateControls(dayLimit ? controlRowsForMonth(controls, month, dayLimit) : raw.controlRows)
      const prevCtrl = aggregateControls(dayLimit ? controlRowsForMonth(controls, prevKey, dayLimit) : prevRaw.controlRows)
      if (curCtrl.controls > 0 && prevCtrl.controls > 0) {
        koDelta = curCtrl.ko - prevCtrl.ko
        const curRate = rateOf(curCtrl.ok, curCtrl.ko)
        const prevRate = rateOf(prevCtrl.ok, prevCtrl.ko)
        if (curRate !== null && prevRate !== null) conformityDeltaPts = curRate - prevRate
      }
      const curCancel = aggregateCancellations(dayLimit ? cancellationRowsForMonth(cancellations, month, dayLimit) : raw.cancellationRows)
      const prevCancel = aggregateCancellations(dayLimit ? cancellationRowsForMonth(cancellations, prevKey, dayLimit) : prevRaw.cancellationRows)
      if (curCancel.total > 0 && prevCancel.total > 0) cancellationsDeltaPct = pctDelta(curCancel.total, prevCancel.total)
    }
    return {
      month,
      label: formatMonthLabel(month),
      partial: info?.partial ?? false,
      maxDay: info?.maxDay ?? 0,
      production: raw.production,
      controls: raw.controlAgg.controls,
      ok: raw.controlAgg.ok,
      ko: raw.controlAgg.ko,
      pending: raw.controlAgg.pending,
      conformity: rateOf(raw.controlAgg.ok, raw.controlAgg.ko),
      cancellations: raw.cancellationAgg.total,
      internalCancellations: raw.cancellationAgg.internal,
      productionDeltaPct,
      koDelta,
      conformityDeltaPts,
      cancellationsDeltaPct,
    }
  })

  const alerts: PilotAlert[] = []
  let alertSeq = 0
  const addAlert = (alert: Omit<PilotAlert, 'id'>) => { alerts.push({ ...alert, id: `alert-${alertSeq++}` }) }
  const teamLabelOf = (teamId: TeamId) => teamById(teamId)?.label || teamId
  const teamLabelsOf = (teamIds: TeamId[]) => teamIds.length ? teamIds.map(teamLabelOf).join(', ') : '—'

  const clientTeamMap = new Map<string, Set<TeamId>>()
  for (const item of [...focusProdFull, ...focusCtrlFull]) {
    const team = teamForEmployeeId(item.employeeId)
    if (!team) continue
    const set = clientTeamMap.get(item.client) || new Set<TeamId>()
    set.add(team.id)
    clientTeamMap.set(item.client, set)
  }
  const teamIdsForClient = (client: string): TeamId[] => {
    const focused = clientTeamMap.get(client)
    if (focused && focused.size) return [...focused]
    const fallback = new Set<TeamId>()
    for (const item of controls) if (item.client === client) { const team = teamForEmployeeId(item.employeeId); if (team) fallback.add(team.id) }
    for (const item of production) if (item.client === client) { const team = teamForEmployeeId(item.employeeId); if (team) fallback.add(team.id) }
    return [...fallback]
  }

  const clientRec = (client: string, reason: string, teamIds: TeamId[]) =>
    `Organiser une revue qualité sous 7 jours avec ${teamLabelsOf(teamIds) === '—' ? 'les équipes concernées' : teamLabelsOf(teamIds)} sur les KO du client ${client}${reason ? ` (motif principal : ${reason})` : ''} et vérifier les contrôles avant envoi.`
  const teamRec = (team: TeamDefinition) => `Analyser la charge de ${team.label} par collaborateur, réaffecter les dossiers clients en tension et comparer la production à l'objectif mensuel.`
  const teamConformityRec = (team: TeamDefinition, reason: string) => `Organiser un rappel des règles de conformité pour ${team.label} et cibler les motifs de KO les plus fréquents${reason ? ` (${reason})` : ''}.`
  const internalCancellationRec = (scope: string) => `Auditer les annulations internes${scope ? ` de ${scope}` : ''} : vérifier les motifs, la validation avant annulation et renforcer le contrôle avant clôture.`

  if (productionComparable && comparison.productionDeltaPct !== null && previous.production >= 50) {
    if (comparison.productionDeltaPct <= -10) {
      addAlert({
        severity: comparison.productionDeltaPct <= -25 ? 'critical' : 'warning', category: 'Production',
        title: 'Baisse de production — Pôle 1',
        detail: `${focusLabel} : ${fmtNumber(focus.production)} volume(s) contre ${fmtNumber(previous.production)} en ${previousLabel} (${fmtSignedPct(comparison.productionDeltaPct)})${windowNote}.`,
        recommendation: 'Analyser la charge globale du Pôle 1, vérifier les absences et réaffecter les dossiers clients en tension.',
        teamIds: [], month: latestMonth,
      })
    } else if (comparison.productionDeltaPct >= 10) {
      addAlert({
        severity: 'positive', category: 'Production',
        title: 'Hausse de production — Pôle 1',
        detail: `${focusLabel} : ${fmtNumber(focus.production)} volume(s) contre ${fmtNumber(previous.production)} en ${previousLabel} (${fmtSignedPct(comparison.productionDeltaPct)})${windowNote}.`,
        recommendation: 'Maintenir les pratiques actuelles et partager les points clés avec les équipes.',
        teamIds: [], month: latestMonth,
      })
    }
  }

  if (controlsComparable) {
    if (comparison.koDelta !== null && previous.ko >= 2) {
      if (comparison.koDelta >= 2 && (comparison.koDeltaPct === null || comparison.koDeltaPct >= 15)) {
        addAlert({
          severity: comparison.koDeltaPct !== null && comparison.koDeltaPct >= 40 ? 'critical' : 'warning', category: 'Conformité',
          title: 'Hausse des KO — Pôle 1',
          detail: `${focusLabel} : ${focus.ko} KO sur ${focus.controls} contrôles contre ${previous.ko} KO sur ${previous.controls} en ${previousLabel} (${fmtSignedInt(comparison.koDelta)} KO)${windowNote}.`,
          recommendation: 'Cibler les motifs de KO les plus fréquents et renforcer le contrôle avant validation.',
          teamIds: [], month: latestMonth,
        })
      } else if (comparison.koDelta <= -2) {
        addAlert({
          severity: 'positive', category: 'Conformité',
          title: 'Baisse des KO — Pôle 1',
          detail: `${focusLabel} : ${focus.ko} KO sur ${focus.controls} contrôles contre ${previous.ko} KO sur ${previous.controls} en ${previousLabel} (${fmtSignedInt(comparison.koDelta)} KO)${windowNote}.`,
          recommendation: 'Maintenir les contrôles en place et capitaliser sur les bonnes pratiques.',
          teamIds: [], month: latestMonth,
        })
      }
    }
    if (comparison.conformityDeltaPts !== null) {
      if (comparison.conformityDeltaPts <= -2) {
        addAlert({
          severity: comparison.conformityDeltaPts <= -5 ? 'critical' : 'warning', category: 'Conformité',
          title: 'Baisse de la conformité — Pôle 1',
          detail: `${focusLabel} : ${fmtRate(focus.conformity)} contre ${fmtRate(previous.conformity)} en ${previousLabel} (${fmtSignedPts(comparison.conformityDeltaPts)})${windowNote}.`,
          recommendation: 'Identifier les équipes et motifs à l’origine de la baisse et organiser un rappel des règles de conformité.',
          teamIds: [], month: latestMonth,
        })
      } else if (comparison.conformityDeltaPts >= 2) {
        addAlert({
          severity: 'positive', category: 'Conformité',
          title: 'Amélioration de la conformité — Pôle 1',
          detail: `${focusLabel} : ${fmtRate(focus.conformity)} contre ${fmtRate(previous.conformity)} en ${previousLabel} (${fmtSignedPts(comparison.conformityDeltaPts)})${windowNote}.`,
          recommendation: 'Maintenir les pratiques actuelles et partager les points clés avec les équipes.',
          teamIds: [], month: latestMonth,
        })
      }
    }
  }

  if (cancellationsComparable) {
    if (previous.cancellations >= 3 && comparison.cancellationsDeltaPct !== null && comparison.cancellationsDelta !== null) {
      if (comparison.cancellationsDeltaPct >= 25 && comparison.cancellationsDelta >= 2) {
        addAlert({
          severity: comparison.cancellationsDeltaPct >= 50 ? 'critical' : 'warning', category: 'Annulations',
          title: 'Hausse des annulations — Pôle 1',
          detail: `${focusLabel} : ${focus.cancellations} annulation(s) contre ${previous.cancellations} en ${previousLabel} (${fmtSignedPct(comparison.cancellationsDeltaPct)})${windowNote}.`,
          recommendation: 'Analyser les motifs et sources des annulations en hausse et renforcer la validation avant annulation.',
          teamIds: [], month: latestMonth,
        })
      } else if (comparison.cancellationsDeltaPct <= -25 && comparison.cancellationsDelta <= -2) {
        addAlert({
          severity: 'positive', category: 'Annulations',
          title: 'Baisse des annulations — Pôle 1',
          detail: `${focusLabel} : ${focus.cancellations} annulation(s) contre ${previous.cancellations} en ${previousLabel} (${fmtSignedPct(comparison.cancellationsDeltaPct)})${windowNote}.`,
          recommendation: 'Maintenir les actions de prévention des annulations.',
          teamIds: [], month: latestMonth,
        })
      }
    }
  }

  const internalIncrease = (current: number, previousCount: number): boolean => {
    if (current < 2 || current <= previousCount) return false
    if (previousCount === 0) return true
    const delta = current - previousCount
    return delta >= 2 || delta / previousCount >= 0.5
  }
  if (cancellationsComparable) {
    if (internalIncrease(focus.internalCancellations, previous.internalCancellations)) {
      const involved = [...new Set(focusCancelRows.filter(item => item.source === 'INTERNE').map(item => teamForEmployeeId(item.employeeId)?.id).filter((id): id is TeamId => Boolean(id)))]
      addAlert({
        severity: previous.internalCancellations === 0 || focus.internalCancellations - previous.internalCancellations >= 3 ? 'critical' : 'warning', category: 'Annulations',
        title: 'Hausse des annulations internes — Pôle 1',
        detail: `${focusLabel} : ${focus.internalCancellations} annulation(s) interne(s) contre ${previous.internalCancellations} en ${previousLabel}${windowNote}.`,
        recommendation: internalCancellationRec(''), teamIds: involved, month: latestMonth,
      })
    } else if (previous.internalCancellations >= 2 && focus.internalCancellations < previous.internalCancellations && (previous.internalCancellations - focus.internalCancellations) / previous.internalCancellations >= 0.25) {
      addAlert({
        severity: 'positive', category: 'Annulations',
        title: 'Baisse des annulations internes — Pôle 1',
        detail: `${focusLabel} : ${focus.internalCancellations} annulation(s) interne(s) contre ${previous.internalCancellations} en ${previousLabel}${windowNote}.`,
        recommendation: 'Maintenir les actions de prévention des annulations internes.', teamIds: [], month: latestMonth,
      })
    }
  }

  if (controlsComparable) {
    const currentByClient = groupControlsByClient(focusCtrlRows)
    const previousByClient = groupControlsByClient(previousCtrlRows)
    for (const [client, current] of currentByClient) {
      const prev = previousByClient.get(client)
      if (!prev || current.controls === 0 || prev.controls === 0) continue
      const currentRate = rateOf(current.ok, current.ko)
      const previousRate = rateOf(prev.ok, prev.ko)
      const teamIds = teamIdsForClient(client)
      const reason = topReasonFrom(focusCtrlFull.filter(item => item.client === client && item.status === 'KO'))
      if (prev.ko > 0 && current.ko > prev.ko) {
        const delta = current.ko - prev.ko
        const deltaPct = delta / prev.ko * 100
        if (current.ko >= 2 && (delta >= 2 || deltaPct >= 25)) {
          addAlert({
            severity: deltaPct >= 50 || delta >= 3 ? 'critical' : 'warning', category: 'Conformité',
            title: `Hausse des KO — ${client}`,
            detail: `${focusLabel} : ${current.ko} KO sur ${current.controls} contrôles (${fmtRate(currentRate)}) contre ${prev.ko} KO sur ${prev.controls} contrôles (${fmtRate(previousRate)}) en ${previousLabel} (${fmtSignedInt(delta)} KO)${windowNote}.`,
            recommendation: clientRec(client, reason, teamIds), teamIds, client, month: latestMonth,
          })
        }
      } else if (prev.ko === 0 && current.ko >= 2 && current.ok + current.ko >= 2 && prev.ok + prev.ko >= 2) {
        addAlert({
          severity: current.ko >= 4 ? 'critical' : 'warning', category: 'Conformité',
          title: `Apparition de KO — ${client}`,
          detail: `${focusLabel} : ${current.ko} KO sur ${current.controls} contrôles (${fmtRate(currentRate)}) contre aucun KO en ${previousLabel} (${prev.controls} contrôles)${windowNote}.`,
          recommendation: clientRec(client, reason, teamIds), teamIds, client, month: latestMonth,
        })
      } else if (prev.ko >= 2 && current.ko < prev.ko) {
        const dropPct = (prev.ko - current.ko) / prev.ko * 100
        if (dropPct >= 25) {
          addAlert({
            severity: 'positive', category: 'Conformité',
            title: `Baisse des KO — ${client}`,
            detail: `${focusLabel} : ${current.ko} KO sur ${current.controls} contrôles (${fmtRate(currentRate)}) contre ${prev.ko} KO en ${previousLabel} (${fmtRate(previousRate)})${windowNote}.`,
            recommendation: 'Maintenir les contrôles renforcés sur ce client et partager les bonnes pratiques.',
            teamIds, client, month: latestMonth,
          })
        }
      }
    }
  }

  const members = teams.flatMap(team => team.collaborators)
  if (productionComparable) {
    const currentByEmployee = groupProductionByEmployee(focusProdRows)
    const previousByEmployee = groupProductionByEmployee(previousProdRows)
    for (const member of members) {
      const currentVolume = currentByEmployee.get(member.id) || 0
      const previousVolume = previousByEmployee.get(member.id) || 0
      if (previousVolume < 10) continue
      if (currentVolume < previousVolume) {
        const dropPct = (previousVolume - currentVolume) / previousVolume * 100
        if (dropPct >= 20) {
          addAlert({
            severity: dropPct >= 35 ? 'critical' : 'warning', category: 'Production',
            title: `Baisse de production — ${member.name}`,
            detail: `${focusLabel} : ${fmtNumber(currentVolume)} volume(s) contre ${fmtNumber(previousVolume)} en ${previousLabel} (${fmtSignedPct(-dropPct)})${windowNote}.`,
            recommendation: `Vérifier la charge, les absences et les priorités de ${member.name} ; réaffecter les dossiers clients si nécessaire et suivre la production sur la prochaine semaine.`,
            teamIds: [member.teamId], employeeId: member.id, employeeName: member.name, month: latestMonth,
          })
        }
      } else if (currentVolume > previousVolume) {
        const gainPct = (currentVolume - previousVolume) / previousVolume * 100
        if (gainPct >= 20) {
          addAlert({
            severity: 'positive', category: 'Production',
            title: `Hausse de production — ${member.name}`,
            detail: `${focusLabel} : ${fmtNumber(currentVolume)} volume(s) contre ${fmtNumber(previousVolume)} en ${previousLabel} (${fmtSignedPct(gainPct)})${windowNote}.`,
            recommendation: 'Maintenir la dynamique et partager les bonnes pratiques avec l’équipe.',
            teamIds: [member.teamId], employeeId: member.id, employeeName: member.name, month: latestMonth,
          })
        }
      }
    }
    const currentByTeam = groupProductionByTeam(focusProdRows)
    const previousByTeam = groupProductionByTeam(previousProdRows)
    for (const team of teams) {
      const currentVolume = currentByTeam.get(team.team.id) || 0
      const previousVolume = previousByTeam.get(team.team.id) || 0
      if (previousVolume < 50) continue
      if (currentVolume < previousVolume) {
        const dropPct = (previousVolume - currentVolume) / previousVolume * 100
        if (dropPct >= 20) {
          addAlert({
            severity: dropPct >= 35 ? 'critical' : 'warning', category: 'Production',
            title: `Baisse de production — ${team.team.label}`,
            detail: `${focusLabel} : ${fmtNumber(currentVolume)} volume(s) contre ${fmtNumber(previousVolume)} en ${previousLabel} (${fmtSignedPct(-dropPct)})${windowNote}.`,
            recommendation: teamRec(team.team), teamIds: [team.team.id], month: latestMonth,
          })
        }
      } else if (currentVolume > previousVolume) {
        const gainPct = (currentVolume - previousVolume) / previousVolume * 100
        if (gainPct >= 20) {
          addAlert({
            severity: 'positive', category: 'Production',
            title: `Hausse de production — ${team.team.label}`,
            detail: `${focusLabel} : ${fmtNumber(currentVolume)} volume(s) contre ${fmtNumber(previousVolume)} en ${previousLabel} (${fmtSignedPct(gainPct)})${windowNote}.`,
            recommendation: 'Maintenir la dynamique et partager les bonnes pratiques au sein de l’équipe.',
            teamIds: [team.team.id], month: latestMonth,
          })
        }
      }
    }
  }

  if (controlsComparable) {
    const currentByTeam = groupControlsByTeam(focusCtrlRows)
    const previousByTeam = groupControlsByTeam(previousCtrlRows)
    for (const team of teams) {
      const current = currentByTeam.get(team.team.id) || emptyControlAgg()
      const prev = previousByTeam.get(team.team.id) || emptyControlAgg()
      const currentEvaluated = current.ok + current.ko
      const prevEvaluated = prev.ok + prev.ko
      if (currentEvaluated < 3 || prevEvaluated < 3) continue
      const currentRate = rateOf(current.ok, current.ko)!
      const previousRate = rateOf(prev.ok, prev.ko)!
      const deltaPts = currentRate - previousRate
      const reason = topReasonFrom(focusCtrlFull.filter(item => teamForEmployeeId(item.employeeId)?.id === team.team.id && item.status === 'KO'))
      if (deltaPts <= -5) {
        addAlert({
          severity: deltaPts <= -10 ? 'critical' : 'warning', category: 'Conformité',
          title: `Dégradation de la conformité — ${team.team.label}`,
          detail: `${focusLabel} : ${fmtRate(currentRate)} (${current.ko} KO / ${current.controls} contrôles) contre ${fmtRate(previousRate)} (${prev.ko} KO / ${prev.controls}) en ${previousLabel} (${fmtSignedPts(deltaPts)})${windowNote}.`,
          recommendation: teamConformityRec(team.team, reason), teamIds: [team.team.id], month: latestMonth,
        })
      } else if (deltaPts >= 5) {
        addAlert({
          severity: 'positive', category: 'Conformité',
          title: `Amélioration de la conformité — ${team.team.label}`,
          detail: `${focusLabel} : ${fmtRate(currentRate)} contre ${fmtRate(previousRate)} en ${previousLabel} (${fmtSignedPts(deltaPts)})${windowNote}.`,
          recommendation: 'Maintenir les contrôles en place et partager les bonnes pratiques au sein de l’équipe.',
          teamIds: [team.team.id], month: latestMonth,
        })
      }
    }
    const currentByEmployee = groupControlsByEmployee(focusCtrlRows)
    const previousByEmployee = groupControlsByEmployee(previousCtrlRows)
    for (const member of members) {
      const current = currentByEmployee.get(member.id) || emptyControlAgg()
      const prev = previousByEmployee.get(member.id) || emptyControlAgg()
      const currentEvaluated = current.ok + current.ko
      const prevEvaluated = prev.ok + prev.ko
      if (currentEvaluated < 5 || prevEvaluated < 5) continue
      const deltaPts = rateOf(current.ok, current.ko)! - rateOf(prev.ok, prev.ko)!
      if (deltaPts <= -10) {
        const reason = topReasonFrom(focusCtrlFull.filter(item => idKey(item.employeeId) === member.id && item.status === 'KO'))
        addAlert({
          severity: deltaPts <= -20 ? 'critical' : 'warning', category: 'Conformité',
          title: `Dégradation de la conformité — ${member.name}`,
          detail: `${focusLabel} : ${fmtRate(rateOf(current.ok, current.ko))} (${current.ko} KO / ${current.controls} contrôles) contre ${fmtRate(rateOf(prev.ok, prev.ko))} (${prev.ko} KO / ${prev.controls}) en ${previousLabel} (${fmtSignedPts(deltaPts)})${windowNote}.`,
          recommendation: `Revoir les contrôles KO de ${member.name}${reason ? ` (motif principal : ${reason})` : ''} et renforcer la vérification avant validation.`,
          teamIds: [member.teamId], employeeId: member.id, employeeName: member.name, month: latestMonth,
        })
      }
    }
  }

  if (cancellationsComparable) {
    const currentByTeam = groupCancellationsByTeam(focusCancelRows)
    const previousByTeam = groupCancellationsByTeam(previousCancelRows)
    for (const team of teams) {
      const current = currentByTeam.get(team.team.id) || { total: 0, internal: 0 }
      const prev = previousByTeam.get(team.team.id) || { total: 0, internal: 0 }
      if (internalIncrease(current.internal, prev.internal)) {
        addAlert({
          severity: prev.internal === 0 || current.internal - prev.internal >= 3 ? 'critical' : 'warning', category: 'Annulations',
          title: `Hausse des annulations internes — ${team.team.label}`,
          detail: `${focusLabel} : ${current.internal} annulation(s) interne(s) contre ${prev.internal} en ${previousLabel}${windowNote}.`,
          recommendation: internalCancellationRec(team.team.label), teamIds: [team.team.id], month: latestMonth,
        })
      } else if (prev.internal >= 2 && current.internal < prev.internal && (prev.internal - current.internal) / prev.internal >= 0.25) {
        addAlert({
          severity: 'positive', category: 'Annulations',
          title: `Baisse des annulations internes — ${team.team.label}`,
          detail: `${focusLabel} : ${current.internal} annulation(s) interne(s) contre ${prev.internal} en ${previousLabel}${windowNote}.`,
          recommendation: 'Maintenir les actions de prévention des annulations internes.',
          teamIds: [team.team.id], month: latestMonth,
        })
      }
    }
  }

  for (const team of teams) {
    if (team.monthlyTarget <= 0 || !team.referenceMonth) continue
    const refLabel = formatMonthLabel(team.referenceMonth)
    if (team.referenceVolume < team.monthlyTarget * 0.9) {
      addAlert({
        severity: 'warning', category: 'Objectif',
        title: `Objectif mensuel non atteint — ${team.team.label}`,
        detail: `Mois de référence ${refLabel} : ${fmtNumber(team.referenceVolume)} volume(s) pour un objectif de ${fmtNumber(team.monthlyTarget, 1)} (moyenne des mois ${team.targetBasisMonths.map(formatMonthLabel).join(', ')}).`,
        recommendation: teamRec(team.team), teamIds: [team.team.id], month: team.referenceMonth,
      })
    } else if (team.targetBasisMonths.length >= 2 && team.referenceVolume > team.monthlyTarget * 1.05) {
      addAlert({
        severity: 'positive', category: 'Objectif',
        title: `Objectif mensuel dépassé — ${team.team.label}`,
        detail: `Mois de référence ${refLabel} : ${fmtNumber(team.referenceVolume)} volume(s) pour un objectif de ${fmtNumber(team.monthlyTarget, 1)} (moyenne des mois ${team.targetBasisMonths.map(formatMonthLabel).join(', ')}).`,
        recommendation: 'Maintenir la dynamique et partager les bonnes pratiques au sein de l’équipe.',
        teamIds: [team.team.id], month: team.referenceMonth,
      })
    }
  }

  alerts.sort(alertSort)

  const trends: PilotageTrend[] = []
  if (productionComparable && comparison.productionDeltaPct !== null && Math.abs(comparison.productionDeltaPct) >= 5) {
    trends.push({
      type: comparison.productionDeltaPct > 0 ? 'positive' : 'negative',
      title: comparison.productionDeltaPct > 0 ? 'Production globale en hausse' : 'Production globale en baisse',
      detail: `${focusLabel} : ${fmtNumber(focus.production)} volume(s) contre ${fmtNumber(previous.production)} en ${previousLabel} (${fmtSignedPct(comparison.productionDeltaPct)})${windowNote}.`,
    })
  }
  if (controlsComparable && comparison.conformityDeltaPts !== null && Math.abs(comparison.conformityDeltaPts) >= 1) {
    trends.push({
      type: comparison.conformityDeltaPts > 0 ? 'positive' : 'negative',
      title: comparison.conformityDeltaPts > 0 ? 'Conformité globale en amélioration' : 'Conformité globale en dégradation',
      detail: `${focusLabel} : ${fmtRate(focus.conformity)} contre ${fmtRate(previous.conformity)} en ${previousLabel} (${fmtSignedPts(comparison.conformityDeltaPts)})${windowNote}.`,
    })
  }
  if (controlsComparable && comparison.koDelta !== null && Math.abs(comparison.koDelta) >= 2) {
    trends.push({
      type: comparison.koDelta < 0 ? 'positive' : 'negative',
      title: comparison.koDelta < 0 ? 'Nombre de KO en baisse' : 'Nombre de KO en hausse',
      detail: `${focusLabel} : ${focus.ko} KO contre ${previous.ko} en ${previousLabel} (${fmtSignedInt(comparison.koDelta)} KO)${windowNote}.`,
    })
  }
  if (cancellationsComparable && comparison.cancellationsDeltaPct !== null && Math.abs(comparison.cancellationsDeltaPct) >= 10) {
    trends.push({
      type: comparison.cancellationsDeltaPct < 0 ? 'positive' : 'negative',
      title: comparison.cancellationsDeltaPct < 0 ? 'Annulations en baisse' : 'Annulations en hausse',
      detail: `${focusLabel} : ${focus.cancellations} annulation(s) contre ${previous.cancellations} en ${previousLabel} (${fmtSignedPct(comparison.cancellationsDeltaPct)})${windowNote}.`,
    })
  }
  if (cancellationsComparable && comparison.internalDelta !== null && Math.abs(comparison.internalDelta) >= 1) {
    trends.push({
      type: comparison.internalDelta < 0 ? 'positive' : 'negative',
      title: comparison.internalDelta < 0 ? 'Annulations internes en baisse' : 'Annulations internes en hausse',
      detail: `${focusLabel} : ${focus.internalCancellations} annulation(s) interne(s) contre ${previous.internalCancellations} en ${previousLabel} (${fmtSignedInt(comparison.internalDelta)})${windowNote}.`,
    })
  }

  const clientAlerts = new Map<string, PilotAlert[]>()
  const employeeAlerts = new Map<string, PilotAlert[]>()
  for (const alert of alerts) {
    if (alert.severity === 'positive') continue
    if (alert.client) clientAlerts.set(alert.client, [...(clientAlerts.get(alert.client) || []), alert])
    if (alert.employeeId) employeeAlerts.set(alert.employeeId, [...(employeeAlerts.get(alert.employeeId) || []), alert])
  }

  const focusClientCtrl = groupControlsByClient(focusCtrlFull)
  const focusClientProd = groupProductionByClient(focusProdFull)
  const compareClientCtrl = groupControlsByClient(focusCtrlRows)
  const prevCompareClientCtrl = groupControlsByClient(previousCtrlRows)
  const compareClientProd = groupProductionByClient(focusProdRows)
  const prevCompareClientProd = groupProductionByClient(previousProdRows)
  const clientProblems: PilotageProblem[] = [...focusClientCtrl].flatMap(([client, agg]): PilotageProblem[] => {
    const clientAlertList = clientAlerts.get(client) || []
    const topAlert = [...clientAlertList].sort(alertSort)[0]
    if (agg.ko === 0 && !topAlert) return []
    const teamIds = [...new Set([...(clientTeamMap.get(client) || []), ...(topAlert?.teamIds || [])])]
    const teamLabel = teamLabelsOf(teamIds)
    const cmpCur = compareClientCtrl.get(client)
    const cmpPrev = prevCompareClientCtrl.get(client)
    const koDelta = controlsComparable && cmpCur && cmpPrev && cmpCur.controls > 0 && cmpPrev.controls > 0 ? cmpCur.ko - cmpPrev.ko : null
    const curProdCmp = compareClientProd.get(client)
    const prevProdCmp = prevCompareClientProd.get(client)
    const productionDeltaPct = productionComparable && curProdCmp !== undefined && prevProdCmp !== undefined ? pctDelta(curProdCmp, prevProdCmp) : null
    const reason = topReasonFrom(focusCtrlFull.filter(item => item.client === client && item.status === 'KO'))
    const issue = topAlert ? topAlert.title : `KO constatés (${agg.ko})${reason ? ` — ${reason}` : ''}`
    const recommendation = topAlert ? topAlert.recommendation : `Analyser les motifs de KO${reason ? ` (${reason})` : ''} du client ${client} avec ${teamLabel === '—' ? 'les équipes concernées' : teamLabel} et planifier une action corrective.`
    return [{
      id: `client-${client}`, label: client, teamLabel, teamIds,
      controls: agg.controls, ko: agg.ko, conformity: rateOf(agg.ok, agg.ko), koDelta,
      production: focusClientProd.get(client) || 0, productionDeltaPct,
      issue, recommendation, severity: topAlert?.severity ?? 'none',
    }]
  })
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.ko - a.ko || a.label.localeCompare(b.label, 'fr'))

  const focusEmpCtrl = groupControlsByEmployee(focusCtrlFull)
  const focusEmpProd = groupProductionByEmployee(focusProdFull)
  const compareEmpCtrl = groupControlsByEmployee(focusCtrlRows)
  const prevCompareEmpCtrl = groupControlsByEmployee(previousCtrlRows)
  const compareEmpProd = groupProductionByEmployee(focusProdRows)
  const prevCompareEmpProd = groupProductionByEmployee(previousProdRows)
  const focusCancellationsByEmployee = new Map<string, number>()
  for (const item of focusCancelFull) {
    const key = idKey(item.employeeId)
    if (key) focusCancellationsByEmployee.set(key, (focusCancellationsByEmployee.get(key) || 0) + 1)
  }
  const collaboratorProblems: PilotageProblem[] = []
  for (const team of teams) {
    for (const member of team.collaborators) {
      const agg = focusEmpCtrl.get(member.id) || emptyControlAgg()
      const memberAlertList = employeeAlerts.get(member.id) || []
      const topAlert = [...memberAlertList].sort(alertSort)[0]
      if (agg.ko === 0 && !topAlert) continue
      const cmpCur = compareEmpCtrl.get(member.id)
      const cmpPrev = prevCompareEmpCtrl.get(member.id)
      const koDelta = controlsComparable && cmpCur && cmpPrev && cmpCur.controls > 0 && cmpPrev.controls > 0 ? cmpCur.ko - cmpPrev.ko : null
      const curProdCmp = compareEmpProd.get(member.id) || 0
      const prevProdCmp = prevCompareEmpProd.get(member.id) || 0
      const productionDeltaPct = productionComparable && prevProdCmp > 0 ? pctDelta(curProdCmp, prevProdCmp) : null
      const reason = topReasonFrom(focusCtrlFull.filter(item => idKey(item.employeeId) === member.id && item.status === 'KO'))
      const issue = topAlert ? topAlert.title : `KO constatés (${agg.ko})${reason ? ` — ${reason}` : ''}`
      const recommendation = topAlert ? topAlert.recommendation : `Revoir les contrôles KO${reason ? ` (${reason})` : ''} de ${member.name} et renforcer la vérification avant validation.`
      collaboratorProblems.push({
        id: `employee-${member.id}`, label: member.name, secondary: member.displayId, teamLabel: team.team.label, teamIds: [team.team.id],
        controls: agg.controls, ko: agg.ko, conformity: rateOf(agg.ok, agg.ko), koDelta,
        production: focusEmpProd.get(member.id) || 0, productionDeltaPct,
        cancellations: focusCancellationsByEmployee.get(member.id) || 0,
        issue, recommendation, severity: topAlert?.severity ?? 'none',
      })
    }
  }
  collaboratorProblems.sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.ko - a.ko || a.label.localeCompare(b.label, 'fr'))

  const focusTeamCtrl = groupControlsByTeam(focusCtrlFull)
  const focusTeamProd = groupProductionByTeam(focusProdFull)
  const compareTeamCtrl = groupControlsByTeam(focusCtrlRows)
  const prevCompareTeamCtrl = groupControlsByTeam(previousCtrlRows)
  const compareTeamProd = groupProductionByTeam(focusProdRows)
  const prevCompareTeamProd = groupProductionByTeam(previousProdRows)
  const focusCancelTeam = groupCancellationsByTeam(focusCancelFull)
  const teamProblems: PilotageProblem[] = teams.map(team => {
    const teamId = team.team.id
    const agg = focusTeamCtrl.get(teamId) || emptyControlAgg()
    const teamAlertList = alerts.filter(alert => alert.severity !== 'positive' && alert.teamIds.includes(teamId))
    const topAlert = [...teamAlertList].sort(alertSort)[0]
    const targetMissed = team.referenceTargetAchieved === false
    const cmpCur = compareTeamCtrl.get(teamId)
    const cmpPrev = prevCompareTeamCtrl.get(teamId)
    const koDelta = controlsComparable && cmpCur && cmpPrev && cmpCur.controls > 0 && cmpPrev.controls > 0 ? cmpCur.ko - cmpPrev.ko : null
    const curProdCmp = compareTeamProd.get(teamId) || 0
    const prevProdCmp = prevCompareTeamProd.get(teamId) || 0
    const productionDeltaPct = productionComparable && prevProdCmp > 0 ? pctDelta(curProdCmp, prevProdCmp) : null
    const reason = topReasonFrom(focusCtrlFull.filter(item => teamForEmployeeId(item.employeeId)?.id === teamId && item.status === 'KO'))
    const issue = topAlert ? topAlert.title : targetMissed ? 'Objectif mensuel non atteint' : agg.ko > 0 ? `KO constatés (${agg.ko})${reason ? ` — ${reason}` : ''}` : 'Aucun signalement majeur'
    const recommendation = topAlert ? topAlert.recommendation : targetMissed ? teamRec(team.team) : agg.ko > 0 ? `Analyser les motifs de KO${reason ? ` (${reason})` : ''} de ${team.team.label} et renforcer les contrôles avant validation.` : 'Maintenir le suivi mensuel de la production et de la conformité.'
    return {
      id: `team-${teamId}`, label: team.team.label, secondary: `${team.size} collaborateurs`, teamLabel: team.team.label, teamIds: [teamId],
      controls: agg.controls, ko: agg.ko, conformity: rateOf(agg.ok, agg.ko), koDelta,
      production: focusTeamProd.get(teamId) || 0, productionDeltaPct,
      cancellations: focusCancelTeam.get(teamId)?.total || 0,
      issue, recommendation, severity: topAlert?.severity ?? (targetMissed ? 'warning' : 'none'),
    }
  }).sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.ko - a.ko || a.label.localeCompare(b.label, 'fr'))

  const bullets: string[] = []
  if (!months.length) {
    bullets.push('Aucune donnée importée : ajoutez les fichiers de production et RETOUR pour activer le pilotage et les alertes.')
  } else {
    const partialText = focusPartial && focusInfo?.maxDay ? ` (mois partiel — données arrêtées au ${focusInfo.maxDay})` : ''
    const windowText = compareDay ? ` · comparaisons à date comparable (1er au ${compareDay})` : ''
    bullets.push(`${focusLabel}${partialText}${windowText}.`)
    if (focusProdRows.length > 0 || focusOptsHasProduction(focusInfo, production, latestMonth)) {
      const deltaText = comparison.productionDeltaPct !== null
        ? `${fmtSignedPct(comparison.productionDeltaPct)} par rapport à ${previousLabel}${compareDay ? ` (au ${compareDay})` : ''}`
        : !previousExists ? 'aucun mois précédent consécutif disponible' : 'comparaison de production non disponible'
      bullets.push(`Production : ${fmtNumber(focus.production)} volume(s)${deltaText ? ` (${deltaText})` : ''}.`)
    } else {
      bullets.push(`Production : aucune donnée de production pour ${focusLabel}.`)
    }
    if (focusCtrlRows.length > 0) {
      const deltaText = comparison.conformityDeltaPts !== null
        ? `${fmtSignedPts(comparison.conformityDeltaPts)} par rapport à ${previousLabel}${compareDay ? ` (au ${compareDay})` : ''}`
        : !previousExists ? 'aucun mois précédent consécutif disponible' : 'comparaison de conformité non disponible'
      bullets.push(`Conformité : ${fmtRate(focus.conformity)} (${focus.ok} OK, ${focus.ko} KO${focus.pending ? `, ${focus.pending} à statuer` : ''})${deltaText ? ` — ${deltaText}` : ''}.`)
    } else {
      bullets.push(`Conformité : aucun contrôle RETOUR pour ${focusLabel}.`)
    }
    if (focusCancelRows.length > 0) {
      const internalDelta = comparison.internalDelta !== null ? ` (${fmtSignedInt(comparison.internalDelta)} interne(s) vs ${previousLabel})` : ''
      const totalDelta = comparison.cancellationsDeltaPct !== null ? ` — ${fmtSignedPct(comparison.cancellationsDeltaPct)} vs ${previousLabel}` : ''
      bullets.push(`Annulations : ${focus.cancellations} dont ${focus.internalCancellations} interne(s)${internalDelta}${totalDelta}.`)
    } else {
      bullets.push(`Annulations : aucune annulation enregistrée pour ${focusLabel}.`)
    }
    const priorityAlerts = alerts.filter(alert => alert.severity !== 'positive').slice(0, 2)
    for (const alert of priorityAlerts) bullets.push(`Priorité : ${alert.title} — ${alert.recommendation}`)
    const positiveAlert = alerts.find(alert => alert.severity === 'positive')
    if (positiveAlert) bullets.push(`Point positif : ${positiveAlert.title}.`)
    const producingTeams = teams.filter(team => team.targetPerCollaborator > 0)
    if (producingTeams.length) {
      const best = [...producingTeams].sort((a, b) => b.targetPerCollaborator - a.targetPerCollaborator)[0]
      bullets.push(`Équipe avec la plus forte moyenne mensuelle par collaborateur : ${best.team.label} (${fmtNumber(best.targetPerCollaborator, 1)} volumes).`)
    }
    const ratedTeams = teams.filter(team => team.conformity !== null)
    if (ratedTeams.length) {
      const best = [...ratedTeams].sort((a, b) => (b.conformity || 0) - (a.conformity || 0))[0]
      bullets.push(`Meilleure conformité : ${best.team.label} (${fmtRate(best.conformity)}).`)
    }
    if (!priorityAlerts.length) bullets.push('Aucune alerte critique ou à surveiller détectée sur la période comparée.')
  }

  return {
    months: monthInfos,
    latestMonth,
    previousMonth,
    previousComparable: previousExists,
    compareDay,
    focusPartial,
    previousPartial,
    totals,
    focus,
    previous: previousExists ? previous : emptySnapshot(),
    comparison,
    monthly,
    alerts,
    trends,
    clientProblems,
    collaboratorProblems,
    teamProblems,
    summary: { month: latestMonth, partial: focusPartial, bullets },
  }
}

function focusOptsHasProduction(focusInfo: MonthInfo | undefined, production: Production[], latestMonth: string): boolean {
  if (!focusInfo || !latestMonth) return false
  return production.some(item => productionMonthKey(item) === latestMonth)
}
