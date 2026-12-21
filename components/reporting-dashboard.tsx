'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowDownToLine, BadgeCheck, Bell, BriefcaseBusiness, CalendarDays, Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardCheck, CloudUpload, FileCode2, FileSpreadsheet, Filter, FolderOpen, Gauge, ImageDown, LayoutDashboard, ListFilter, LoaderCircle, LogOut, Menu, Plus, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal, Undo2, UsersRound, X } from 'lucide-react'
import { buildAnalysis } from '@/lib/reporting-analysis'
import { downloadChart } from '@/lib/chart-export'
import { buildDecisionSupport, TEAMS, type PilotAlert, type TeamId } from '@/lib/decision-support'
import { CANCELLATION_SOURCE_CATEGORIES, cancellationEvolution, cancellationKpis, cancellationPeriod, cancellationReasonLabel } from '@/lib/cancellations'
import { formatMonthLabel, formatMonthShort, formatPeriodRange, monthKeyOfDate, recordPeriod, sheetMonths } from '@/lib/production-period'
import { clearSavedFolder, collectFolderFiles, loadSavedFolder, pickFolder, saveFolder, canPickFolder, type FsDirectoryHandle } from '@/lib/synced-folder'
import type { Analysis, Cancellation, CancellationSourceCategory, Control, Employee, Issue, ParsedSheet, Production } from '@/lib/reporting-types'
import { CancellationSourceChart, CancellationTopClientsChart, CancellationTopReasonsChart, ClientChart, ClientComplianceChart, DailyProductionChart, EmployeeComplianceChart, EmployeeKoChart, MonthlyClientChart, MonthlyEmployeeChart, MonthlyVolumeChart, PilotageCancellationsChart, PilotageMonthlyChart, ProductionTrendChart, ReasonsChart, ReasonTrendChart, StatusChart, TeamComparisonChart, TeamConformityChart, TeamMonthlyProductionChart, TrendChart } from './reporting-charts'
import CancellationsTable from './cancellations-table'

type Section = 'Vue d’ensemble' | 'Pilotage & Décision' | 'Équipes & Performance' | 'Valider l’analyse' | 'Production' | 'Analyse multi-mois' | 'Clients' | 'Collaborateurs' | 'Motifs KO' | 'Détail des contrôles' | 'Annulations' | 'Anomalies' | 'Paramètres'
type NavItem = { name: Section; icon: typeof LayoutDashboard }
const navGroups: { label: string; items: NavItem[] }[] = [
  { label: 'Pilotage', items: [{ name: 'Vue d’ensemble', icon: LayoutDashboard }, { name: 'Pilotage & Décision', icon: Gauge }, { name: 'Équipes & Performance', icon: UsersRound }] },
  { label: 'Données', items: [{ name: 'Valider l’analyse', icon: CheckCircle2 }, { name: 'Production', icon: BriefcaseBusiness }, { name: 'Analyse multi-mois', icon: CalendarDays }] },
  { label: 'Analyses', items: [{ name: 'Clients', icon: BriefcaseBusiness }, { name: 'Collaborateurs', icon: UsersRound }, { name: 'Motifs KO', icon: ListFilter }, { name: 'Détail des contrôles', icon: ClipboardCheck }, { name: 'Annulations', icon: Undo2 }] },
]
const defaultEmployees: Employee[] = [
  { id: 'FR77969', name: 'AMZIL', firstName: 'IKRAM' },
  { id: 'FR96904', name: 'EL-BAZTAM', firstName: 'IMANE' },
  { id: 'FR53492', name: 'ELLIOUA', firstName: 'WEJDANE' },
  { id: 'FR66651', name: 'HAJJANY', firstName: 'MERYEM' },
  { id: 'FR49884', name: 'KHALIL', firstName: 'KHAOULA' },
  { id: 'FR74940', name: 'KOUKANE', firstName: 'SARA' },
  { id: 'FR73319', name: 'MAKROUM', firstName: 'EL-MEHDI' },
  { id: 'FR66663', name: 'MATRANE', firstName: 'SALMA' },
  { id: 'FR49738', name: 'MEZIANE', firstName: 'BADR' },
  { id: 'FR19876', name: 'MOTAY', firstName: 'IBTISSAM' },
  { id: 'FR18278', name: 'SEKKAKI', firstName: 'AZZELARAB' },
  { id: 'FR93269', name: 'TOUNSI', firstName: 'SALMA' },
]
const mapFields = [
  ['client', 'Client'], ['cs', 'CS / Pôle'], ['employee', 'Collaborateur'], ['employeeId', 'Matricule'], ['firstName', 'Prénom'], ['lastName', 'Nom'], ['date', 'Date'], ['volume', 'Volume'], ['contract', 'N° contrat'], ['interim', 'N° intérimaire'], ['status', 'Statut'], ['reason', 'Motif'], ['comment', 'Commentaire'], ['source', 'Source'], ['cancellationReason', 'Motif d’annulation'], ['correctiveAction', 'Action corrective'], ['cancelledContract', 'N° Contrat annulé'], ['newContract', 'N° Nouveau Contrat'],
] as const
const cancellationRequiredKeys = ['date', 'employee', 'source', 'cancellationReason', 'correctiveAction', 'cancelledContract', 'newContract']
function missingFields(kind: ParsedSheet['kind'], mapping: Record<string, string>) {
  if (kind === 'unknown' || kind === 'ignored' || kind === 'shortcut') return []
  if (kind === 'cancellation') return cancellationRequiredKeys.filter(key => !mapping[key])
  const missing = (kind === 'production' ? (mapping.pivot === 'daily' ? ['cs', 'employeeId'] : ['client', 'cs', 'employeeId']) : ['status']).filter(key => !mapping[key])
  if (kind === 'control' && !mapping.contract && !mapping.interim) missing.push('n° de contrat ou n° intérimaire')
  return missing
}
const euroDate = (date: Date | null) => date ? date.toLocaleDateString('fr-FR') : '—'
const baseKey = (path: string) => (path.split(/[\\/]/).pop() || path).toLowerCase()
const displayName = (path: string) => path.split(/[\\/]/).pop() || path
const productionMonth = (item: Production) => item.monthKey || monthKeyOfDate(item.date)
const localDateInput = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}` }
const pct = (value: number) => `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
const emptySourceCounts = () => CANCELLATION_SOURCE_CATEGORIES.reduce((counts, source) => { counts[source] = 0; return counts }, {} as Record<CancellationSourceCategory, number>)
const formatBreakdown = (values: Map<string, number>, limit = 6) => {
  const sorted = [...values].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'))
  if (!sorted.length) return '—'
  const shown = sorted.slice(0, limit).map(([label, count]) => `${label} (${count})`).join(' · ')
  return sorted.length > limit ? `${shown} · +${sorted.length - limit} autre(s)` : shown
}
const topKey = (values: Map<string, number>) => [...values].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'))[0]?.[0] || '—'
const cancellationCollaborator = (item: { employeeId: string; employee: string }) => `${item.employeeId} — ${item.employee}`
const bumpCount = (values: Map<string, number>, key: string) => { values.set(key, (values.get(key) || 0) + 1) }
type CancellationGroup = { total: number; bySource: Record<CancellationSourceCategory, number>; clients: Map<string, number>; reasons: Map<string, number>; replaced: number }
const newCancellationGroup = (): CancellationGroup => ({ total: 0, bySource: emptySourceCounts(), clients: new Map(), reasons: new Map(), replaced: 0 })
const addToCancellationGroup = (group: CancellationGroup, item: Cancellation) => {
  group.total += 1
  group.bySource[item.source] += 1
  if (item.client) bumpCount(group.clients, item.client)
  bumpCount(group.reasons, cancellationReasonLabel(item))
  if (item.hasReplacement) group.replaced += 1
}
const perHundred = (count: number, volume: number) => (count / volume * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })

function Metric({ label, value, note, icon: Icon, tone = '' }: { label: string; value: string; note: string; icon: typeof Gauge; tone?: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}><Icon size={17}/></span></div><strong>{value}</strong><small>{note}</small></article>
}

function SectionHeader({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function cellText(value: React.ReactNode): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map(cellText).join(' ')
  if (value && typeof value === 'object' && 'props' in value) return cellText((value as { props: { children?: React.ReactNode } }).props.children)
  return ''
}

function DataTable({ headers, rows, empty, totalRow }: { headers: string[]; rows: (string | number | React.ReactNode)[][]; empty: string; totalRow?: (string | number | React.ReactNode)[] }) {
  const [search, setSearch] = useState('')
  const [columnFilters, setColumnFilters] = useState<Record<number, string>>({})
  const [sort, setSort] = useState<{ column: number; direction: 'ascending' | 'descending' } | null>(null)
  const visibleRows = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase('fr')
    const filtered = rows.filter(row => {
      if (normalized && !row.some(cell => cellText(cell).toLocaleLowerCase('fr').includes(normalized))) return false
      return Object.entries(columnFilters).every(([index, value]) => !value.trim() || cellText(row[Number(index)]).toLocaleLowerCase('fr').includes(value.trim().toLocaleLowerCase('fr')))
    })
    return sort ? [...filtered].sort((left, right) => {
      const a = cellText(left[sort.column]), b = cellText(right[sort.column])
      const aNumber = Number(a.replace(/\s/g, '').replace(',', '.')), bNumber = Number(b.replace(/\s/g, '').replace(',', '.'))
      const compared = a && b && Number.isFinite(aNumber) && Number.isFinite(bNumber) ? aNumber - bNumber : a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' })
      return sort.direction === 'ascending' ? compared : -compared
    }) : filtered
  }, [rows, search, columnFilters, sort])
  if (!rows.length) return <div className="table-empty"><span className="empty-mark"><Search size={19}/></span><strong>Aucune donnée à afficher</strong><p>{empty}</p></div>
  return <><div className="table-toolbar"><label className="search-box"><Search size={16}/><input aria-label="Rechercher dans le tableau" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Rechercher dans toutes les colonnes…"/></label><span className="table-result-count">{visibleRows.length} / {rows.length} ligne(s)</span></div><div className="table-scroll"><table><thead><tr>{headers.map((header,index)=><th key={`${header}-${index}`} aria-sort={sort?.column===index?sort.direction:'none'}><button className="table-sort" onClick={()=>setSort(current=>current?.column===index?{column:index,direction:current.direction==='ascending'?'descending':'ascending'}:{column:index,direction:'ascending'})}>{header}<ChevronDown size={13}/></button></th>)}</tr><tr className="column-filter-row">{headers.map((header,index)=><th key={`${header}-${index}`}><input aria-label={`Filtrer la colonne ${header}`} value={columnFilters[index]||''} onChange={event=>setColumnFilters(current=>({...current,[index]:event.target.value}))} placeholder="Filtrer…"/></th>)}</tr></thead><tbody>{visibleRows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody>{totalRow&&<tfoot className="table-total-row"><tr>{totalRow.map((cell,j)=><td key={j}>{cell}</td>)}</tr></tfoot>}</table></div></>
}

function statusPill(status: string) { return <span className={`status-pill ${status === 'OK' ? 'is-ok' : status === 'KO' ? 'is-ko' : 'is-pending'}`}><i/>{status}</span> }

type ActionStatus = 'todo' | 'doing' | 'done'
type ActionPriority = 'Haute' | 'Moyenne' | 'Basse'
type TrackedAction = { id: string; title: string; detail: string; status: ActionStatus; priority: ActionPriority; owner: string; team: string; dueDate: string; sourceAlertId?: string }
const numberLabel = (value: number, digits = 0) => value.toLocaleString('fr-FR', { maximumFractionDigits: digits })
const signedPctLabel = (value: number) => `${value > 0 ? '+' : ''}${pct(value)}`
const signedPtsLabel = (value: number) => `${value > 0 ? '+' : ''}${numberLabel(value, 1)} pts`
const signedCountLabel = (value: number) => `${value > 0 ? '+' : ''}${numberLabel(value, 0)}`
const displayDate = (value: string) => value ? value.split('-').reverse().join('/') : ''
const severityLabel = (severity: PilotAlert['severity'] | 'none') => severity === 'critical' ? 'Critique' : severity === 'warning' ? 'À surveiller' : severity === 'positive' ? 'Positif' : 'Info'
const severityPill = (severity: PilotAlert['severity'] | 'none') => <span className={`severity-pill ${severity}`}>{severityLabel(severity)}</span>
const targetStatusPill = (achieved: boolean | null) => achieved === null
  ? <span className="target-status na">Objectif non calculable</span>
  : achieved ? <span className="target-status achieved">Objectif atteint</span> : <span className="target-status missed">Objectif non atteint</span>
const teamNameOf = (teamId: TeamId) => TEAMS.find(team => team.id === teamId)?.label || teamId

export function ReportingDashboard({ sessionExpiresAt }: { sessionExpiresAt?: number } = {}) {
  const [section, setSection] = useState<Section>('Vue d’ensemble')
  const [sheets, setSheets] = useState<ParsedSheet[]>([])
  const [validated, setValidated] = useState(false)
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [employees, setEmployees] = useState<Employee[]>(() => defaultEmployees.map(employee => ({ ...employee })))
  const [aliasesText, setAliasesText] = useState('')
  const [clientFilter, setClientFilter] = useState('Tous les clients')
  const [employeeFilter, setEmployeeFilter] = useState('Tous les collaborateurs')
  const [statusFilter, setStatusFilter] = useState('Tous les statuts')
  const [motifFilter, setMotifFilter] = useState('Tous les motifs')
  const [cancellationSourceFilter, setCancellationSourceFilter] = useState('Toutes les sources')
  const [cancellationMotifFilter, setCancellationMotifFilter] = useState('Tous les motifs d’annulation')
  const [cancellationDetailEmployee, setCancellationDetailEmployee] = useState('Tous les collaborateurs')
  const [periodMode, setPeriodMode] = useState<'all' | 'month' | 'range' | 'compare'>('all')
  const [selectedMonth, setSelectedMonth] = useState('')
  const [rangeStartMonth, setRangeStartMonth] = useState('')
  const [rangeEndMonth, setRangeEndMonth] = useState('')
  const [compareMonths, setCompareMonths] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [exporting, setExporting] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [selectedTeamId, setSelectedTeamId] = useState<TeamId>('equipe-1')
  const [teamReferenceMonth, setTeamReferenceMonth] = useState('')
  const [teamDetailOpen, setTeamDetailOpen] = useState(false)
  const [actions, setActions] = useState<TrackedAction[]>([])
  const [newActionTitle, setNewActionTitle] = useState('')
  const [newActionOwner, setNewActionOwner] = useState('Team Leader')
  const [newActionPriority, setNewActionPriority] = useState<ActionPriority>('Moyenne')
  const [newActionTeam, setNewActionTeam] = useState('Pôle 1')
  const [newActionDue, setNewActionDue] = useState('')
  const productionInput = useRef<HTMLInputElement>(null)
  const retourInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const mobileMenuRef = useRef<HTMLButtonElement>(null)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const profileButtonRef = useRef<HTMLButtonElement>(null)
  const folderHandleRef = useRef<FsDirectoryHandle | null>(null)
  const syncedSourcesRef = useRef<Set<string>>(new Set())
  const [folderName, setFolderName] = useState('')
  const [canPick, setCanPick] = useState(false)

  useEffect(() => {
    setCanPick(canPickFolder())
    void loadSavedFolder().then(handle => { if (handle) { folderHandleRef.current = handle; setFolderName(handle.name) } })
  }, [])

  useEffect(() => {
    if (!profileMenuOpen) return
    const closeOnOutsideClick = (event: MouseEvent) => { if (!profileMenuRef.current?.contains(event.target as Node)) setProfileMenuOpen(false) }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setProfileMenuOpen(false); profileButtonRef.current?.focus() } }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => { document.removeEventListener('mousedown', closeOnOutsideClick); document.removeEventListener('keydown', closeOnEscape) }
  }, [profileMenuOpen])

  const goToSection = (name: Section) => {
    setSection(name); setMobileNavOpen(false); setProfileMenuOpen(false)
    if (window.matchMedia('(max-width: 760px)').matches) mobileMenuRef.current?.focus()
  }

  const handleLogout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    setProfileMenuOpen(false)
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch {}
    window.location.replace('/login')
  }

  useEffect(() => {
    if (!sessionExpiresAt) return
    let redirected = false
    const expire = () => {
      if (redirected) return
      redirected = true
      void fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined).finally(() => window.location.replace('/login?expired=1'))
    }
    const delay = sessionExpiresAt - Date.now()
    if (delay <= 0) { expire(); return }
    const timer = window.setTimeout(expire, Math.min(delay, 2147483647))
    const interval = window.setInterval(() => { if (Date.now() >= sessionExpiresAt) expire() }, 15000)
    return () => { window.clearTimeout(timer); window.clearInterval(interval) }
  }, [sessionExpiresAt])

  const aliases = useMemo(() => Object.fromEntries(aliasesText.split('\n').map(line=>line.split(/[;=]/).map(value=>value.trim())).filter(parts=>parts.length>=2&&parts[0]&&parts[1]).map(([alias,canonical])=>[alias,canonical])), [aliasesText])
  const analysis: Analysis = useMemo(() => buildAnalysis(sheets, employees.filter(item=>item.id.trim()&&item.name.trim()), aliases), [sheets, employees, aliases])
  const decision = useMemo(() => buildDecisionSupport(analysis, employees.filter(item => item.id.trim() && item.name.trim())), [analysis, employees])
  const pilotage = decision.pilotage
  const teamPerformances = decision.teams
  const clients = [...new Set([...analysis.production.map(item=>item.client),...analysis.controls.map(item=>item.client),...analysis.cancellations.map(item=>item.client)])].sort()
  const collaborators = [...new Set([...analysis.production.map(item=>`${item.employeeId} — ${item.employee}`),...analysis.controls.map(item=>`${item.employeeId} — ${item.employee}`),...analysis.cancellations.map(cancellationCollaborator)])].sort()
  const productionMonths = useMemo(() => [...new Set(analysis.productionFiles.flatMap(file => file.months))].sort(), [analysis.productionFiles])
  const availableMonths = useMemo(() => {
    const months = new Set<string>(productionMonths)
    for (const item of analysis.production) if (item.monthKey) months.add(item.monthKey)
    for (const item of analysis.centreProduction) if (item.monthKey) months.add(item.monthKey)
    for (const item of analysis.controls) { const month = monthKeyOfDate(item.date); if (month) months.add(month) }
    for (const item of analysis.cancellations) { const month = cancellationPeriod(item); if (month) months.add(month) }
    return [...months].sort()
  }, [productionMonths, analysis.production, analysis.centreProduction, analysis.controls, analysis.cancellations])
  const activeMonth = availableMonths.includes(selectedMonth) ? selectedMonth : availableMonths[0] || ''
  const activeRangeStart = availableMonths.includes(rangeStartMonth) ? rangeStartMonth : availableMonths[0] || ''
  const activeRangeEnd = availableMonths.includes(rangeEndMonth) ? rangeEndMonth : availableMonths[availableMonths.length - 1] || ''
  const rangeFrom = activeRangeStart <= activeRangeEnd ? activeRangeStart : activeRangeEnd
  const rangeTo = activeRangeStart <= activeRangeEnd ? activeRangeEnd : activeRangeStart
  const activeCompare = compareMonths.filter(month => availableMonths.includes(month))
  const compareEffective = activeCompare.length ? activeCompare : availableMonths
  const compareSet = new Set(compareEffective)
  const selectedMonths = periodMode === 'all'
    ? (productionMonths.length ? productionMonths : availableMonths)
    : periodMode === 'month' ? (activeMonth ? [activeMonth] : [])
    : periodMode === 'range' ? availableMonths.filter(month => month >= rangeFrom && month <= rangeTo)
    : compareEffective
  const displayMonths = periodMode === 'all' ? availableMonths : selectedMonths
  const matchesMonth = (month: string) => {
    if (periodMode === 'all') return true
    if (!month) return false
    if (periodMode === 'month') return month === activeMonth
    if (periodMode === 'range') return month >= rangeFrom && month <= rangeTo
    return compareSet.has(month)
  }
  const toggleCompareMonth = (month: string) => {
    const base = activeCompare.length ? activeCompare : availableMonths
    const next = base.includes(month) ? base.filter(item => item !== month) : [...base, month]
    setCompareMonths(next.length ? next : base)
  }
  const filteredControls = useMemo(() => analysis.controls.filter(item => {
    if (clientFilter !== 'Tous les clients' && item.client !== clientFilter) return false
    if (employeeFilter !== 'Tous les collaborateurs' && `${item.employeeId} — ${item.employee}` !== employeeFilter) return false
    if (statusFilter !== 'Tous les statuts' && item.status !== statusFilter) return false
    if (motifFilter !== 'Tous les motifs' && item.reason !== motifFilter) return false
    return matchesMonth(monthKeyOfDate(item.date))
  }), [analysis.controls, clientFilter, employeeFilter, statusFilter, motifFilter, periodMode, selectedMonth, rangeStartMonth, rangeEndMonth, compareMonths, availableMonths])
  const filteredProduction = useMemo(() => analysis.production.filter(item => (clientFilter === 'Tous les clients' || item.client === clientFilter) && (employeeFilter === 'Tous les collaborateurs' || `${item.employeeId} — ${item.employee}` === employeeFilter) && matchesMonth(productionMonth(item))), [analysis.production, clientFilter, employeeFilter, periodMode, selectedMonth, rangeStartMonth, rangeEndMonth, compareMonths, availableMonths])
  const filteredCentreProduction = useMemo(() => analysis.centreProduction.filter(item => matchesMonth(productionMonth(item))), [analysis.centreProduction, periodMode, selectedMonth, rangeStartMonth, rangeEndMonth, compareMonths, availableMonths])
  const cancellationMotives = [...new Set(analysis.cancellations.map(cancellationReasonLabel))].sort((a, b) => a.localeCompare(b, 'fr'))
  const cancellationBase = useMemo(() => analysis.cancellations.filter(item => {
    if (clientFilter !== 'Tous les clients' && item.client !== clientFilter) return false
    if (employeeFilter !== 'Tous les collaborateurs' && cancellationCollaborator(item) !== employeeFilter) return false
    if (cancellationSourceFilter !== 'Toutes les sources' && item.source !== cancellationSourceFilter) return false
    if (cancellationMotifFilter !== 'Tous les motifs d’annulation' && cancellationReasonLabel(item) !== cancellationMotifFilter) return false
    return true
  }), [analysis.cancellations, clientFilter, employeeFilter, cancellationSourceFilter, cancellationMotifFilter])
  const filteredCancellations = useMemo(() => cancellationBase.filter(item => matchesMonth(cancellationPeriod(item))), [cancellationBase, periodMode, selectedMonth, rangeStartMonth, rangeEndMonth, compareMonths, availableMonths])
  const cancellationEvolutionData = cancellationEvolution(cancellationBase, { mode: periodMode, availableMonths, selectedMonth: activeMonth, rangeFrom, rangeTo, compareMonths: compareEffective })
  const motives = [...new Set(analysis.controls.filter(item=>item.status==='KO'&&item.reason).map(item=>item.reason))].sort()
  const ok = filteredControls.filter(item=>item.status==='OK').length
  const ko = filteredControls.filter(item=>item.status==='KO').length
  const pending = filteredControls.length-ok-ko
  const compliance = ok+ko ? ok/(ok+ko)*100 : 0
  const productionVolume = filteredProduction.reduce((sum,item)=>sum+item.volume,0)
  const centreVolume = filteredCentreProduction.reduce((sum,item)=>sum+item.volume,0)

  const importFiles = async (files: FileList | File[], dropSources?: Set<string>): Promise<ParsedSheet[]> => {
    if (!files.length) return []
    setBusy(true); setProgress(0); setMessage('Lecture locale des classeurs en cours…')
    try {
      const worker = new Worker(new URL('../lib/import.worker.ts', import.meta.url), { type: 'module' })
      const next = await new Promise<ParsedSheet[]>((resolve, reject) => {
        worker.onmessage = event => {
          const result = event.data as { type: 'progress'; progress: number } | { type: 'done'; sheets: ParsedSheet[] } | { type: 'error'; message: string }
          if (result.type === 'progress') setProgress(result.progress)
          if (result.type === 'done') { worker.terminate(); resolve(result.sheets) }
          if (result.type === 'error') { worker.terminate(); reject(new Error(result.message)) }
        }
        worker.onerror = event => { worker.terminate(); reject(new Error(event.message || 'Le traitement local a échoué.')) }
        worker.postMessage(Array.from(files))
      })
      const importedSources = new Set(next.map(sheet=>sheet.source))
      const skipIncomingSources = new Set<string>()
      const replaceWholeSources = new Set<string>()
      const replaceMonthsBySource = new Map<string, Set<string>>()
      const existingProduction = sheets.filter(sheet => sheet.kind === 'production' && !importedSources.has(sheet.source) && !(dropSources && dropSources.has(sheet.source)))
      const nextProduction = next.filter(sheet => sheet.kind === 'production')
      const existingByHash = new Map<string, string[]>()
      for (const sheet of existingProduction) if (sheet.fileHash) {
        const list = existingByHash.get(sheet.fileHash) || []
        if (!list.includes(sheet.source)) list.push(sheet.source)
        existingByHash.set(sheet.fileHash, list)
      }
      const existingMonthsBySource = new Map<string, Set<string>>()
      for (const sheet of existingProduction) {
        const months = existingMonthsBySource.get(sheet.source) || new Set<string>()
        for (const month of sheetMonths(sheet)) months.add(month)
        existingMonthsBySource.set(sheet.source, months)
      }
      const nextHashBySource = new Map<string, string>()
      const nextMonthsBySource = new Map<string, Set<string>>()
      for (const sheet of nextProduction) {
        if (sheet.fileHash) nextHashBySource.set(sheet.source, sheet.fileHash)
        const months = nextMonthsBySource.get(sheet.source) || new Set<string>()
        for (const month of sheetMonths(sheet)) months.add(month)
        nextMonthsBySource.set(sheet.source, months)
      }
      const batchByHash = new Map<string, string>()
      const batchMonths = new Map<string, Set<string>>()
      for (const [source, months] of nextMonthsBySource) {
        const hash = nextHashBySource.get(source)
        let ignored = false
        const batchTwin = hash ? batchByHash.get(hash) : undefined
        if (batchTwin && batchTwin !== source) {
          const ignore = window.confirm(`Le fichier « ${displayName(source)} » est identique à « ${displayName(batchTwin)} » sélectionné dans la même importation.\n\nOK : ignorer ce doublon.\nAnnuler : l’importer quand même.`)
          if (ignore) { skipIncomingSources.add(source); ignored = true }
        }
        if (!ignored && months.size) {
          const sharedWithBatch = [...batchMonths].filter(([, otherMonths]) => [...months].some(month => otherMonths.has(month)))
          if (sharedWithBatch.length) {
            const shared = [...new Set(sharedWithBatch.flatMap(([, otherMonths]) => [...months].filter(month => otherMonths.has(month))))].sort()
            const names = sharedWithBatch.map(([other]) => `« ${displayName(other)} »`).join(', ')
            const ignore = window.confirm(`Le mois ${shared.map(formatMonthLabel).join(', ')} est déjà couvert dans cette importation par ${names}.\n\nOK : ignorer « ${displayName(source)} ».\nAnnuler : l’importer quand même (le doublon sera signalé).`)
            if (ignore) { skipIncomingSources.add(source); ignored = true }
          }
        }
        if (!ignored) {
          const identical = hash ? (existingByHash.get(hash) || []).filter(other => other !== source) : []
          if (identical.length) {
            const replace = window.confirm(`Le fichier « ${displayName(source)} » est identique à « ${displayName(identical[0])} » déjà importé (même contenu).\n\nOK : remplacer l’ancien fichier.\nAnnuler : ignorer le nouveau fichier.`)
            if (replace) identical.forEach(other => replaceWholeSources.add(other))
            else { skipIncomingSources.add(source); ignored = true }
          }
        }
        if (!ignored && months.size) {
          const conflicts: { other: string; months: string[] }[] = []
          for (const [other, otherMonths] of existingMonthsBySource) {
            const shared = [...months].filter(month => otherMonths.has(month))
            if (shared.length) conflicts.push({ other, months: shared })
          }
          if (conflicts.length) {
            const sharedMonths = [...new Set(conflicts.flatMap(conflict => conflict.months))].sort()
            const names = conflicts.map(conflict => `« ${displayName(conflict.other)} »`).join(', ')
            const replace = window.confirm(`Le mois ${sharedMonths.map(formatMonthLabel).join(', ')} est déjà importé dans ${names}.\n\nOK : remplacer les lignes de ce mois par « ${displayName(source)} ».\nAnnuler : conserver les deux fichiers (le doublon sera signalé dans les anomalies).`)
            if (replace) for (const conflict of conflicts) {
              const target = replaceMonthsBySource.get(conflict.other) || new Set<string>()
              conflict.months.forEach(month => target.add(month))
              replaceMonthsBySource.set(conflict.other, target)
            }
          }
        }
        if (ignored) continue
        if (hash) batchByHash.set(hash, source)
        if (months.size) batchMonths.set(source, new Set(months))
      }
      const importedFiles = new Set(next.filter(sheet=>sheet.kind==='production'||sheet.kind==='control'||sheet.kind==='cancellation').map(sheet=>baseKey(sheet.source)))
      setValidated(false)
      const keptSheets = sheets.filter(sheet=>!importedSources.has(sheet.source)&&!(dropSources&&dropSources.has(sheet.source))&&!(sheet.kind==='shortcut'&&importedFiles.has(baseKey(sheet.targetName||sheet.source)))).filter(sheet => !replaceWholeSources.has(sheet.source)).flatMap(sheet => {
        const monthsToRemove = sheet.kind === 'production' ? replaceMonthsBySource.get(sheet.source) : undefined
        if (!monthsToRemove || !monthsToRemove.size) return [sheet]
        const records = sheet.records.filter(record => !monthsToRemove.has(recordPeriod(record, sheet.mapping)))
        if (sheet.records.length && !records.length) return []
        return [{ ...sheet, records }]
      })
      const importedNext = next.filter(sheet => !skipIncomingSources.has(sheet.source))
      const updatedSheets = [...keptSheets, ...importedNext]
      setSheets(updatedSheets)
      setMessage(`${importedNext.filter(sheet=>sheet.kind==='control').length} feuille(s) retour analysée(s) • ${importedNext.filter(sheet=>sheet.kind==='production').length} feuille(s) production • ${importedNext.filter(sheet=>sheet.kind==='cancellation').length} feuille(s) annulation • ${importedNext.filter(sheet=>sheet.kind==='shortcut').length} raccourci(s) OneDrive • ${importedNext.filter(sheet=>sheet.kind==='ignored').length} feuille(s) ignorée(s)${skipIncomingSources.size?` • ${skipIncomingSources.size} fichier(s) ignoré(s) comme doublon`:''}`)
      if (!next.length) setMessage('Aucun fichier Excel reconnu. Choisissez des fichiers .xlsx, .xls, .xlsm, .csv ou .zip.')
      return importedNext
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Une erreur est survenue pendant la lecture.'); return [] }
    finally { setBusy(false) }
  }

  const readSyncedFolder = async (handle: FsDirectoryHandle) => {
    try {
      const permission = await handle.queryPermission({ mode: 'read' })
      const granted = permission === 'granted' || await handle.requestPermission({ mode: 'read' }) === 'granted'
      if (!granted) { setMessage('Accès au dossier refusé. Cliquez à nouveau sur le bouton pour autoriser la lecture.'); return }
      setBusy(true); setProgress(0); setMessage(`Lecture du dossier synchronisé « ${handle.name} »…`)
      const files = await collectFolderFiles(handle)
      if (!files.length) { setBusy(false); setMessage('Aucun fichier Excel, CSV ou raccourci .url trouvé dans ce dossier.'); return }
      const imported = await importFiles(files, syncedSourcesRef.current)
      syncedSourcesRef.current = new Set(imported.map(sheet => sheet.source))
    } catch (error) {
      setBusy(false)
      if ((error as { name?: string })?.name !== 'AbortError') setMessage(error instanceof Error ? error.message : 'Lecture du dossier impossible.')
    }
  }
  const chooseSyncedFolder = async () => {
    if (!canPickFolder()) { setMessage('Accès direct au dossier non pris en charge par ce navigateur. Utilisez « Importer un dossier ou ZIP » (Chrome ou Edge recommandé).'); return }
    try {
      const handle = await pickFolder()
      if (!handle) return
      folderHandleRef.current = handle
      setFolderName(handle.name)
      await saveFolder(handle)
      await readSyncedFolder(handle)
    } catch (error) {
      if ((error as { name?: string })?.name !== 'AbortError') setMessage(error instanceof Error ? error.message : 'Impossible d’ouvrir le dossier sélectionné.')
    }
  }
  const folderActions = () => <>
    {canPick && <button className="button-secondary" onClick={()=>void chooseSyncedFolder()}><FolderOpen size={15}/>{folderName?'Changer de dossier OneDrive':'Importer le dossier OneDrive synchronisé'}</button>}
    {folderName && <button className="button-secondary" onClick={()=>{const handle=folderHandleRef.current; if(handle) void readSyncedFolder(handle)}}><RefreshCw size={15}/>Réanalyser « {folderName} »</button>}
  </>

  const removeSheet = (index: number) => {
    setValidated(false)
    setSheets(sheets.filter((_,i)=>i!==index))
  }
  const removeProductionFile = (source: string) => {
    setValidated(false)
    setSheets(current => current.filter(sheet => sheet.source !== source || sheet.kind !== 'production'))
    setMessage(`Fichier de production retiré : ${displayName(source)}`)
  }
  const resetProductionFiles = () => {
    if (!analysis.productionFiles.length) return
    if (!window.confirm('Retirer tous les fichiers de production importés ? Les fichiers RETOUR seront conservés.')) return
    setValidated(false)
    setSheets(current => {
      const sources = new Set(current.filter(sheet => sheet.kind === 'production').map(sheet => sheet.source))
      return current.filter(sheet => !sources.has(sheet.source) || sheet.kind !== 'production')
    })
    setPeriodMode('all'); setSelectedMonth(''); setRangeStartMonth(''); setRangeEndMonth(''); setCompareMonths([])
    setMessage('Fichiers de production réinitialisés. Les fichiers RETOUR sont conservés.')
  }
  const removeReturnFile = (source: string) => {
    setValidated(false)
    setSheets(current => current.filter(sheet => sheet.source !== source || sheet.kind === 'production'))
    setMessage(`Fichier RETOUR retiré : ${displayName(source)}`)
  }
  const resetReturnFiles = () => {
    if (!analysis.cancellationFiles.length) return
    if (!window.confirm('Retirer tous les fichiers RETOUR importés ? Les fichiers de production seront conservés.')) return
    setValidated(false)
    const returnSources = new Set(analysis.cancellationFiles.map(file => file.source))
    setSheets(current => current.filter(sheet => !returnSources.has(sheet.source) || sheet.kind === 'production'))
    setMessage('Fichiers RETOUR réinitialisés. Les fichiers de production sont conservés.')
  }
  const reset = () => { setSheets([]); setValidated(false); setEmployees(defaultEmployees.map(employee => ({ ...employee }))); setAliasesText(''); setClientFilter('Tous les clients'); setEmployeeFilter('Tous les collaborateurs'); setStatusFilter('Tous les statuts'); setMotifFilter('Tous les motifs'); setCancellationSourceFilter('Toutes les sources'); setCancellationMotifFilter('Tous les motifs d’annulation'); setCancellationDetailEmployee('Tous les collaborateurs'); setPeriodMode('all'); setSelectedMonth(''); setRangeStartMonth(''); setRangeEndMonth(''); setCompareMonths([]); setSelectedTeamId('equipe-1'); setTeamReferenceMonth(''); setTeamDetailOpen(false); setActions([]); setNewActionTitle(''); setNewActionOwner('Team Leader'); setNewActionPriority('Moyenne'); setNewActionTeam('Pôle 1'); setNewActionDue(''); folderHandleRef.current=null; syncedSourcesRef.current=new Set(); setFolderName(''); void clearSavedFolder(); setMessage('Session réinitialisée. Les fichiers n’ont jamais quitté votre navigateur.') }
  const updateEmployee = (index: number, key: keyof Employee, value: string) => { setValidated(false); setEmployees(current=>current.map((employee,i)=>i===index?{...employee,[key]:value}:employee)) }
  const updateMapping = (sheetIndex: number, field: string, column: string) => { setValidated(false); setSheets(current=>current.map((sheet,i)=>{ if(i!==sheetIndex)return sheet; const mapping={...sheet.mapping,[field]:column}; return {...sheet,mapping,missing:missingFields(sheet.kind,mapping)} })) }
  const updateKind = (sheetIndex: number, kind: ParsedSheet['kind']) => { setValidated(false); setSheets(current=>current.map((sheet,i)=>i===sheetIndex?{...sheet,kind,missing:missingFields(kind,sheet.mapping)}:sheet)) }
  const updateAliases = (value: string) => { setValidated(false); setAliasesText(value) }
  const filteredIssues = analysis.issues
  const distinctReturnFiles = new Set(sheets.filter(sheet=>sheet.kind==='control'||sheet.kind==='cancellation').map(sheet=>sheet.source)).size
  const shortcutSheets = sheets.filter(sheet=>sheet.kind==='shortcut')
  const recognizedFiles = new Set(sheets.filter(sheet=>sheet.kind==='production'||sheet.kind==='control'||sheet.kind==='cancellation').map(sheet=>sheet.source)).size
  const anomalyFiles = new Set([...sheets.filter(sheet=>sheet.kind==='unknown').map(sheet=>sheet.source),...analysis.issues.map(issue=>issue.source)]).size
  const productionFileCount = analysis.productionFiles.length
  const productionScopeLabel = productionFileCount ? `${productionFileCount} fichier(s) production${productionMonths.length ? ` · ${formatPeriodRange(productionMonths)}` : ''}` : 'Aucune donnée importée'
  const dateRange = [...filteredControls.map(item=>item.date),...filteredProduction.map(item=>item.date)].filter(Boolean) as Date[]
  let rangeMin = Infinity, rangeMax = -Infinity
  for (const date of dateRange) { rangeMin = Math.min(rangeMin, date.getTime()); rangeMax = Math.max(rangeMax, date.getTime()) }
  const rangeLabel = dateRange.length ? `${new Date(rangeMin).toLocaleDateString('fr-FR')} – ${new Date(rangeMax).toLocaleDateString('fr-FR')}` : filteredControls.length || filteredProduction.length ? 'Dates non renseignées' : 'Aucune date dans les filtres'
  const periodLabel = periodMode === 'all'
    ? (productionMonths.length ? formatPeriodRange(productionMonths) : rangeLabel)
    : periodMode === 'month' ? (activeMonth ? formatMonthLabel(activeMonth) : 'Aucun mois sélectionné')
    : periodMode === 'range' ? (rangeFrom && rangeTo ? `${formatMonthLabel(rangeFrom)} – ${formatMonthLabel(rangeTo)}` : 'Période personnalisée')
    : selectedMonths.length ? `Comparaison : ${selectedMonths.map(formatMonthLabel).join(', ')}` : 'Aucun mois sélectionné'
  const download = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const worker = new Worker(new URL('../lib/export.worker.ts', import.meta.url), { type: 'module' })
      const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        worker.onmessage = event => {
          const result = event.data as { type: 'done'; buffer: ArrayBuffer } | { type: 'error'; message: string }
          worker.terminate()
          result.type === 'done' ? resolve(result.buffer) : reject(new Error(result.message))
        }
        worker.onerror = event => { worker.terminate(); reject(new Error(event.message || 'La génération Excel a échoué.')) }
        worker.postMessage({ type: 'export', data: { production: filteredProduction, controls: filteredControls, issues: filteredIssues, periodLabel, centreVolume, centreProduction: filteredCentreProduction, cancellations: filteredCancellations, cancellationFiles: analysis.cancellationFiles, cancellationEvolution: cancellationEvolutionData, teams: teamPerformances, pilotage, actions } })
      })
      const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const link = document.createElement('a')
      link.href = url; link.download = `reporting-conformite-pole1-${localDateInput()}.xlsx`; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      setMessage('Le classeur Excel filtré a été généré dans votre navigateur.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Impossible de générer le classeur Excel.') }
    finally { setExporting(false) }
  }

  const productionFilesPanel = () => {
    const files = analysis.productionFiles
    if (!files.length) return null
    return <section className="production-files-panel">
      <div className="production-files-head">
        <div className="validation-card-title"><FileSpreadsheet size={17}/><strong>Fichiers de production ({files.length})</strong>{productionMonths.length > 0 && <span className="production-period-badge"><CalendarDays size={13}/>{formatPeriodRange(productionMonths)}</span>}</div>
        <div className="production-files-actions">
          <button className="button-secondary" onClick={()=>productionInput.current?.click()}><Plus size={15}/>Ajouter des fichiers de production</button>
          <button className="button-secondary" onClick={resetProductionFiles}><RefreshCw size={15}/>Réinitialiser la production</button>
        </div>
      </div>
      <div className="production-file-list">
        {files.map(file => <div className="production-file-row" key={file.source}>
          <span className="production-file-icon"><FileSpreadsheet size={16}/></span>
          <span className="production-file-main"><b>{displayName(file.source)}</b><small>{file.detail}{file.rows ? ` • ${file.rows.toLocaleString('fr-FR')} ligne(s) Pôle 1 • ${file.volume.toLocaleString('fr-FR')} volume(s)` : ''}</small></span>
          <span className="production-file-month"><CalendarDays size={13}/>{file.months.length ? file.months.map(formatMonthShort).join(', ') : file.filenamePeriod ? formatMonthShort(file.filenamePeriod) : '—'}</span>
          <span className={`production-file-status ${file.status === 'Analysé' ? 'is-ok' : file.status === 'Doublon' || file.status === 'Incohérence' ? 'is-warn' : 'is-error'}`}>{file.status}</span>
          <button className="icon-button" aria-label={`Retirer le fichier de production ${displayName(file.source)}`} onClick={()=>removeProductionFile(file.source)}><X size={15}/></button>
        </div>)}
      </div>
    </section>
  }

  const retourFilesPanel = () => {
    const controlCounts = new Map<string, number>()
    for (const item of analysis.controls) controlCounts.set(item.source, (controlCounts.get(item.source) || 0) + 1)
    const cancelCounts = new Map<string, number>()
    for (const item of analysis.cancellations) cancelCounts.set(item.file, (cancelCounts.get(item.file) || 0) + 1)
    const files = analysis.cancellationFiles.map(file => {
      const controlRows = controlCounts.get(file.source) || 0
      const cancelRows = cancelCounts.get(file.source) || 0
      const sheetTotal = sheets.filter(sheet => sheet.source === file.source && (sheet.kind === 'control' || sheet.kind === 'cancellation')).length
      const status = controlRows > 0 || cancelRows > 0 ? 'Analysé' : file.status
      return { ...file, controlRows, cancelRows, sheetTotal, displayStatus: status }
    })
    const statusClass = (status: string) => status === 'Analysé' || status === 'Exploitée' ? 'is-ok' : status === 'Aucune feuille Annulation' || status === 'Vide' ? 'is-warn' : 'is-error'
    return <section className="production-files-panel retour-files-panel">
      <div className="production-files-head">
        <div className="validation-card-title"><FileSpreadsheet size={17}/><strong>Fichiers RETOUR ({files.length})</strong>{files.length > 0 && <span className="production-period-badge retour-badge"><ClipboardCheck size={13}/>{files.reduce((sum, file) => sum + file.sheetTotal, 0)} feuille(s) RETOUR</span>}</div>
        <div className="production-files-actions">
          <button className="button-secondary" onClick={()=>retourInput.current?.click()}><Plus size={15}/>Ajouter des fichiers RETOUR</button>
          <button className="button-secondary" onClick={resetReturnFiles} disabled={!files.length}><RefreshCw size={15}/>Réinitialiser les RETOUR</button>
        </div>
      </div>
      {files.length ? <div className="production-file-list">
        {files.map(file => <div className="production-file-row retour-file-row" key={file.source}>
          <span className="production-file-icon retour-file-icon"><FileSpreadsheet size={16}/></span>
          <span className="production-file-main"><b>{displayName(file.source)}</b><small>{file.controlRows.toLocaleString('fr-FR')} contrôle(s) RETOUR retenu(s) • {file.detail}</small></span>
          <span className="production-file-month"><ClipboardCheck size={13}/>{file.sheetTotal} feuille(s)</span>
          <span className={`production-file-status ${statusClass(file.displayStatus)}`}>{file.displayStatus}</span>
          <button className="icon-button" aria-label={`Retirer le fichier RETOUR ${displayName(file.source)}`} onClick={()=>removeReturnFile(file.source)}><X size={15}/></button>
        </div>)}
      </div> : <div className="production-file-empty">Aucun fichier RETOUR importé pour le moment. Ajoutez un ou plusieurs fichiers RETOUR, un dossier ou une archive ZIP.</div>}
    </section>
  }

  const periodFilterControls = () => <>
    <select aria-label="Période" value={periodMode} onChange={event=>{const mode=event.target.value as typeof periodMode; setPeriodMode(mode); if(mode==='compare'&&!compareMonths.length) setCompareMonths(availableMonths)}}><option value="all">Toute la période importée</option><option value="month">Un mois spécifique</option><option value="range">Période personnalisée</option><option value="compare">Comparaison entre plusieurs mois</option></select>
    {periodMode==='month'&&<select aria-label="Mois spécifique" value={activeMonth} onChange={event=>setSelectedMonth(event.target.value)} disabled={!availableMonths.length}>{availableMonths.length?availableMonths.map(month=><option key={month} value={month}>{formatMonthLabel(month)}</option>):<option value="">Aucun mois disponible</option>}</select>}
    {periodMode==='range'&&<><select aria-label="Mois de début" value={activeRangeStart} onChange={event=>setRangeStartMonth(event.target.value)} disabled={!availableMonths.length}>{availableMonths.map(month=><option key={month} value={month}>{formatMonthLabel(month)}</option>)}</select><span className="range-separator">au</span><select aria-label="Mois de fin" value={activeRangeEnd} onChange={event=>setRangeEndMonth(event.target.value)} disabled={!availableMonths.length}>{availableMonths.map(month=><option key={month} value={month}>{formatMonthLabel(month)}</option>)}</select></>}
    {periodMode==='compare'&&<div className="compare-months" role="group" aria-label="Mois à comparer">{availableMonths.map(month=>{const active=compareSet.has(month);return <button key={month} type="button" className={`compare-month ${active?'active':''}`} aria-pressed={active} onClick={()=>toggleCompareMonth(month)}>{formatMonthLabel(month)}</button>})}</div>}
  </>

  const addActionFromAlert = (alert: PilotAlert) => {
    const existing = actions.find(action => action.sourceAlertId === alert.id && action.status !== 'done')
    if (existing) { setMessage(`Cette alerte est déjà suivie : ${existing.title}`); return }
    const priority: ActionPriority = alert.severity === 'critical' ? 'Haute' : alert.severity === 'warning' ? 'Moyenne' : 'Basse'
    const team = alert.teamIds.length ? teamNameOf(alert.teamIds[0]) : 'Pôle 1'
    const action: TrackedAction = { id: `action-${Date.now()}-${actions.length}`, title: alert.title, detail: alert.recommendation, status: 'todo', priority, owner: alert.employeeName || 'Team Leader', team, dueDate: '', sourceAlertId: alert.id }
    setActions(current => [...current, action])
    setMessage(`Action ajoutée au suivi : ${alert.title}`)
  }
  const addManualAction = () => {
    if (!newActionTitle.trim()) { setMessage('Renseignez l’intitulé de l’action à ajouter.'); return }
    const action: TrackedAction = { id: `action-${Date.now()}-${actions.length}`, title: newActionTitle.trim(), detail: '', status: 'todo', priority: newActionPriority, owner: newActionOwner, team: newActionTeam, dueDate: newActionDue }
    setActions(current => [...current, action])
    setNewActionTitle(''); setNewActionDue('')
    setMessage('Action ajoutée au suivi.')
  }
  const moveAction = (id: string, status: ActionStatus) => setActions(current => current.map(action => action.id === id ? { ...action, status } : action))
  const removeAction = (id: string) => setActions(current => current.filter(action => action.id !== id))

  const alertCard = (alert: PilotAlert) => {
    const followed = actions.some(action => action.sourceAlertId === alert.id && action.status !== 'done')
    const context = [...new Set(alert.teamIds.map(teamNameOf)), alert.employeeName || '', alert.client || ''].filter(Boolean).join(' · ')
    return <article className={`alert-card ${alert.severity}`} key={alert.id}>
      <div className="alert-card-top"><span className={`severity-pill ${alert.severity}`}>{severityLabel(alert.severity)}</span><span className="alert-category">{alert.category}</span>{context && <span className="alert-context">{context}</span>}</div>
      <h3>{alert.title}</h3>
      <p className="alert-detail">{alert.detail}</p>
      <p className="alert-recommendation"><b>Action recommandée :</b> {alert.recommendation}</p>
      <div className="alert-card-actions">
        <button className="text-action" onClick={() => addActionFromAlert(alert)} disabled={followed}>{followed ? 'Déjà dans le suivi' : 'Créer une action'}</button>
        {alert.teamIds.length > 0 && <button className="text-action" onClick={() => { setSelectedTeamId(alert.teamIds[0]); setTeamReferenceMonth(''); setTeamDetailOpen(false); setSection('Équipes & Performance') }}>Voir l’équipe concernée</button>}
      </div>
    </article>
  }

  const renderValidation = () => <>
    <SectionHeader eyebrow="ÉTAPE 3 SUR 4 · CONTRÔLE AVANT CALCUL" title="Valider l’analyse" subtitle="Vérifiez les fichiers, les collaborateurs et les associations de colonnes avant d’afficher le reporting." action={<button className="button-primary" onClick={()=>{setValidated(true);setSection('Vue d’ensemble')}} disabled={!recognizedFiles}><Check size={16}/>Valider et afficher le reporting</button>}/>
    <div className="validation-upload-actions"><button className="button-secondary" onClick={()=>productionInput.current?.click()}><Plus size={15}/>Ajouter production</button><button className="button-secondary" onClick={()=>retourInput.current?.click()}><Plus size={15}/>Ajouter des RETOUR</button><button className="button-secondary" onClick={()=>folderInput.current?.click()}><FolderOpen size={15}/>Importer un dossier ou ZIP</button>{folderActions()}</div>
    {productionFilesPanel()}
    {retourFilesPanel()}
    <div className="validation-grid"><article className="validation-card"><div className="validation-card-title"><FileSpreadsheet size={17}/><strong>Fichiers de cette session</strong></div><div className="validation-stats"><span><b>{sheets.length}</b><small>feuilles détectées</small></span><span><b>{distinctReturnFiles}</b><small>fichiers RETOUR</small></span><span><b>{shortcutSheets.length}</b><small>raccourci(s) OneDrive</small></span><span><b>{recognizedFiles}</b><small>fichiers analysables</small></span><span><b>{anomalyFiles}</b><small>avec anomalies</small></span></div><button className="text-action" onClick={()=>setSection('Paramètres')}>Vérifier les colonnes et retirer des fichiers <ChevronDown size={14}/></button></article><article className="validation-card"><div className="validation-card-title"><UsersRound size={17}/><strong>Filtre de périmètre Pôle 1</strong></div><p>La production ne retient que les lignes dont le CS est exactement « CENTRE DE GESTION CONTRATS », dont le matricule est présent dans votre liste et dont le client appartient à la liste des clients Pôle 1.</p><div className="validation-checks"><span><i className={sheets.some(sheet=>sheet.kind==='production')?'check-good':'check-warn'}>{sheets.some(sheet=>sheet.kind==='production')?'✓':'!'}</i>{sheets.some(sheet=>sheet.kind==='production')?'Fichier de production détecté':'Fichier de production manquant'}</span><span><i className={employees.some(item=>item.id.trim()&&item.name.trim())?'check-good':'check-warn'}>{employees.some(item=>item.id.trim()&&item.name.trim())?'✓':'!'}</i>{employees.filter(item=>item.id.trim()&&item.name.trim()).length} collaborateur(s) configuré(s) sur 12</span><span><i className={sheets.some(sheet=>sheet.kind==='cancellation')?'check-good':'check-warn'}>{sheets.some(sheet=>sheet.kind==='cancellation')?'✓':'!'}</i>{sheets.filter(sheet=>sheet.kind==='cancellation').length} feuille(s) Annulation détectée(s) • optionnel, non bloquant</span><span><i className={productionVolume?'check-good':'check-warn'}>{productionVolume?'✓':'!'}</i>{productionVolume.toLocaleString('fr-FR')} volume(s) Pôle 1 retenu(s) • {centreVolume.toLocaleString('fr-FR')} volume(s) Centre de Gestion Contrats • {productionMonths.length} mois détecté(s)</span></div><button className="text-action" onClick={()=>setSection('Paramètres')}>Configurer la liste des collaborateurs <ChevronDown size={14}/></button></article></div>
    {shortcutSheets.length>0&&<section className="validation-issues shortcut-panel"><div className="validation-card-title"><CloudUpload size={17}/><strong>Raccourcis OneDrive à charger</strong><span className="issue-count">{shortcutSheets.length}</span></div><p className="shortcut-help">Ces fichiers <b>.url</b> sont des raccourcis vers des classeurs OneDrive/SharePoint : le navigateur ne peut pas lire leur contenu directement. Cliquez sur <b>Télécharger le classeur</b> (connectez-vous à OneDrive si demandé), puis ajoutez le fichier téléchargé avec « Ajouter des RETOUR » : il remplacera automatiquement le raccourci. Vous pouvez aussi importer le dossier OneDrive synchronisé : pour 50 fichiers ou plus, synchronisez le dossier partagé dans OneDrive, puis cliquez sur « Importer le dossier OneDrive synchronisé » ; les analyses suivantes se relancent en un clic avec « Réanalyser ».</p><div className="issue-list">{shortcutSheets.map(sheet=><div className="issue-row" key={sheet.source}><span className="issue-marker">!</span><span><b>{sheet.targetName||sheet.source}</b><small>{sheet.source}</small></span><span className="shortcut-actions">{sheet.originalLink&&<a className="shortcut-link" href={sheet.originalLink} target="_blank" rel="noreferrer">Ouvrir le lien</a>}{sheet.link&&<a className="shortcut-link primary" href={sheet.link} target="_blank" rel="noreferrer"><ArrowDownToLine size={13}/>Télécharger le classeur</a>}</span></div>)}</div></section>}
    <section className="validation-issues"><div className="validation-card-title"><AlertCircle size={17}/><strong>À vérifier avant validation</strong><span className="issue-count">{analysis.issues.length}</span></div>{analysis.issues.length?<div className="issue-list">{analysis.issues.slice(0,12).map((issue,index)=><div className="issue-row" key={`${issue.source}-${issue.row}-${index}`}><span className="issue-marker">!</span><span><b>{issue.type}</b><small>{issue.source}{issue.row?` · ligne ${issue.row}`:''} — {issue.detail}</small></span></div>)}</div>:<p className="all-clear"><BadgeCheck size={17}/>Aucune anomalie détectée sur les fichiers analysés.</p>}{analysis.issues.length>12&&<button className="text-action" onClick={()=>setSection('Anomalies')}>Afficher toutes les anomalies <ChevronDown size={14}/></button>}</section>
    <div className="validation-footnote"><ShieldCheck size={16}/>La validation ne téléverse aucun fichier. Les données restent en mémoire dans cet onglet uniquement.</div>
  </>

  const renderOverview = () => <>
    <SectionHeader eyebrow="PILOTAGE • PÔLE 1 · ISLAND ESCAPE" title="Vue d’ensemble" subtitle="Suivez votre production et la conformité des contrôles, sans mélanger les deux." action={<button className="button-primary" onClick={download} disabled={!recognizedFiles||exporting}>{exporting?<LoaderCircle className="spin" size={16}/>:<ArrowDownToLine size={16}/>} {exporting?'Génération Excel…':'Télécharger le reporting Excel'}</button>}/>
    <div className="filter-bar"><span className="filter-label"><SlidersHorizontal size={15}/> Filtres</span>{periodFilterControls()}<select aria-label="Client" value={clientFilter} onChange={event=>setClientFilter(event.target.value)}><option>Tous les clients</option>{clients.map(item=><option key={item}>{item}</option>)}</select><select aria-label="Collaborateur" value={employeeFilter} onChange={event=>setEmployeeFilter(event.target.value)}><option>Tous les collaborateurs</option>{collaborators.map(item=><option key={item}>{item}</option>)}</select><select aria-label="Statut" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option>Tous les statuts</option><option>OK</option><option>KO</option><option>À statuer</option></select><select aria-label="Motif du KO" value={motifFilter} onChange={event=>setMotifFilter(event.target.value)}><option>Tous les motifs</option>{motives.map(item=><option key={item}>{item}</option>)}</select><span className="period-note"><CalendarDays size={14}/>{periodLabel}</span><span className="filter-scope">Statut et motif filtrent les contrôles ; production, contrôles et volumétrie Centre sont filtrés par période, client et collaborateur.</span></div>
    <div className="metric-grid"><Metric label="Volumétrie Centre de Gestion" value={centreVolume.toLocaleString('fr-FR')} note="Tout le CS CENTRE DE GESTION CONTRATS (période filtrée)" icon={Gauge}/><Metric label="Production Pôle 1" value={productionVolume.toLocaleString('fr-FR')} note="Collaborateurs Pôle 1 et filtres actifs" icon={BriefcaseBusiness}/><Metric label="Contrats contrôlés" value={filteredControls.length.toLocaleString('fr-FR')} note="Contrôles analysés uniquement" icon={ClipboardCheck}/><Metric label="Conformes" value={ok.toLocaleString('fr-FR')} note="Statut OK" icon={CheckCircle2} tone="sage"/><Metric label="Non conformes" value={ko.toLocaleString('fr-FR')} note="Statut KO" icon={AlertCircle} tone="rose"/><Metric label="À statuer" value={pending.toLocaleString('fr-FR')} note="Exclus des taux" icon={CircleHelp} tone="sand"/><Metric label="Taux de conformité" value={pct(compliance)} note={`${ok} OK / ${ok+ko} statuts évalués`} icon={ShieldCheck} tone="sage"/><Metric label="Taux de KO" value={pct(ok+ko?ko/(ok+ko)*100:0)} note="KO / statuts évalués" icon={Gauge} tone="rose"/></div>
    {!sheets.length ? <ImportEmpty onProduction={()=>productionInput.current?.click()} onReturns={()=>retourInput.current?.click()} onFolder={()=>folderInput.current?.click()}/> : <div className="chart-grid"><ChartCard title="Statut des contrôles" subtitle="Répartition du périmètre filtré"><StatusChart controls={filteredControls}/></ChartCard><ChartCard title="Évolution et conformité" subtitle="Volume contrôlé et taux de conformité par jour"><TrendChart controls={filteredControls}/></ChartCard><ChartCard title="Production dans le temps" subtitle="Volume Pôle 1 par jour sur la période filtrée"><ProductionTrendChart production={filteredProduction}/></ChartCard><ChartCard title="Motifs de non-conformité" subtitle="Motifs KO les plus fréquents"><ReasonsChart controls={filteredControls}/></ChartCard><ChartCard title="Évolution des motifs KO" subtitle="Fréquence mensuelle des motifs"><ReasonTrendChart controls={filteredControls}/></ChartCard><ChartCard title="KO par client" subtitle="Clients avec au moins un KO"><ClientChart controls={filteredControls}/></ChartCard><ChartCard title="Conformité par client" subtitle="Taux parmi les contrôles évalués"><ClientComplianceChart controls={filteredControls}/></ChartCard><ChartCard title="KO par collaborateur" subtitle="Matricules Pôle 1 uniquement"><EmployeeKoChart controls={filteredControls}/></ChartCard><ChartCard title="Conformité par collaborateur" subtitle="Taux parmi les contrôles évalués"><EmployeeComplianceChart controls={filteredControls}/></ChartCard></div>}
    <div className="privacy-note"><ShieldCheck size={17}/><span><strong>Confidentialité par conception</strong> — les fichiers sont traités dans ce navigateur, sans téléversement ni conservation après fermeture.</span><button onClick={()=>{if(window.confirm('Effacer les fichiers, collaborateurs, alias et filtres de cette session ?'))reset()}}>Réinitialiser la session</button></div>
  </>

  const renderClients = () => {
    const groups=new Map<string,{production:number;controls:number;ok:number;ko:number;pending:number}>()
    for(const item of filteredProduction){const group=groups.get(item.client)??{production:0,controls:0,ok:0,ko:0,pending:0};group.production+=item.volume;groups.set(item.client,group)}
    for(const item of filteredControls){const group=groups.get(item.client)??{production:0,controls:0,ok:0,ko:0,pending:0};group.controls++;if(item.status==='OK')group.ok++;else if(item.status==='KO')group.ko++;else group.pending++;groups.set(item.client,group)}
    const rows=[...groups].sort(([a],[b])=>a.localeCompare(b,'fr')).map(([client,g])=>[client,g.production,g.controls,g.ok,g.ko,g.pending,pct(g.ok+g.ko?g.ok/(g.ok+g.ko)*100:0),pct(g.ok+g.ko?g.ko/(g.ok+g.ko)*100:0)] as (string|number)[])
    const totalRow: (string|number)[] = ['Total', productionVolume, filteredControls.length, ok, ko, pending, pct(compliance), pct(ok+ko?ko/(ok+ko)*100:0)]
    const collaboratorColumns = new Map<string,{label:string;id:string}>()
    for(const item of filteredProduction){const key=item.employeeId.trim().toUpperCase()||item.employee;if(!collaboratorColumns.has(key))collaboratorColumns.set(key,{label:item.employee,id:item.employeeId})}
    const collabList=[...collaboratorColumns.entries()].sort((a,b)=>a[1].label.localeCompare(b[1].label,'fr'))
    const pivot=new Map<string,{values:Map<string,number>;total:number}>()
    for(const item of filteredProduction){const key=item.employeeId.trim().toUpperCase()||item.employee;const entry=pivot.get(item.client)??{values:new Map<string,number>(),total:0};entry.values.set(key,(entry.values.get(key)||0)+item.volume);entry.total+=item.volume;pivot.set(item.client,entry)}
    const pivotRows=[...pivot].sort((a,b)=>b[1].total-a[1].total||a[0].localeCompare(b[0],'fr')).map(([client,entry])=>[client,...collabList.map(([key])=>entry.values.get(key)||'—'),entry.total] as (string|number)[])
    const pivotTotalRow: (string|number)[]=['Total',...collabList.map(([key])=>filteredProduction.filter(item=>(item.employeeId.trim().toUpperCase()||item.employee)===key).reduce((sum,item)=>sum+item.volume,0)),productionVolume]
    return <><SectionHeader eyebrow="ANALYSE DÉTAILLÉE" title="Analyse par client" subtitle="Production et contrôles restent comptabilisés séparément. Seuls les clients du périmètre Pôle 1 sont conservés."/><DataTable headers={['Client','Production','Contrôles','OK','KO','À statuer','Taux conformité','Taux KO']} rows={rows} totalRow={totalRow} empty="Importez et validez des fichiers pour consulter les résultats."/><section className="analysis-block"><div className="block-heading"><h2>Traitement des clients par collaborateur</h2><p>Volume de production traité par chaque collaborateur pour chaque client (— = aucun traitement sur la période filtrée).</p></div><DataTable headers={['Client',...collabList.map(([,info])=>`${info.label}${info.id?` (${info.id})`:''}`),'Total']} rows={pivotRows} totalRow={collabList.length?pivotTotalRow:undefined} empty="Aucune production par collaborateur sur la période sélectionnée."/></section></>
  }
  const renderEmployees = () => {
    const groups=new Map<string,{id:string;name:string;client:string;production:number;controls:number;ok:number;ko:number;pending:number}>()
    for(const item of filteredProduction){const key=JSON.stringify([item.employeeId,item.employee,item.client]);const group=groups.get(key)??{id:item.employeeId,name:item.employee,client:item.client,production:0,controls:0,ok:0,ko:0,pending:0};group.production+=item.volume;groups.set(key,group)}
    for(const item of filteredControls){const key=JSON.stringify([item.employeeId,item.employee,item.client]);const group=groups.get(key)??{id:item.employeeId,name:item.employee,client:item.client,production:0,controls:0,ok:0,ko:0,pending:0};group.controls++;if(item.status==='OK')group.ok++;else if(item.status==='KO')group.ko++;else group.pending++;groups.set(key,group)}
    const rows=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr')||a.client.localeCompare(b.client,'fr')).map(g=>[g.name,g.id||'—',g.client,g.production,g.controls,g.ok,g.ko,g.pending,pct(g.ok+g.ko?g.ok/(g.ok+g.ko)*100:0)] as (string|number)[])
    const detailTotal: (string|number)[]=['Total','—','—',productionVolume,filteredControls.length,ok,ko,pending,pct(compliance)]
    const summary=new Map<string,{id:string;name:string;production:number;controls:number;ok:number;ko:number;pending:number}>()
    for(const employee of employees.filter(item=>item.id.trim()&&item.name.trim())){const key=employee.id.trim().toUpperCase();summary.set(key,{id:employee.id.trim(),name:[employee.name,employee.firstName].filter(Boolean).join(' '),production:0,controls:0,ok:0,ko:0,pending:0})}
    for(const item of filteredProduction){const key=item.employeeId.trim().toUpperCase();const row=summary.get(key)??{id:item.employeeId,name:item.employee,production:0,controls:0,ok:0,ko:0,pending:0};row.production+=item.volume;summary.set(key,row)}
    for(const item of filteredControls){const key=item.employeeId.trim().toUpperCase();const row=summary.get(key)??{id:item.employeeId,name:item.employee,production:0,controls:0,ok:0,ko:0,pending:0};row.controls++;if(item.status==='OK')row.ok++;else if(item.status==='KO')row.ko++;else row.pending++;summary.set(key,row)}
    const summaryRows=[...summary.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr')).map(g=>[g.name,g.id||'—',g.production,g.controls,g.ok,g.ko,g.pending,pct(g.ok+g.ko?g.ok/(g.ok+g.ko)*100:0)] as (string|number)[])
    const summaryTotal: (string|number)[]=['Total','—',productionVolume,filteredControls.length,ok,ko,pending,pct(compliance)]
    return <><SectionHeader eyebrow="ANALYSE DÉTAILLÉE" title="Analyse par collaborateur" subtitle="Identification par matricule, avec résultats déclinés par client."/><section className="analysis-block"><div className="block-heading"><h2>Totaux par collaborateur</h2><p>Production et contrôles cumulés sur la période et les filtres actifs.</p></div><DataTable headers={['Collaborateur','Matricule','Production','Contrôles','OK','KO','À statuer','Taux conformité']} rows={summaryRows} totalRow={summaryTotal} empty="Configurez la liste des collaborateurs puis importez les fichiers."/></section><section className="analysis-block"><div className="block-heading"><h2>Détail par collaborateur et par client</h2><p>Production et contrôles pour chaque couple collaborateur / client.</p></div><DataTable headers={['Collaborateur','Matricule','Client','Production','Contrôles','OK','KO','À statuer','Taux conformité']} rows={rows} totalRow={detailTotal} empty="Configurez la liste des collaborateurs puis importez les fichiers."/></section></>
  }
  const renderReasons = () => {const groups=new Map<string,{count:number;clients:Set<string>;employees:Set<string>;months:Map<string,number>}>();for(const item of filteredControls)if(item.status==='KO'){const key=item.reason||'Motif non renseigné';const group=groups.get(key)??{count:0,clients:new Set<string>(),employees:new Set<string>(),months:new Map<string,number>()};group.count++;group.clients.add(item.client);group.employees.add(item.employee);if(item.date){const monthKey=`${item.date.getFullYear()}-${String(item.date.getMonth()+1).padStart(2,'0')}`;group.months.set(monthKey,(group.months.get(monthKey)||0)+1)}groups.set(key,group)}const rows=[...groups].sort((a,b)=>b[1].count-a[1].count).map(([reason,g])=>[reason,g.count,[...g.clients].sort().join(', '),[...g.employees].sort().join(', '),[...g.months].sort(([a],[b])=>a.localeCompare(b)).map(([month,count])=>`${month}: ${count}`).join(' · ')||'Date non renseignée'] as (string|number)[]);return <><SectionHeader eyebrow="ANALYSE DÉTAILLÉE" title="Motifs de KO" subtitle="Fréquence et évolution mensuelle des non-conformités sur le périmètre sélectionné."/><DataTable headers={['Motif','Nombre de KO','Clients concernés','Collaborateurs concernés','Évolution mensuelle']} rows={rows} totalRow={['Total',ko,'—','—','—']} empty="Aucun motif KO à afficher pour les filtres choisis."/></>}
  const renderDetails = () => {const rows=filteredControls.map(item=>[euroDate(item.date),item.client,item.employee,item.interim||'—',item.contract||'—',statusPill(item.status),item.reason||'—',item.comment||'—'] as (string|number|React.ReactNode)[]);return <><SectionHeader eyebrow="ANALYSE DÉTAILLÉE" title="Détail des contrôles" subtitle={`${filteredControls.length} contrôle(s) dans le périmètre filtré.`}/><DataTable headers={['Date','Client','Collaborateur','N° intérimaire','N° contrat','Statut','Motif','Commentaire']} rows={rows} empty="Aucun contrôle ne correspond aux filtres."/></>}
  const renderCancellations = () => {
    const kpis = cancellationKpis(filteredCancellations)
    const total = kpis.total
    const hasAnyData = analysis.cancellations.length > 0
    const cancellationPeriodLabel = periodMode === 'all'
      ? (availableMonths.length ? formatPeriodRange(availableMonths) : 'Aucune période')
      : periodLabel
    const evolution = cancellationEvolutionData
    const evolutionValue = !evolution.hasComparable ? '—' : evolution.deltaPct === null ? 'Nouveau' : `${evolution.deltaPct > 0 ? '+' : ''}${pct(evolution.deltaPct)}`
    const evolutionNote = !evolution.hasComparable ? 'Aucune période précédente comparable' : `${evolution.current} annulation(s) (${formatPeriodRange(evolution.currentMonths) || '—'}) vs ${evolution.previous} (${formatPeriodRange(evolution.previousMonths) || '—'})`
    const evolutionTone = evolution.hasComparable && evolution.deltaPct !== null ? evolution.deltaPct > 0 ? 'rose' : evolution.deltaPct < 0 ? 'sage' : 'sand' : 'sand'
    const sourceRows: (string | number)[][] = CANCELLATION_SOURCE_CATEGORIES.map(source => [source, kpis.bySource[source], pct(total ? kpis.bySource[source] / total * 100 : 0)])
    const sourceTotalRow: (string | number)[] = ['Total', total, pct(total ? 100 : 0)]

    const clientGroups = new Map<string, CancellationGroup>()
    for (const item of filteredCancellations) { const group = clientGroups.get(item.client) || newCancellationGroup(); addToCancellationGroup(group, item); clientGroups.set(item.client, group) }
    const clientRows = [...clientGroups].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'fr')).map(([client, group]) => [client, group.total, group.bySource.INTERNE, group.bySource.CS, group.bySource.AGENCE, group.bySource.CLIENT, group.bySource['Non renseignée / À vérifier'], topKey(group.reasons), group.replaced] as (string | number)[])
    const clientTotalRow: (string | number)[] = ['Total', total, kpis.bySource.INTERNE, kpis.bySource.CS, kpis.bySource.AGENCE, kpis.bySource.CLIENT, kpis.bySource['Non renseignée / À vérifier'], '—', kpis.withReplacement]

    const employeeGroups = new Map<string, { key: string; id: string; name: string; group: CancellationGroup }>()
    for (const item of filteredCancellations) {
      const key = cancellationCollaborator(item)
      const entry = employeeGroups.get(key) || { key, id: item.employeeId || '—', name: item.employee, group: newCancellationGroup() }
      addToCancellationGroup(entry.group, item)
      employeeGroups.set(key, entry)
    }
    const employeesSorted = [...employeeGroups.values()].sort((a, b) => b.group.total - a.group.total || a.name.localeCompare(b.name, 'fr'))
    const employeeRows = employeesSorted.map(({ id, name, group }) => [id, name, group.total, group.bySource.INTERNE, group.bySource.CS, group.bySource.AGENCE, group.bySource.CLIENT, group.bySource['Non renseignée / À vérifier'], topKey(group.clients), topKey(group.reasons)] as (string | number)[])
    const employeeTotalRow: (string | number)[] = ['Total', '—', total, kpis.bySource.INTERNE, kpis.bySource.CS, kpis.bySource.AGENCE, kpis.bySource.CLIENT, kpis.bySource['Non renseignée / À vérifier'], '—', '—']

    const detailValue = employeesSorted.some(entry => entry.key === cancellationDetailEmployee) ? cancellationDetailEmployee : 'Tous les collaborateurs'
    const detailItems = detailValue === 'Tous les collaborateurs' ? filteredCancellations : filteredCancellations.filter(item => cancellationCollaborator(item) === detailValue)
    const detailClientMap = new Map<string, { id: string; employee: string; client: string; group: CancellationGroup }>()
    for (const item of detailItems) {
      const employee = cancellationCollaborator(item)
      const key = `${employee}\u0000${item.client}`
      const entry = detailClientMap.get(key) || { id: item.employeeId || '—', employee: item.employee, client: item.client || 'Client non renseigné', group: newCancellationGroup() }
      addToCancellationGroup(entry.group, item)
      detailClientMap.set(key, entry)
    }
    const detailClientRows = [...detailClientMap.values()].sort((a, b) => a.employee.localeCompare(b.employee, 'fr') || b.group.total - a.group.total || a.client.localeCompare(b.client, 'fr')).map(({ id, employee, client, group }) => [employee, id, client, group.total, group.bySource.INTERNE, group.bySource.CS, group.bySource.AGENCE, group.bySource.CLIENT, group.bySource['Non renseignée / À vérifier'], topKey(group.reasons)] as (string | number)[])

    const detailMotifMap = new Map<string, { id: string; employee: string; motif: string; count: number; sources: Map<string, number>; clients: Map<string, number> }>()
    for (const item of detailItems) {
      const employee = cancellationCollaborator(item)
      const motif = cancellationReasonLabel(item)
      const key = `${employee}\u0000${motif}`
      const entry = detailMotifMap.get(key) || { id: item.employeeId || '—', employee: item.employee, motif, count: 0, sources: new Map<string, number>(), clients: new Map<string, number>() }
      entry.count += 1
      bumpCount(entry.sources, item.source)
      bumpCount(entry.clients, item.client || 'Client non renseigné')
      detailMotifMap.set(key, entry)
    }
    const detailMotifRows = [...detailMotifMap.values()].sort((a, b) => a.employee.localeCompare(b.employee, 'fr') || b.count - a.count || a.motif.localeCompare(b.motif, 'fr')).map(entry => [entry.employee, entry.id, entry.motif, entry.count, formatBreakdown(entry.sources, 5), formatBreakdown(entry.clients, 5)] as (string | number)[])

    const motifGroups = new Map<string, { count: number; bySource: Record<CancellationSourceCategory, number>; clients: Map<string, number>; employees: Map<string, number> }>()
    for (const item of filteredCancellations) {
      const motif = cancellationReasonLabel(item)
      const group = motifGroups.get(motif) || { count: 0, bySource: emptySourceCounts(), clients: new Map<string, number>(), employees: new Map<string, number>() }
      group.count += 1
      group.bySource[item.source] += 1
      bumpCount(group.clients, item.client || 'Client non renseigné')
      bumpCount(group.employees, item.employee || 'Collaborateur non renseigné')
      motifGroups.set(motif, group)
    }
    const motifSorted = [...motifGroups].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], 'fr'))
    const motifRows = motifSorted.map(([motif, group]) => [motif, group.count, pct(total ? group.count / total * 100 : 0), CANCELLATION_SOURCE_CATEGORIES.filter(source => group.bySource[source]).map(source => `${source} (${group.bySource[source]})`).join(' · ') || '—', formatBreakdown(group.clients, 5), formatBreakdown(group.employees, 5)] as (string | number)[])
    const motifTotalRow: (string | number)[] = ['Total', total, pct(total ? 100 : 0), '—', '—', '—']

    const productionById = new Map<string, number>()
    const productionByName = new Map<string, number>()
    for (const item of filteredProduction) {
      productionById.set(item.employeeId.trim().toUpperCase(), (productionById.get(item.employeeId.trim().toUpperCase()) || 0) + item.volume)
      productionByName.set(item.employee.trim().toUpperCase(), (productionByName.get(item.employee.trim().toUpperCase()) || 0) + item.volume)
    }
    const productionAvailable = analysis.production.length > 0
    const comparison = new Map<string, { id: string; name: string; cancellations: number; volume: number }>()
    for (const employee of employees.filter(item => item.id.trim() && item.name.trim())) {
      const id = employee.id.trim()
      comparison.set(`ID:${id.toUpperCase()}`, { id, name: [employee.name, employee.firstName].filter(Boolean).join(' '), cancellations: 0, volume: productionById.get(id.toUpperCase()) || 0 })
    }
    for (const entry of employeesSorted) {
      const idKey = entry.id !== '—' ? `ID:${entry.id.toUpperCase()}` : ''
      const existing = (idKey && comparison.get(idKey)) || [...comparison.values()].find(item => item.name.localeCompare(entry.name, 'fr', { sensitivity: 'base' }) === 0)
      if (existing) { existing.cancellations += entry.group.total; if (!existing.volume) existing.volume = (entry.id !== '—' && productionById.get(entry.id.toUpperCase())) || productionByName.get(entry.name.toUpperCase()) || 0 }
      else comparison.set(idKey || `NAME:${entry.name}`, { id: entry.id, name: entry.name, cancellations: entry.group.total, volume: (entry.id !== '—' && productionById.get(entry.id.toUpperCase())) || productionByName.get(entry.name.toUpperCase()) || 0 })
    }
    for (const item of filteredProduction) {
      const id = item.employeeId.trim()
      const key = `ID:${id.toUpperCase()}`
      if (!comparison.has(key)) comparison.set(key, { id, name: item.employee, cancellations: 0, volume: productionById.get(id.toUpperCase()) || 0 })
    }
    const comparisonRows = [...comparison.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(entry => [entry.name, entry.id || '—', entry.cancellations, entry.volume, entry.volume > 0 ? perHundred(entry.cancellations, entry.volume) : '—'] as (string | number)[])
    const comparisonTotalRow: (string | number)[] = ['Total', '—', total, productionVolume, productionVolume > 0 ? perHundred(total, productionVolume) : '—']

    const cancellationIssueCount = analysis.issues.filter(issue => issue.type.startsWith('Annulation')).length
    const fileRows = analysis.cancellationFiles.map(file => [displayName(file.source), file.sheets.length ? file.sheets.join(', ') : '—', file.rows, file.status, file.detail] as (string | number)[])

    return <>
      <SectionHeader eyebrow="SUIVI DES ANNULATIONS" title="Suivi des annulations" subtitle={`${total} annulation(s) sur ${cancellationPeriodLabel} • analyse indépendante et distincte des contrôles de conformité OK/KO.`} action={<button className="button-primary" onClick={download} disabled={!recognizedFiles||exporting}>{exporting?<LoaderCircle className="spin" size={16}/>:<ArrowDownToLine size={16}/>} {exporting?'Génération Excel…':'Télécharger le reporting Excel'}</button>}/>
      <div className="filter-bar cancellation-filter-bar">
        <span className="filter-label"><SlidersHorizontal size={15}/> Filtres annulations</span>
        {periodFilterControls()}
        <select aria-label="Client (annulations)" value={clientFilter} onChange={event=>setClientFilter(event.target.value)}><option>Tous les clients</option>{clients.map(item=><option key={item}>{item}</option>)}</select>
        <select aria-label="Collaborateur (annulations)" value={employeeFilter} onChange={event=>setEmployeeFilter(event.target.value)}><option>Tous les collaborateurs</option>{collaborators.map(item=><option key={item}>{item}</option>)}</select>
        <select aria-label="Source" value={cancellationSourceFilter} onChange={event=>setCancellationSourceFilter(event.target.value)}><option>Toutes les sources</option>{CANCELLATION_SOURCE_CATEGORIES.map(source=><option key={source}>{source}</option>)}</select>
        <select aria-label="Motif d’annulation" value={cancellationMotifFilter} onChange={event=>setCancellationMotifFilter(event.target.value)}><option>Tous les motifs d’annulation</option>{cancellationMotives.map(motif=><option key={motif}>{motif}</option>)}</select>
        <span className="period-note"><CalendarDays size={14}/>{cancellationPeriodLabel}</span>
        <span className="filter-scope">Les filtres source et motif s’appliquent aux annulations ; période, client et collaborateur sont partagés avec le reporting.</span>
      </div>
      {!hasAnyData
        ? <section className="table-empty cancellation-empty-block"><span className="empty-mark"><Undo2 size={19}/></span><strong>Aucune annulation exploitable importée</strong><p>Les annulations sont lues dans les feuilles « Annulation » des fichiers RETOUR. Un fichier RETOUR sans feuille Annulation n’est pas bloquant : il est signalé dans la couverture ci-dessous.</p></section>
        : <>
          <div className="metric-grid cancellation-kpis">
            <Metric label="Total annulations" value={total.toLocaleString('fr-FR')} note="Lignes d’annulation retenues dans le périmètre filtré" icon={Undo2} tone="sand"/>
            <Metric label="Collaborateurs concernés" value={kpis.employees.toLocaleString('fr-FR')} note="Collaborateurs Pôle 1 distincts" icon={UsersRound}/>
            <Metric label="Clients concernés" value={kpis.clients.toLocaleString('fr-FR')} note="Clients Pôle 1 distincts" icon={BriefcaseBusiness}/>
            <Metric label="Avec nouveau contrat" value={kpis.withReplacement.toLocaleString('fr-FR')} note="N° Nouveau Contrat renseigné" icon={CheckCircle2} tone="sage"/>
            <Metric label="Sans nouveau contrat" value={kpis.withoutReplacement.toLocaleString('fr-FR')} note="Aucun nouveau contrat renseigné" icon={AlertCircle} tone="rose"/>
            <Metric label="Évolution vs période précédente" value={evolutionValue} note={evolutionNote} icon={RefreshCw} tone={evolutionTone}/>
          </div>
          {!total && <p className="inline-note"><AlertCircle size={16}/>Aucune annulation ne correspond aux filtres actifs. Les KPI et tableaux affichent zéro.</p>}
          <div className="chart-grid">
            <ChartCard title="Répartition par source" subtitle="Interne, CS, Agence, Client et source non renseignée / à vérifier"><CancellationSourceChart cancellations={filteredCancellations}/></ChartCard>
            <ChartCard title="Top clients par nombre d’annulations" subtitle="8 premiers clients du périmètre filtré"><CancellationTopClientsChart cancellations={filteredCancellations}/></ChartCard>
            <ChartCard title="Top 10 des motifs d’annulation" subtitle="Libellés d’origine conservés, sans fusion automatique"><CancellationTopReasonsChart cancellations={filteredCancellations}/></ChartCard>
          </div>
          <section className="analysis-block">
            <div className="block-heading"><h2>Analyse par source</h2><p>Répartition des annulations selon la source normalisée. Une source inconnue ou vide conserve sa valeur d’origine et reste classée « Non renseignée / À vérifier ».</p></div>
            <DataTable headers={['Source','Nombre d’annulations','Pourcentage du total']} rows={sourceRows} totalRow={sourceTotalRow} empty="Aucune annulation sur la période sélectionnée."/>
          </section>
          <section className="analysis-block">
            <div className="block-heading"><h2>Analyse par client</h2><p>Tableau trié par nombre total d’annulations décroissant. « Contrats remplacés » correspond aux annulations avec un N° Nouveau Contrat renseigné.</p></div>
            <DataTable headers={['Client','Total annulations','Interne','CS','Agence','Client','Non renseignée / À vérifier','Motif le plus fréquent','Contrats remplacés']} rows={clientRows} totalRow={clientTotalRow} empty="Aucune annulation client sur la période sélectionnée."/>
          </section>
          <section className="analysis-block">
            <div className="block-heading"><h2>Analyse par collaborateur</h2><p>Identification par matricule lorsqu’il est disponible. Un nombre élevé d’annulations n’est pas interprété comme une mauvaise performance : il s’agit d’un indicateur de suivi des contrats annulés.</p></div>
            <DataTable headers={['Matricule','Collaborateur','Total annulations','Interne','CS','Agence','Client','Non renseignée / À vérifier','Client le plus concerné','Motif le plus fréquent']} rows={employeeRows} totalRow={employeeTotalRow} empty="Aucune annulation collaborateur sur la période sélectionnée."/>
          </section>
          <section className="analysis-block">
            <div className="block-heading"><h2>Vue détaillée par collaborateur</h2><p>Choisissez un collaborateur pour afficher les clients et motifs qui lui sont associés, ou conservez « Tous les collaborateurs » pour la vue consolidée.</p></div>
            <div className="cancellation-detail-toolbar"><label htmlFor="cancellation-collaborator-detail">Collaborateur</label><select id="cancellation-collaborator-detail" value={detailValue} onChange={event=>setCancellationDetailEmployee(event.target.value)}><option>Tous les collaborateurs</option>{employeesSorted.map(entry=><option key={entry.key} value={entry.key}>{entry.name}{entry.id!=='—'?` (${entry.id})`:''}</option>)}</select><span className="table-result-count">{detailItems.length} annulation(s)</span></div>
            <div className="analysis-subblock"><h3>Clients associés</h3><DataTable headers={['Collaborateur','Matricule','Client','Total annulations','Interne','CS','Agence','Client','Non renseignée / À vérifier','Motif le plus fréquent']} rows={detailClientRows} empty="Aucun client associé à cette sélection."/></div>
            <div className="analysis-subblock"><h3>Motifs associés</h3><DataTable headers={['Collaborateur','Matricule','Motif d’annulation','Occurrences','Répartition par source','Clients concernés']} rows={detailMotifRows} empty="Aucun motif associé à cette sélection."/></div>
          </section>
          <section className="analysis-block">
            <div className="block-heading"><h2>Comparaison avec la volumétrie de production</h2><p>Lorsque les fichiers de production sont importés, la volumétrie du collaborateur est affichée à côté des annulations. Les deux indicateurs restent séparés et ne mesurent pas une performance individuelle.</p></div>
            {productionAvailable
              ? <><DataTable headers={['Collaborateur','Matricule','Annulations (indicateur distinct)','Volumétrie production (indicateur distinct)','Annulations pour 100 volumes (contexte)']} rows={comparisonRows} totalRow={comparisonTotalRow} empty="Aucune donnée sur la période sélectionnée."/><p className="inline-note"><CircleHelp size={16}/>La volumétrie de production suit les filtres période, client et collaborateur, sans les filtres source et motif propres aux annulations.</p></>
              : <p className="inline-note"><CircleHelp size={16}/>Volumétrie de production non disponible : importez les fichiers de production pour activer cette comparaison contextuelle.</p>}
          </section>
          <section className="analysis-block">
            <div className="block-heading"><h2>Analyse des motifs d’annulation</h2><p>{motifSorted.length} motif(s) distinct(s) conservé(s) avec leur libellé d’origine. Le graphique affiche le Top 10 ; le tableau présente toutes les occurrences et leur répartition.</p></div>
            <DataTable headers={['Motif d’annulation','Occurrences','Part du total','Répartition par source','Répartition par client','Répartition par collaborateur']} rows={motifRows} totalRow={motifTotalRow} empty="Aucun motif d’annulation sur la période sélectionnée."/>
          </section>
          <section className="analysis-block">
            <div className="block-heading"><h2>Tableau détaillé des annulations</h2><p>Recherchez, triez, paginez et cliquez sur une ligne pour afficher le détail complet. Les valeurs d’origine des motifs, actions correctives et sources sont conservées.</p></div>
            <CancellationsTable cancellations={filteredCancellations}/>
          </section>
        </>}
      {analysis.cancellationFiles.length > 0 && <section className="analysis-block cancellation-files-panel">
        <div className="block-heading"><h2>Couverture des fichiers RETOUR</h2><p>Chaque fichier RETOUR est examiné indépendamment : l’absence de feuille Annulation n’est pas bloquante et n’empêche pas l’analyse des autres fichiers.</p></div>
        <DataTable headers={['Fichier RETOUR','Feuille(s) Annulation','Lignes retenues','Statut','Détail']} rows={fileRows} empty="Aucun fichier RETOUR importé."/>
      </section>}
      {cancellationIssueCount > 0 && <p className="inline-note cancellation-issue-note"><AlertCircle size={16}/>{cancellationIssueCount} anomalie(s) ou signalement(s) concernent les annulations (lignes non exploitables, collaborateurs non reconnus, sources à vérifier, doublons…).<button type="button" className="text-action" onClick={()=>setSection('Anomalies')}>Consulter les anomalies <ChevronDown size={14}/></button></p>}
    </>
  }
  const renderProduction = () => {const rows=filteredProduction.map(item=>[euroDate(item.date),item.monthKey?formatMonthLabel(item.monthKey):'—',item.client,item.employee,item.employeeId,item.cs,item.volume,item.contract||'—',item.source] as (string|number)[]);const totalRow:(string|number)[]=['Total','—','—','—','—','—',productionVolume,'—','—'];return <><SectionHeader eyebrow="ANALYSE DÉTAILLÉE" title="Production Pôle 1" subtitle={`${productionVolume.toLocaleString('fr-FR')} volume(s) retenu(s) sur ${periodLabel} après le filtre CS, la liste de matricules et la liste des clients Pôle 1.`}/>{productionFilesPanel()}{retourFilesPanel()}<ChartCard title="Volumétrie dans le temps" subtitle="Production journalière continue sur toute la période importée (jours sans production à 0)"><ProductionTrendChart production={filteredProduction}/></ChartCard><DataTable headers={['Date','Mois','Client','Collaborateur','Matricule','CS','Volume','N° contrat','Fichier']} rows={rows} totalRow={totalRow} empty="Aucune ligne de production dans le périmètre sélectionné."/></>}
  const renderMultiMonth = () => {
    const monthList = displayMonths
    const monthVolume = (items: Production[]) => items.reduce((sum, item) => sum + item.volume, 0)
    const summaryRows: (string | number)[][] = monthList.map(month => {
      const monthProduction = filteredProduction.filter(item => productionMonth(item) === month)
      const monthCentre = filteredCentreProduction.filter(item => productionMonth(item) === month)
      const monthControls = filteredControls.filter(item => monthKeyOfDate(item.date) === month)
      const monthOk = monthControls.filter(item => item.status === 'OK').length
      const monthKo = monthControls.filter(item => item.status === 'KO').length
      const monthPending = monthControls.length - monthOk - monthKo
      const monthEvaluated = monthOk + monthKo
      return [formatMonthLabel(month), monthVolume(monthProduction), monthVolume(monthCentre), monthControls.length, monthOk, monthKo, monthPending, pct(monthEvaluated ? monthOk / monthEvaluated * 100 : 0), pct(monthEvaluated ? monthKo / monthEvaluated * 100 : 0)]
    })
    const summaryTotal: (string | number)[] = ['Total', productionVolume, centreVolume, filteredControls.length, ok, ko, pending, pct(compliance), pct(ok + ko ? ko / (ok + ko) * 100 : 0)]
    const employeeMonthly = new Map<string, { label: string; id: string; months: Map<string, number>; total: number }>()
    for (const employee of employees.filter(item => item.id.trim() && item.name.trim())) {
      employeeMonthly.set(employee.id.trim().toUpperCase(), { label: [employee.name, employee.firstName].filter(Boolean).join(' '), id: employee.id.trim(), months: new Map<string, number>(), total: 0 })
    }
    for (const item of filteredProduction) {
      const key = item.employeeId.trim().toUpperCase()
      const row = employeeMonthly.get(key) || { label: item.employee, id: item.employeeId, months: new Map<string, number>(), total: 0 }
      const month = productionMonth(item)
      if (month) row.months.set(month, (row.months.get(month) || 0) + item.volume)
      row.total += item.volume
      employeeMonthly.set(key, row)
    }
    const employeeRows = [...employeeMonthly.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr')).map(row => [row.label, row.id, ...monthList.map(month => row.months.get(month) || 0), row.total] as (string | number)[])
    const clientMonthly = new Map<string, { months: Map<string, number>; total: number }>()
    for (const item of filteredProduction) {
      const row = clientMonthly.get(item.client) || { months: new Map<string, number>(), total: 0 }
      const month = productionMonth(item)
      if (month) row.months.set(month, (row.months.get(month) || 0) + item.volume)
      row.total += item.volume
      clientMonthly.set(item.client, row)
    }
    const clientRows = [...clientMonthly].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'fr')).map(([client, row]) => [client, ...monthList.map(month => row.months.get(month) || 0), row.total] as (string | number)[])
    const monthTotals = monthList.map(month => monthVolume(filteredProduction.filter(item => productionMonth(item) === month)))
    const monthTotalRow: (string | number)[] = ['Total', ...monthTotals, productionVolume]
    const employeeTotalRow: (string | number)[] = ['Total', '—', ...monthTotals, productionVolume]
    return <>
      <SectionHeader eyebrow="ANALYSE MULTI-MOIS" title="Analyse multi-mois" subtitle={`${monthList.length} mois analysé(s) • ${periodLabel}. Les graphiques et tableaux se recalculent selon le filtre de période et les filtres actifs.`}/>
      <div className="chart-grid">
        <ChartCard title="Évolution de la volumétrie par mois" subtitle="Volume Pôle 1 par mois (colonnes Année/Mois des données)"><MonthlyVolumeChart production={filteredProduction}/></ChartCard>
        <ChartCard title="Comparaison mensuelle par collaborateur" subtitle="Production des collaborateurs Pôle 1 sur les mois sélectionnés"><MonthlyEmployeeChart production={filteredProduction}/></ChartCard>
        <ChartCard title="Évolution de la volumétrie par client" subtitle="Principaux clients et répartition par mois"><MonthlyClientChart production={filteredProduction}/></ChartCard>
        <ChartCard title="Évolution journalière de la production" subtitle="Détail par jour lorsque les données journalières sont disponibles"><DailyProductionChart production={filteredProduction}/></ChartCard>
      </div>
      <section className="analysis-block"><div className="block-heading"><h2>Tableau récapitulatif mensuel</h2><p>Production Pôle 1, volumétrie Centre de Gestion Contrats et conformité des contrôles pour chaque mois.</p></div><DataTable headers={['Mois','Production Pôle 1','Volumétrie Centre de Gestion','Contrôles','OK','KO','À statuer','Taux conformité','Taux KO']} rows={summaryRows} totalRow={monthList.length ? summaryTotal : undefined} empty="Aucun mois dans la période sélectionnée."/></section>
      <section className="analysis-block"><div className="block-heading"><h2>Production par collaborateur et par mois</h2><p>Comparaison mensuelle des 12 collaborateurs du Pôle 1 (0 = aucune production sur le mois).</p></div><DataTable headers={['Collaborateur','Matricule',...monthList.map(formatMonthLabel),'Total']} rows={employeeRows} totalRow={employeeTotalRow} empty="Aucune donnée collaborateur sur la période sélectionnée."/></section>
      <section className="analysis-block"><div className="block-heading"><h2>Comparaison des clients entre les mois</h2><p>Volume Pôle 1 par client et par mois, trié par volume total décroissant.</p></div><DataTable headers={['Client',...monthList.map(formatMonthLabel),'Total']} rows={clientRows} totalRow={monthTotalRow} empty="Aucun client dans la période sélectionnée."/></section>
    </>
  }
  const renderPilotage = () => {
    if (!pilotage.months.length) return <>
      <SectionHeader eyebrow="AIDE À LA DÉCISION" title="Pilotage & Décision" subtitle="Tableau de bord décisionnel pour la Team Leader : KPI globaux, comparaisons, alertes, tendances, problèmes et suivi des actions."/>
      <ImportEmpty onProduction={()=>productionInput.current?.click()} onReturns={()=>retourInput.current?.click()} onFolder={()=>folderInput.current?.click()}/>
    </>
    const totals = pilotage.totals
    const comparison = pilotage.comparison
    const focusLabel = formatMonthLabel(pilotage.latestMonth)
    const prevLabel = pilotage.previousComparable ? formatMonthLabel(pilotage.previousMonth) : '—'
    const compareSuffix = pilotage.compareDay ? ` (au ${pilotage.compareDay})` : ''
    const ownerOptions = [...new Set(['Team Leader', ...employees.filter(item => item.id.trim() && item.name.trim()).map(item => [item.name, item.firstName].filter(Boolean).join(' '))])]
    const actionColumns: { status: ActionStatus; label: string }[] = [{ status: 'todo', label: 'À faire' }, { status: 'doing', label: 'En cours' }, { status: 'done', label: 'Terminées' }]

    const monthlyRows: (string | number | React.ReactNode)[][] = pilotage.monthly.map(point => [
      formatMonthLabel(point.month),
      point.partial ? `Partiel (au ${point.maxDay})` : 'Complet',
      numberLabel(point.production),
      point.productionDeltaPct === null ? '—' : signedPctLabel(point.productionDeltaPct),
      numberLabel(point.controls),
      numberLabel(point.ok),
      numberLabel(point.ko),
      point.conformity === null ? '—' : pct(point.conformity),
      point.conformityDeltaPts === null ? '—' : signedPtsLabel(point.conformityDeltaPts),
      numberLabel(point.cancellations),
      numberLabel(point.internalCancellations),
    ])

    const clientRows = pilotage.clientProblems.map(problem => [
      <span className="cell-strong">{problem.label}</span>, problem.teamLabel || '—', numberLabel(problem.production), numberLabel(problem.controls), numberLabel(problem.ko), problem.conformity === null ? '—' : pct(problem.conformity), problem.koDelta === null ? '—' : signedCountLabel(problem.koDelta), severityPill(problem.severity), problem.issue, problem.recommendation,
    ] as (string | number | React.ReactNode)[])
    const collaboratorRows = pilotage.collaboratorProblems.map(problem => [
      <span className="cell-strong">{problem.label}</span>, problem.secondary || '—', problem.teamLabel || '—', numberLabel(problem.production), problem.productionDeltaPct === null ? '—' : signedPctLabel(problem.productionDeltaPct), numberLabel(problem.controls), numberLabel(problem.ko), problem.conformity === null ? '—' : pct(problem.conformity), severityPill(problem.severity), problem.issue, problem.recommendation,
    ] as (string | number | React.ReactNode)[])
    const teamRows = pilotage.teamProblems.map(problem => [
      <span className="cell-strong">{problem.label}</span>, problem.secondary || '—', numberLabel(problem.production), problem.productionDeltaPct === null ? '—' : signedPctLabel(problem.productionDeltaPct), numberLabel(problem.controls), numberLabel(problem.ko), problem.conformity === null ? '—' : pct(problem.conformity), numberLabel(problem.cancellations || 0), severityPill(problem.severity), problem.issue, problem.recommendation,
    ] as (string | number | React.ReactNode)[])
    const positiveTrends = pilotage.trends.filter(trend => trend.type === 'positive')
    const negativeTrends = pilotage.trends.filter(trend => trend.type === 'negative')
    const summaryLead = pilotage.summary.bullets[0] || ''
    const summaryPoints = pilotage.summary.bullets.slice(1).map(bullet => {
      const separator = bullet.indexOf(' : ')
      return separator > 0 ? { title: bullet.slice(0, separator), text: bullet.slice(separator + 3) } : { title: '', text: bullet }
    })
    const summaryPeriodLabel = pilotage.summary.partial ? `Mois partiel${pilotage.focus.maxDay ? ` · arrêté au ${pilotage.focus.maxDay}` : ''}` : 'Mois complet'
    const summaryDeltaClass = (value: number | null, higherIsBetter = true) => value === null || value === 0 ? '' : (value > 0) === higherIsBetter ? 'is-favorable' : 'is-unfavorable'

    return <>
      <SectionHeader eyebrow="AIDE À LA DÉCISION · TEAM LEADER" title="Pilotage & Décision" subtitle={`Analyse automatique sur ${pilotage.months.length} mois disponible(s) · dernier mois : ${focusLabel}. Les alertes reposent uniquement sur les données réellement importées et des comparaisons entre mois consécutifs.`} />
      <div className="inline-note pilotage-scope-note"><CalendarDays size={16}/><span>{pilotage.previousComparable
        ? <>Dernier mois analysé : <b>{focusLabel}</b>{pilotage.focusPartial && pilotage.focus.maxDay ? ` (mois partiel — données arrêtées au ${pilotage.focus.maxDay})` : ''}. Comparaison avec <b>{prevLabel}</b>{pilotage.compareDay ? ` à date comparable (1er au ${pilotage.compareDay}) pour ne pas pénaliser un mois partiel` : ' sur mois complet'}. Les alertes ne sont émises que lorsque les deux mois contiennent les données concernées.</>
        : <>Dernier mois analysé : <b>{focusLabel}</b>{pilotage.focusPartial && pilotage.focus.maxDay ? ` (mois partiel — données arrêtées au ${pilotage.focus.maxDay})` : ''}. Aucun mois précédent consécutif n’est disponible : les alertes de variation sont désactivées ; les constats du mois et les problèmes par client, collaborateur et équipe restent affichés.</>}</span></div>

      <div className="metric-grid">
        <Metric label="Production Pôle 1" value={numberLabel(totals.production)} note={`Moyenne mensuelle : ${numberLabel(totals.averageMonthlyProduction, 1)} • ${comparison.productionDeltaPct !== null ? `${signedPctLabel(comparison.productionDeltaPct)} vs ${prevLabel}${compareSuffix}` : 'pas de mois précédent comparable'}`} icon={BriefcaseBusiness}/>
        <Metric label="Taux de conformité" value={totals.conformity === null ? '—' : pct(totals.conformity)} note={`${totals.ok} OK / ${totals.ok + totals.ko} évalués${comparison.conformityDeltaPts !== null ? ` • ${signedPtsLabel(comparison.conformityDeltaPts)} vs ${prevLabel}${compareSuffix}` : ''}`} icon={ShieldCheck} tone="sage"/>
        <Metric label="KO" value={numberLabel(totals.ko)} note={comparison.koDelta !== null ? `${signedCountLabel(comparison.koDelta)} KO vs ${prevLabel}${compareSuffix}` : 'Pas de mois précédent comparable'} icon={AlertCircle} tone="rose"/>
        <Metric label="Annulations" value={numberLabel(totals.cancellations)} note={`${numberLabel(totals.internalCancellations)} interne(s)${comparison.internalDelta !== null ? ` • ${signedCountLabel(comparison.internalDelta)} interne(s) vs ${prevLabel}` : ''}`} icon={Undo2} tone="sand"/>
      </div>

      <section className="summary-card">
        <div className="summary-top">
          <div className="summary-title">
            <span className="summary-icon"><Gauge size={19}/></span>
            <div>
              <span className="eyebrow">SYNTHÈSE MENSUELLE</span>
              <h2>Ce qu’il faut retenir — {formatMonthLabel(pilotage.summary.month) || 'période importée'}</h2>
              <p>{summaryLead}</p>
            </div>
          </div>
          <span className={`summary-period ${pilotage.summary.partial ? 'partial' : 'complete'}`}><i/>{summaryPeriodLabel}</span>
        </div>
        <div className="summary-kpis">
          <div className="summary-kpi production">
            <span>Production</span>
            <b>{numberLabel(pilotage.focus.production)}</b>
            <small className={summaryDeltaClass(comparison.productionDeltaPct)}>{comparison.productionDeltaPct !== null ? `${signedPctLabel(comparison.productionDeltaPct)} vs ${prevLabel}${compareSuffix}` : 'Volume du mois analysé'}</small>
          </div>
          <div className="summary-kpi conformity">
            <span>Conformité</span>
            <b>{pilotage.focus.conformity === null ? '—' : pct(pilotage.focus.conformity)}</b>
            <small className={summaryDeltaClass(comparison.conformityDeltaPts)}>{comparison.conformityDeltaPts !== null ? `${signedPtsLabel(comparison.conformityDeltaPts)} vs ${prevLabel}${compareSuffix}` : `${numberLabel(pilotage.focus.ok)} OK · ${numberLabel(pilotage.focus.ko)} KO`}</small>
          </div>
          <div className="summary-kpi ko">
            <span>KO</span>
            <b>{numberLabel(pilotage.focus.ko)}</b>
            <small className={summaryDeltaClass(comparison.koDelta, false)}>{comparison.koDelta !== null ? `${signedCountLabel(comparison.koDelta)} vs ${prevLabel}${compareSuffix}` : `Sur ${numberLabel(pilotage.focus.controls)} contrôle(s)`}</small>
          </div>
          <div className="summary-kpi cancellations">
            <span>Annulations</span>
            <b>{numberLabel(pilotage.focus.cancellations)}</b>
            <small className={summaryDeltaClass(comparison.internalDelta, false)}>{numberLabel(pilotage.focus.internalCancellations)} interne(s){comparison.internalDelta !== null ? ` · ${signedCountLabel(comparison.internalDelta)} vs ${prevLabel}${compareSuffix}` : ''}</small>
          </div>
        </div>
        {summaryPoints.length > 0 && <ul className="summary-list">{summaryPoints.map((point, index) => <li key={index}><span className="summary-point-number">{String(index + 1).padStart(2, '0')}</span><p>{point.title && <b>{point.title} : </b>}{point.text}</p></li>)}</ul>}
      </section>

      <div className="chart-grid">
        <ChartCard title="Évolution mensuelle" subtitle="Production Pôle 1 et taux de conformité par mois (astérisque = mois partiel)"><PilotageMonthlyChart data={pilotage.monthly}/></ChartCard>
        <ChartCard title="Annulations par mois" subtitle="Annulations internes et autres sources (astérisque = mois partiel)"><PilotageCancellationsChart data={pilotage.monthly}/></ChartCard>
      </div>

      <section className="analysis-block">
        <div className="block-heading"><h2>Comparaison avec les mois précédents</h2><p>Valeurs mensuelles complètes. Pour un mois partiel, les deltas sont calculés à date comparable par rapport au mois précédent afin d’éviter des comparaisons faussées.</p></div>
        <DataTable headers={['Mois', 'Statut', 'Production', 'Δ production', 'Contrôles', 'OK', 'KO', 'Taux conformité', 'Δ conformité', 'Annulations', 'Annulations internes']} rows={monthlyRows} empty="Aucune donnée mensuelle disponible."/>
      </section>

      <section className="analysis-block">
        <div className="block-heading"><h2>Alertes automatiques</h2><p>{pilotage.alerts.length ? `${pilotage.alerts.length} signalement(s) détecté(s) : hausses de KO, baisses de production, dégradations de conformité, annulations internes, objectifs mensuels.` : 'Aucune alerte détectée avec les données et les seuils de comparaison disponibles.'}</p></div>
        {pilotage.alerts.length ? <div className="alert-grid">{pilotage.alerts.map(alert => alertCard(alert))}</div> : <div className="production-file-empty">Aucune alerte à afficher. Les alertes nécessitent un mois précédent consécutif avec des données comparables ; les problèmes constatés dans le mois restent visibles ci-dessous.</div>}
      </section>

      <section className="analysis-block">
        <div className="block-heading"><h2>Tendances positives et négatives</h2><p>Évolution globale du Pôle 1 entre le dernier mois analysé et le mois précédent consécutif.</p></div>
        <div className="trend-grid">
          <article className="trend-card positive"><h3>Signaux positifs</h3>{positiveTrends.length ? <ul>{positiveTrends.map((trend, index) => <li key={index}><b>{trend.title}</b><span>{trend.detail}</span></li>)}</ul> : <p className="inline-note"><CircleHelp size={15}/>Aucune tendance positive mesurable sur la période comparée.</p>}</article>
          <article className="trend-card negative"><h3>Signaux négatifs</h3>{negativeTrends.length ? <ul>{negativeTrends.map((trend, index) => <li key={index}><b>{trend.title}</b><span>{trend.detail}</span></li>)}</ul> : <p className="inline-note"><CircleHelp size={15}/>Aucune tendance négative mesurable sur la période comparée.</p>}</article>
        </div>
      </section>

      <section className="analysis-block">
        <div className="block-heading"><h2>Analyse des problèmes par client</h2><p>Clients avec KO ou alerte sur le dernier mois analysé, avec l’équipe concernée et l’action recommandée.</p></div>
        <DataTable headers={['Client', 'Équipe(s)', 'Production', 'Contrôles', 'KO', 'Taux conformité', 'Δ KO', 'Gravité', 'Problème détecté', 'Action recommandée']} rows={clientRows} empty="Aucun problème client détecté sur le dernier mois analysé."/>
      </section>
      <section className="analysis-block">
        <div className="block-heading"><h2>Analyse des problèmes par collaborateur</h2><p>Collaborateurs avec KO, baisse de production ou dégradation de conformité sur la période comparée.</p></div>
        <DataTable headers={['Collaborateur', 'Matricule', 'Équipe', 'Production', 'Δ production', 'Contrôles', 'KO', 'Taux conformité', 'Gravité', 'Problème détecté', 'Action recommandée']} rows={collaboratorRows} empty="Aucun problème collaborateur détecté sur le dernier mois analysé."/>
      </section>
      <section className="analysis-block">
        <div className="block-heading"><h2>Analyse des problèmes par équipe</h2><p>Synthèse des signaux par équipe. Les comparaisons tiennent compte des taux et des moyennes, pas uniquement des volumes.</p></div>
        <DataTable headers={['Équipe', 'Effectif', 'Production', 'Δ production', 'Contrôles', 'KO', 'Taux conformité', 'Annulations', 'Gravité', 'Problème détecté', 'Action recommandée']} rows={teamRows} empty="Aucune équipe à analyser."/>
      </section>

      <section className="analysis-block action-tracker" id="action-tracker">
        <div className="action-tracker-head">
          <div className="block-heading"><h2>Suivi des actions</h2><p>Espace de travail de la Team Leader pour cette session : les actions restent en mémoire dans ce navigateur et ne sont jamais envoyées à un serveur.</p></div>
          <div className="action-tracker-stats" aria-label="Répartition des actions">
            <span className="todo"><i/><b>{actions.filter(action => action.status === 'todo').length}</b> à faire</span>
            <span className="doing"><i/><b>{actions.filter(action => action.status === 'doing').length}</b> en cours</span>
            <span className="done"><i/><b>{actions.filter(action => action.status === 'done').length}</b> terminée(s)</span>
          </div>
        </div>
        <div className="action-composer">
          <div className="action-composer-head">
            <span className="action-composer-icon"><Plus size={16}/></span>
            <div><b>Ajouter une action</b><small>Elle sera placée dans la colonne « À faire » et restera disponible pendant cette session.</small></div>
          </div>
          <form className="action-form" onSubmit={event => { event.preventDefault(); addManualAction() }}>
            <label className="action-field action-field-title"><span>Intitulé de l’action</span><input value={newActionTitle} onChange={event => setNewActionTitle(event.target.value)} placeholder="Ex. Revue qualité client X avec l’équipe 1"/></label>
            <label className="action-field"><span>Responsable</span><select value={newActionOwner} onChange={event => setNewActionOwner(event.target.value)}>{ownerOptions.map(owner => <option key={owner}>{owner}</option>)}</select></label>
            <label className="action-field"><span>Équipe</span><select value={newActionTeam} onChange={event => setNewActionTeam(event.target.value)}><option>Pôle 1</option>{TEAMS.map(team => <option key={team.id}>{team.label}</option>)}</select></label>
            <label className="action-field"><span>Priorité</span><select value={newActionPriority} onChange={event => setNewActionPriority(event.target.value as ActionPriority)}><option>Haute</option><option>Moyenne</option><option>Basse</option></select></label>
            <label className="action-field"><span>Échéance</span><input type="date" value={newActionDue} onChange={event => setNewActionDue(event.target.value)}/></label>
            <button type="submit" className="button-primary"><Plus size={15}/>Ajouter l’action</button>
          </form>
        </div>
        <div className="action-board">
          {actionColumns.map(column => {
            const columnActions = actions.filter(action => action.status === column.status)
            const columnHint = column.status === 'todo' ? 'Actions à démarrer' : column.status === 'doing' ? 'Actions en traitement' : 'Actions clôturées'
            return <div className={`action-column ${column.status}`} key={column.status}>
              <div className="action-column-head">
                <span className={`action-column-dot ${column.status}`}/>
                <div><strong>{column.label}</strong><small>{columnHint}</small></div>
                <span className="action-count">{columnActions.length}</span>
              </div>
              <div className="action-column-body">
                {columnActions.length ? columnActions.map(action => <article className="action-card" key={action.id}>
                  <div className="action-card-top"><span className={`action-priority ${action.priority.toLowerCase()}`}>{action.priority}</span><button className="icon-button" aria-label={`Supprimer l’action ${action.title}`} onClick={() => removeAction(action.id)}><X size={14}/></button></div>
                  <h4>{action.title}</h4>
                  {action.detail && <p>{action.detail}</p>}
                  <div className="action-meta"><span>{action.team}</span><span>{action.owner}</span>{action.dueDate && <span>Échéance {displayDate(action.dueDate)}</span>}</div>
                  <div className="action-card-actions">
                    {action.status === 'todo' && <button className="action-move" onClick={() => moveAction(action.id, 'doing')}>Démarrer</button>}
                    {action.status === 'doing' && <><button className="action-move" onClick={() => moveAction(action.id, 'done')}>Terminer</button><button className="action-move muted" onClick={() => moveAction(action.id, 'todo')}>Remettre à faire</button></>}
                    {action.status === 'done' && <button className="action-move" onClick={() => moveAction(action.id, 'doing')}>Rouvrir</button>}
                  </div>
                </article>) : <div className="action-empty"><span className={`action-empty-dot ${column.status}`}/><span>Aucune action {column.status === 'todo' ? 'à faire' : column.status === 'doing' ? 'en cours' : 'terminée'}.</span></div>}
              </div>
            </div>
          })}
        </div>
      </section>
    </>
  }

  const renderTeams = () => {
    if (!pilotage.months.length) return <>
      <SectionHeader eyebrow="PERFORMANCE COLLECTIVE" title="Équipes & Performance" subtitle="Suivi des trois équipes du Pôle 1, objectifs mensuels calculés à partir de la production importée et comparaisons basées sur les moyennes par collaborateur et les taux."/>
      <ImportEmpty onProduction={()=>productionInput.current?.click()} onReturns={()=>retourInput.current?.click()} onFolder={()=>folderInput.current?.click()}/>
    </>
    const activeTeam = teamPerformances.find(team => team.team.id === selectedTeamId) || teamPerformances[0]
    if (!activeTeam) return null
    const activeReferenceMonth = activeTeam.productionMonths.includes(teamReferenceMonth) ? teamReferenceMonth : activeTeam.referenceMonth
    const refPoint = activeTeam.monthly.find(point => point.month === activeReferenceMonth)
    const refVolume = refPoint?.volume || 0
    const target = activeTeam.monthlyTarget
    const collabTarget = activeTeam.targetPerCollaborator
    const targetDefined = target > 0
    const teamAchieved = targetDefined ? refVolume >= target : null
    const memberIds = new Set(activeTeam.team.members.map(member => member.id.trim().toUpperCase()))
    const teamControls = analysis.controls.filter(item => memberIds.has(item.employeeId.trim().toUpperCase()))
    const teamProduction = analysis.production.filter(item => memberIds.has(item.employeeId.trim().toUpperCase()))
    const teamCancellations = analysis.cancellations.filter(item => memberIds.has(item.employeeId.trim().toUpperCase()))
    const teamAlerts = pilotage.alerts.filter(alert => alert.teamIds.includes(activeTeam.team.id))

    const collabData = activeTeam.collaborators.map(collab => {
      const volume = collab.monthlyVolumes.find(item => item.month === activeReferenceMonth)?.volume || 0
      const achieved = collab.monthlyTarget > 0 ? volume >= collab.monthlyTarget : null
      const achievementPct = collab.monthlyTarget > 0 ? volume / collab.monthlyTarget * 100 : null
      const ecart = collab.monthlyTarget > 0 ? volume - collab.monthlyTarget : null
      return { collab, volume, achieved, achievementPct, ecart }
    })
    const achievedCount = collabData.filter(item => item.achieved === true).length
    const missedCount = collabData.filter(item => item.achieved === false).length
    const collabRows: (string | number | React.ReactNode)[][] = collabData.map(item => [
      <span className="cell-strong">{item.collab.name}</span>, item.collab.displayId, numberLabel(item.volume), item.collab.monthlyTarget > 0 ? numberLabel(item.collab.monthlyTarget, 1) : '—', item.ecart === null ? '—' : `${item.ecart > 0 ? '+' : ''}${numberLabel(item.ecart, 1)}`, item.achievementPct === null ? '—' : pct(item.achievementPct), targetStatusPill(item.achieved),
    ])
    const collabTotalRow: (string | number | React.ReactNode)[] = ['Total équipe', '—', numberLabel(refVolume), targetDefined ? numberLabel(target, 1) : '—', targetDefined ? `${refVolume - target > 0 ? '+' : ''}${numberLabel(refVolume - target, 1)}` : '—', targetDefined ? pct(refVolume / target * 100) : '—', targetStatusPill(teamAchieved)]

    const clientRows = activeTeam.clients.slice(0, 8).map(client => [client.client, numberLabel(client.production), numberLabel(client.controls), numberLabel(client.ok), numberLabel(client.ko), client.conformity === null ? '—' : pct(client.conformity)] as (string | number)[])
    const koReasonRows = activeTeam.koReasons.slice(0, 10).map(item => [item.reason, numberLabel(item.count), item.clients.join(', ') || '—', item.employees.join(', ') || '—'] as (string | number)[])
    const detailRows: (string | number | React.ReactNode)[][] = activeTeam.collaborators.map(collab => [
      <span className="cell-strong">{collab.name}</span>, collab.displayId, numberLabel(collab.production), numberLabel(collab.monthlyAverage, 1), numberLabel(collab.monthlyTarget, 1), numberLabel(collab.controls), numberLabel(collab.ok), numberLabel(collab.ko), collab.conformity === null ? '—' : pct(collab.conformity), numberLabel(collab.cancellations), collab.topClients.slice(0, 3).map(item => `${item.client} (${numberLabel(item.volume)})`).join(' · ') || '—', collab.topKoReasons.slice(0, 3).map(item => `${item.reason} (${item.count})`).join(' · ') || '—',
    ])
    const detailMonthlyRows: (string | number | React.ReactNode)[][] = activeTeam.monthly.map(point => {
      const achieved = targetDefined ? point.volume >= target : null
      return [formatMonthLabel(point.month), point.partial ? `Partiel${point.maxDay ? ` au ${point.maxDay}` : ''}` : 'Complet', numberLabel(point.volume), targetDefined ? numberLabel(target, 1) : '—', targetDefined ? `${point.volume - target > 0 ? '+' : ''}${numberLabel(point.volume - target, 1)}` : '—', targetStatusPill(achieved), numberLabel(point.controls), numberLabel(point.ok), numberLabel(point.ko), point.conformity === null ? '—' : pct(point.conformity), numberLabel(point.cancellations)] as (string | number | React.ReactNode)[]
    })
    const matrixRows: (string | number | React.ReactNode)[][] = activeTeam.collaborators.map(collab => [
      <span className="cell-strong">{collab.name}</span>, collab.displayId, ...activeTeam.productionMonths.map(month => numberLabel(collab.monthlyVolumes.find(item => item.month === month)?.volume || 0)), numberLabel(collab.production),
    ])
    const matrixTotalRow: (string | number | React.ReactNode)[] = activeTeam.productionMonths.length ? ['Total équipe', '—', ...activeTeam.productionMonths.map(month => numberLabel(activeTeam.monthly.find(point => point.month === month)?.volume || 0)), numberLabel(activeTeam.production)] : []
    const comparisonRows: (string | number | React.ReactNode)[][] = teamPerformances.map(team => [
      <span className="cell-strong">{team.team.label}</span>, team.size, numberLabel(team.production), numberLabel(team.monthlyTarget, 1), numberLabel(team.targetPerCollaborator, 1), team.referenceMonth ? formatMonthLabel(team.referenceMonth) : '—', numberLabel(team.referenceVolume), targetStatusPill(team.referenceTargetAchieved), numberLabel(team.controls), numberLabel(team.ok), numberLabel(team.ko), team.conformity === null ? '—' : pct(team.conformity), numberLabel(team.cancellations), numberLabel(team.internalCancellations), team.size ? numberLabel(team.cancellations / team.size, 1) : '—',
    ])

    return <>
      <SectionHeader eyebrow="PERFORMANCE COLLECTIVE · 3 ÉQUIPES" title="Équipes & Performance" subtitle={`Suivi des trois équipes du Pôle 1 · ${teamPerformances.reduce((sum, team) => sum + team.size, 0)} collaborateurs. Les comparaisons tiennent compte des moyennes par collaborateur et des taux, car les effectifs sont différents.`} />
      <section className="team-picker" aria-labelledby="team-picker-title">
        <div className="team-picker-head">
          <div className="team-picker-title">
            <span className="team-picker-icon"><UsersRound size={18}/></span>
            <div><h2 id="team-picker-title">Choisir l’équipe à analyser</h2><p>Cliquez sur une équipe pour afficher son tableau de bord, ses objectifs et ses collaborateurs.</p></div>
          </div>
          <span className="team-picker-badge">{teamPerformances.length} équipes · {teamPerformances.reduce((sum, team) => sum + team.size, 0)} collaborateurs</span>
        </div>
        <div className="team-selector" role="group" aria-label="Choisir une équipe">
          {teamPerformances.map(team => {
            const active = team.team.id === activeTeam.team.id
            const teamNumber = team.team.id.split('-').pop() || team.team.label
            return <button key={team.team.id} type="button" className={`team-select-card ${active ? 'active' : ''}`} style={{ '--team-color': team.team.color } as React.CSSProperties} aria-pressed={active} onClick={() => { setSelectedTeamId(team.team.id); setTeamReferenceMonth(''); setTeamDetailOpen(false) }}>
              <span className="team-select-top">
                <span className="team-select-identity"><span className="team-select-badge">{teamNumber}</span><span><strong>{team.team.label}</strong><small>{team.size} collaborateur{team.size > 1 ? 's' : ''}</small></span></span>
                <span className="team-select-check">{active && <Check size={14}/>}</span>
              </span>
              <span className="team-select-main"><b>{team.targetPerCollaborator > 0 ? numberLabel(team.targetPerCollaborator, 1) : '—'}</b><small>objectif moyen / collaborateur / mois</small></span>
              <span className="team-select-stats">
                <span><small>Conformité</small><b>{team.conformity === null ? '—' : pct(team.conformity)}</b></span>
                <span><small>Production totale</small><b>{numberLabel(team.production)}</b></span>
              </span>
              <span className="team-select-foot">{active ? 'Équipe affichée ci-dessous' : 'Afficher cette équipe'}</span>
            </button>
          })}
        </div>
      </section>

      <div className="team-context-bar">
        <div className="team-context-identity">
          <span className="team-select-badge" style={{ '--team-color': activeTeam.team.color } as React.CSSProperties}>{activeTeam.team.id.split('-').pop()}</span>
          <div><b>{activeTeam.team.label}</b><small>{activeTeam.size} collaborateur(s) : {activeTeam.collaborators.map(collab => collab.name).join(' · ')}</small></div>
        </div>
        <div className="team-context-periods">
          <span className="team-context-label"><CalendarDays size={13}/>Mois analysés</span>
          <div className="team-period-chips">{pilotage.months.map(info => <span key={info.key} className={`team-period-chip ${info.partial ? 'partial' : ''}`} title={`${info.label}${info.partial ? ` — mois partiel${info.maxDay ? ` (données arrêtées au ${info.maxDay})` : ''}` : ''}`}>{formatMonthShort(info.key)}{info.partial ? '*' : ''}</span>)}</div>
          {pilotage.months.some(info => info.partial) && <small className="team-context-legend">* mois partiel non extrapolé</small>}
        </div>
      </div>

      <div className="metric-grid">
        <Metric label="Production totale" value={numberLabel(activeTeam.production)} note={`${activeTeam.productionMonths.length} mois de production • ${activeTeam.size} collaborateurs`} icon={BriefcaseBusiness}/>
        <Metric label="Objectif mensuel équipe" value={targetDefined ? numberLabel(target, 1) : '—'} note={activeTeam.targetBasisMonths.length ? `Moyenne des mois : ${activeTeam.targetBasisMonths.map(formatMonthLabel).join(', ')}` : 'Aucune production pour calculer l’objectif'} icon={Gauge} tone="sand"/>
        <Metric label="Moyenne / collaborateur" value={collabTarget > 0 ? numberLabel(collabTarget, 1) : '—'} note="Objectif individuel mensuel (même pour tous)" icon={UsersRound}/>
        <Metric label="Contrôles" value={numberLabel(activeTeam.controls)} note={`${numberLabel(activeTeam.ok)} OK • ${numberLabel(activeTeam.ko)} KO • ${numberLabel(activeTeam.pending)} à statuer`} icon={ClipboardCheck}/>
        <Metric label="Taux de conformité" value={activeTeam.conformity === null ? '—' : pct(activeTeam.conformity)} note={`${numberLabel(activeTeam.ok)} OK / ${numberLabel(activeTeam.ok + activeTeam.ko)} évalués`} icon={ShieldCheck} tone="sage"/>
        <Metric label="KO" value={numberLabel(activeTeam.ko)} note={`Sur ${numberLabel(activeTeam.controls)} contrôles`} icon={AlertCircle} tone="rose"/>
        <Metric label="Annulations" value={numberLabel(activeTeam.cancellations)} note={`${numberLabel(activeTeam.internalCancellations)} interne(s) • ${activeTeam.size ? numberLabel(activeTeam.cancellations / activeTeam.size, 1) : '—'} / collaborateur`} icon={Undo2} tone="sand"/>
      </div>

      <section className="target-panel">
        <div className="target-head">
          <div><span className="eyebrow">OBJECTIF MENSUEL D’ÉQUIPE</span><h2>{activeTeam.team.label} · objectif de {targetDefined ? numberLabel(target, 1) : '—'} volumes / mois</h2><p>Objectif calculé à partir de la moyenne des volumes mensuels de l’équipe sur {activeTeam.targetBasisMonths.length ? activeTeam.targetBasisMonths.map(formatMonthLabel).join(', ') : '—'} (mois complets privilégiés), réparti sur {activeTeam.size} collaborateur(s) : <b>{collabTarget > 0 ? numberLabel(collabTarget, 1) : '—'} volumes / collaborateur / mois</b>. Chaque collaborateur est comparé au même objectif mensuel.</p></div>
          <label className="target-month-select"><span>Mois de référence</span><select aria-label="Mois de référence de l’équipe" value={activeReferenceMonth} onChange={event => setTeamReferenceMonth(event.target.value)} disabled={!activeTeam.productionMonths.length}>{activeTeam.productionMonths.length ? activeTeam.productionMonths.map(month => { const point = activeTeam.monthly.find(item => item.month === month); return <option key={month} value={month}>{formatMonthLabel(month)}{point?.partial ? ` (partiel${point.maxDay ? ` au ${point.maxDay}` : ''})` : ''}</option> }) : <option value="">Aucun mois de production</option>}</select></label>
        </div>
        <div className="target-stats">
          <div className="target-stat"><span>Objectif mensuel équipe</span><b>{targetDefined ? numberLabel(target, 1) : '—'}</b><small>Moyenne mensuelle de référence</small></div>
          <div className="target-stat"><span>Objectif par collaborateur</span><b>{collabTarget > 0 ? numberLabel(collabTarget, 1) : '—'}</b><small>Pour {activeTeam.size} collaborateur(s)</small></div>
          <div className="target-stat"><span>Réalisé — {activeReferenceMonth ? formatMonthLabel(activeReferenceMonth) : 'mois sélectionné'}</span><b>{numberLabel(refVolume)}</b><small>{targetDefined ? `${refVolume - target > 0 ? '+' : ''}${numberLabel(refVolume - target, 1)} vs objectif` : 'Objectif non calculable'}{refPoint?.partial ? ` · mois partiel${refPoint.maxDay ? ` au ${refPoint.maxDay}` : ''}` : ''}</small></div>
        </div>
        <div className="target-summary-line">{targetStatusPill(teamAchieved)}<span><b>{achievedCount}</b> collaborateur(s) atteignent l’objectif · <b>{missedCount}</b> ne l’atteignent pas{refPoint?.partial ? ' · mois partiel non proratisé, statut indicatif' : ''}.</span></div>
        <DataTable headers={['Collaborateur', 'Matricule', 'Volume du mois', 'Objectif mensuel', 'Écart', 'Taux d’atteinte', 'Statut']} rows={collabRows} totalRow={collabTotalRow} empty="Aucun collaborateur dans cette équipe."/>
        <p className="inline-note"><CircleHelp size={15}/>L’objectif mensuel correspond à la moyenne des volumes mensuels de l’équipe divisée par son effectif. Les comparaisons entre équipes utilisent cette moyenne par collaborateur et les taux, jamais les seuls volumes totaux. Un mois partiel n’est pas extrapolé.</p>
      </section>

      <div className="chart-grid">
        <ChartCard title="Évolution mensuelle de la production" subtitle={`Production réalisée vs objectif mensuel (${targetDefined ? numberLabel(target, 1) : '—'} volumes)`}><TeamMonthlyProductionChart monthly={activeTeam.monthly} target={target}/></ChartCard>
        <ChartCard title="Statuts des contrôles" subtitle={`Contrôles RETOUR de ${activeTeam.team.label} sur toutes les périodes importées`}><StatusChart controls={teamControls}/></ChartCard>
        <ChartCard title="Annulations par source" subtitle={`Annulations de ${activeTeam.team.label} sur toutes les périodes importées`}><CancellationSourceChart cancellations={teamCancellations}/></ChartCard>
        <ChartCard title="Motifs de KO" subtitle={`Motifs de non-conformité de ${activeTeam.team.label}`}><ReasonsChart controls={teamControls}/></ChartCard>
      </div>

      <section className="analysis-block">
        <div className="block-heading"><h2>Principaux clients — {activeTeam.team.label}</h2><p>8 principaux clients par volume de production, avec contrôles et taux de conformité.</p></div>
        <DataTable headers={['Client', 'Production', 'Contrôles', 'OK', 'KO', 'Taux conformité']} rows={clientRows} empty="Aucune donnée client pour cette équipe."/>
      </section>
      <section className="analysis-block">
        <div className="block-heading"><h2>Principaux motifs de KO — {activeTeam.team.label}</h2><p>Motifs de KO les plus fréquents, clients et collaborateurs concernés.</p></div>
        <DataTable headers={['Motif', 'KO', 'Clients concernés', 'Collaborateurs concernés']} rows={koReasonRows} empty="Aucun KO enregistré pour cette équipe."/>
      </section>
      <section className="analysis-block">
        <div className="block-heading"><h2>Alertes et difficultés — {activeTeam.team.label}</h2><p>Alertes du Pilotage rattachées à cette équipe, à ses collaborateurs ou aux clients qu’elle traite. Les alertes de variation nécessitent un mois précédent comparable.</p></div>
        {teamAlerts.length ? <div className="alert-grid">{teamAlerts.map(alert => alertCard(alert))}</div> : <div className="production-file-empty">Aucune alerte spécifique pour cette équipe avec les données disponibles.</div>}
      </section>

      <section className="analysis-block">
        <div className="team-detail-head">
          <div className="block-heading"><h2>Fiche détaillée — {activeTeam.team.label}</h2><p>Détail par collaborateur, évolution mensuelle, atteinte des objectifs et production mensuelle par collaborateur.</p></div>
          <button className="button-secondary" onClick={() => setTeamDetailOpen(open => !open)} aria-expanded={teamDetailOpen}>{teamDetailOpen ? 'Masquer la fiche détaillée' : 'Afficher la fiche détaillée'}<ChevronDown size={15}/></button>
        </div>
        {teamDetailOpen && <>
          <div className="block-heading team-subhead"><h3>Détail des collaborateurs</h3><p>Volumes, contrôles, annulations, principaux clients et motifs de KO sur toutes les périodes importées.</p></div>
          <DataTable headers={['Collaborateur', 'Matricule', 'Production totale', 'Moyenne mensuelle', 'Objectif mensuel', 'Contrôles', 'OK', 'KO', 'Taux conformité', 'Annulations', 'Principaux clients', 'Motifs de KO principaux']} rows={detailRows} empty="Aucun collaborateur dans cette équipe."/>
          <div className="block-heading team-subhead"><h3>Évolution mensuelle et objectif</h3><p>Production, objectif mensuel et contrôle de l’atteinte pour chaque mois de production. Les mois partiels ne sont pas proratisés : leur statut d’atteinte est indicatif.</p></div>
          <DataTable headers={['Mois', 'Statut', 'Production', 'Objectif', 'Écart', 'Objectif atteint', 'Contrôles', 'OK', 'KO', 'Taux conformité', 'Annulations']} rows={detailMonthlyRows} empty="Aucun mois de production pour cette équipe."/>
          <div className="block-heading team-subhead"><h3>Production mensuelle par collaborateur</h3><p>Volume produit par collaborateur et par mois, avec total équipe.</p></div>
          <DataTable headers={['Collaborateur', 'Matricule', ...activeTeam.productionMonths.map(formatMonthLabel), 'Total']} rows={matrixRows} totalRow={matrixTotalRow.length ? matrixTotalRow : undefined} empty="Aucune production par collaborateur."/>
        </>}
      </section>

      <section className="analysis-block team-comparison-section">
        <div className="block-heading"><h2>Comparaison des trois équipes</h2><p>Les effectifs sont différents : la comparaison met en avant la moyenne mensuelle par collaborateur, les taux de conformité et les annulations par collaborateur plutôt que les volumes totaux.</p></div>
        <div className="chart-grid">
          <ChartCard title="Moyenne mensuelle par collaborateur" subtitle="Objectif mensuel moyen par collaborateur (base : mois complets)"><TeamComparisonChart teams={teamPerformances}/></ChartCard>
          <ChartCard title="Taux de conformité par équipe" subtitle="OK / (OK + KO) sur les contrôles RETOUR importés"><TeamConformityChart teams={teamPerformances}/></ChartCard>
        </div>
        <DataTable headers={['Équipe', 'Effectif', 'Production totale', 'Objectif mensuel équipe', 'Moyenne mensuelle / collaborateur', 'Mois de référence', 'Volume mois de référence', 'Objectif atteint', 'Contrôles', 'OK', 'KO', 'Taux conformité', 'Annulations', 'dont internes', 'Annulations / collaborateur']} rows={comparisonRows} empty="Aucune équipe à comparer."/>
      </section>
    </>
  }

  const renderAnomalies = () => <><SectionHeader eyebrow="QUALITÉ DES DONNÉES" title="Anomalies à vérifier" subtitle={`${anomalyFiles} fichier(s) ou source(s) concernés • ${filteredIssues.length} anomalie(s) détectée(s).`}/><div className="anomaly-summary"><span><FileSpreadsheet size={16}/>{sheets.length} feuille(s) importée(s)</span><span><CheckCircle2 size={16}/>{recognizedFiles} fichier(s) reconnu(s)</span><span><AlertCircle size={16}/>{filteredIssues.length} anomalie(s)</span></div><DataTable headers={['Fichier','Ligne','Anomalie','Détail']} rows={filteredIssues.map(issue=>[issue.source,issue.row??'—',issue.type,issue.detail])} empty="Aucune anomalie recensée. Les correspondances sont déterminées à partir de colonnes exactes ou de votre table de référence."/></>
  const renderSettings = () => <><SectionHeader eyebrow="CONFIGURATION DE SESSION" title="Paramètres du Pôle 1" subtitle="Les paramètres restent dans la mémoire de cette session et ne sont pas envoyés à un serveur."/>{productionFilesPanel()}{retourFilesPanel()}{sheets.length>0&&<div className="settings-import-actions"><button className="button-secondary" onClick={()=>productionInput.current?.click()}><Plus size={15}/>Ajouter des fichiers de production</button><button className="button-secondary" onClick={()=>retourInput.current?.click()}><Plus size={15}/>Ajouter des fichiers RETOUR</button><button className="button-secondary" onClick={()=>folderInput.current?.click()}><FolderOpen size={15}/>Ajouter un dossier ou ZIP</button>{folderActions()}</div>}<div className="settings-grid"><section className="settings-card"><div className="settings-card-heading"><div className="metric-icon sage"><UsersRound size={17}/></div><div><h2>Collaborateurs Pôle 1</h2><p>Le matricule est la clé principale. Les 12 profils de référence sont préremplis et modifiables.</p></div></div><div className="employee-editor"><div className="employee-editor-label"><span>Matricule</span><span>Nom</span><span>Prénom</span></div>{employees.map((employee,index)=><div className="employee-editor-row" key={index}><span className="row-number">{String(index+1).padStart(2,'0')}</span><input aria-label={`Matricule ${index+1}`} value={employee.id} onChange={e=>updateEmployee(index,'id',e.target.value)} placeholder="Matricule"/><input aria-label={`Nom ${index+1}`} value={employee.name} onChange={e=>updateEmployee(index,'name',e.target.value)} placeholder="Nom"/><input aria-label={`Prénom ${index+1}`} value={employee.firstName||''} onChange={e=>updateEmployee(index,'firstName',e.target.value)} placeholder="Prénom"/></div>)}</div></section><section className="settings-card"><div className="settings-card-heading"><div className="metric-icon"><BriefcaseBusiness size={17}/></div><div><h2>Correspondance des clients</h2><p>Associez un nom de fichier ou une variante à la raison sociale utilisée dans la production.</p></div></div><textarea className="alias-input" value={aliasesText} onChange={event=>updateAliases(event.target.value)} placeholder={'Exemple :\nACME RETOUR;ACME GROUPE\nAcme Intérim;ACME GROUPE'} rows={7}/><div className="input-hint"><CircleHelp size={14}/>Le client d’un retour est lu dans le nom du fichier, puis rapproché de la raison sociale. Pour un cas ambigu : « extrait du fichier;RAISON SOCIALE », ou la même correspondance dans lib/client-name.ts.</div></section></div>{sheets.length>0&&<section className="settings-card mappings-card"><div className="settings-card-heading"><div className="metric-icon"><SlidersHorizontal size={17}/></div><div><h2>Vérifier les colonnes détectées</h2><p>Corrigez les associations avant de vous fier aux résultats.</p></div></div><div className="mapping-list">{sheets.map((sheet,index)=><details className="mapping-item" key={`${sheet.source}-${sheet.sheet}-${index}`} open={sheet.missing.length>0||sheet.kind==='unknown'}><summary><span><FileSpreadsheet size={16}/>{sheet.source} · {sheet.sheet||'Classeur'} <i className={`file-kind ${sheet.kind}`}>{sheet.kind==='production'?'Production':sheet.kind==='control'?'Retour':sheet.kind==='cancellation'?'Annulations':sheet.kind==='ignored'?'Ignorée':sheet.kind==='shortcut'?'Raccourci OneDrive':'Non reconnu'}</i></span></summary><div className="mapping-toolbar">{sheet.kind==='shortcut'?<span className="mapping-kind-note">{sheet.originSource?`Raccourci .url : ${sheet.originSource}`:'Raccourci .url'}</span>:<label>Type de feuille<select value={sheet.kind} onChange={event=>updateKind(index,event.target.value as ParsedSheet['kind'])}><option value="unknown">Non reconnu</option><option value="production">Production Pôle 1</option><option value="control">RETOUR / contrôle</option><option value="cancellation">Annulations</option></select></label>}<button className="icon-button" aria-label={`Retirer ${sheet.source}`} onClick={()=>removeSheet(index)}><X size={15}/></button></div>{sheet.kind==='ignored'||sheet.kind==='shortcut'?<p className="mapping-warning">{sheet.note||'Feuille non exploitée dans cette version du reporting.'}{sheet.kind==='shortcut'&&<span className="shortcut-actions inline">{sheet.originalLink&&<a className="shortcut-link" href={sheet.originalLink} target="_blank" rel="noreferrer">Ouvrir le lien</a>}{sheet.link&&<a className="shortcut-link primary" href={sheet.link} target="_blank" rel="noreferrer">Télécharger le classeur</a>}</span>}</p>:sheet.headerRow<0?<p className="mapping-warning">En-têtes non détectés. Vérifiez que le fichier contient une ligne de titres dans les 40 premières lignes.</p>:<div className="mapping-grid">{mapFields.filter(([key])=>sheet.kind==='unknown'||(sheet.kind==='production'?['client','cs','employee','employeeId','firstName','lastName','date','volume','contract'].includes(key):sheet.kind==='cancellation'?['date','employee','employeeId','firstName','lastName','cs','client','source','cancellationReason','correctiveAction','cancelledContract','newContract'].includes(key):['client','employee','employeeId','firstName','lastName','date','contract','interim','status','reason','comment'].includes(key))).map(([key,label])=><label key={key}>{label}<select value={sheet.mapping[key]||''} onChange={event=>updateMapping(index,key,event.target.value)}><option value="">Non associé</option>{sheet.headers.map((header,i)=><option key={`${header}-${i}`} value={header}>{header||`Colonne ${i+1}`}</option>)}</select></label>)}</div>}</details>)}</div></section>}</>

  const negativeAlertCount = pilotage.alerts.filter(alert => alert.severity !== 'positive').length
  const selectedView = section==='Valider l’analyse'?renderValidation():section==='Vue d’ensemble'?renderOverview():section==='Pilotage & Décision'?renderPilotage():section==='Équipes & Performance'?renderTeams():section==='Production'?renderProduction():section==='Analyse multi-mois'?renderMultiMonth():section==='Clients'?renderClients():section==='Collaborateurs'?renderEmployees():section==='Motifs KO'?renderReasons():section==='Détail des contrôles'?renderDetails():section==='Annulations'?renderCancellations():section==='Anomalies'?renderAnomalies():renderSettings()
  const body = !validated && sheets.length && section!=='Paramètres' && section!=='Valider l’analyse' ? renderValidation() : selectedView
  return <main className="app-shell"><aside className={`sidebar ${mobileNavOpen?'sidebar-open':''}`} id="primary-navigation"><a className="brand" href="#top"><span className="brand-mark"><ShieldCheck size={21}/></span><span><b>Cap Conformité</b><small>CENTRE DE GESTION CONTRATS</small></span></a><nav aria-label="Navigation principale">{navGroups.map(group => <div className="nav-group" key={group.label}><span className="nav-group-label">{group.label}</span><div className="nav-group-items">{group.items.map(item => <button key={item.name} type="button" className={`nav-item ${section === item.name ? 'active' : ''}`} aria-current={section === item.name ? 'page' : undefined} onClick={() => goToSection(item.name)}><item.icon size={16}/><span>{item.name}</span>{item.name === 'Pilotage & Décision' && negativeAlertCount > 0 && <i className="nav-count">{negativeAlertCount}</i>}</button>)}</div></div>)}</nav><div className="sidebar-bottom"><div className="team-chip"><span className="team-avatar">P1</span><span><b>Équipe Pôle 1 · ISLAND ESCAPE</b><small>Gestion des contrats RH</small></span><ChevronDown size={15}/></div><div className="local-badge"><span/><span>Traitement local activé</span></div></div></aside>{mobileNavOpen&&<button className="sidebar-backdrop" aria-label="Fermer la navigation" onClick={()=>{setMobileNavOpen(false);mobileMenuRef.current?.focus()}}/>}<div className="workspace" id="top"><header className="topbar"><button ref={mobileMenuRef} className="mobile-menu" aria-label={mobileNavOpen?'Fermer la navigation':'Ouvrir la navigation'} aria-expanded={mobileNavOpen} aria-controls="primary-navigation" onClick={()=>setMobileNavOpen(open=>!open)}><Menu size={19}/></button><div className="breadcrumb">Reporting <span>/</span> <b>{section}</b></div><div className="topbar-right"><span className="topbar-scope"><span/> Pôle 1 · ISLAND ESCAPE · {productionScopeLabel}</span><button type="button" className="logout-button" onClick={handleLogout} disabled={loggingOut} aria-label="Se déconnecter"><LogOut size={15}/><span>{loggingOut ? 'Déconnexion…' : 'Déconnexion'}</span></button><button className="top-icon" aria-label="Annonces"><Bell size={17}/></button><div className="profile-menu" ref={profileMenuRef}><button ref={profileButtonRef} type="button" className={`avatar-button ${profileMenuOpen ? 'open' : ''} ${section === 'Anomalies' || section === 'Paramètres' ? 'active' : ''}`} aria-label="Ouvrir le menu du responsable — Meryeme" aria-haspopup="menu" aria-expanded={profileMenuOpen} aria-controls="profile-menu" onClick={() => setProfileMenuOpen(open => !open)}>M</button>{profileMenuOpen && <div className="profile-dropdown" id="profile-menu" role="menu" aria-label="Menu du responsable"><div className="profile-dropdown-head"><span className="profile-dropdown-avatar">M</span><div><b>Meryeme</b><small>Responsable d’équipe · Pôle 1</small></div></div><span className="profile-dropdown-section">Administration</span><button type="button" role="menuitem" className={`profile-menu-item ${section === 'Anomalies' ? 'active' : ''}`} onClick={() => goToSection('Anomalies')}><span className="profile-menu-icon"><AlertCircle size={16}/></span><span className="profile-menu-text"><b>Anomalies</b><small>Qualité et cohérence des données</small></span>{analysis.issues.length > 0 && <i className="nav-count">{analysis.issues.length}</i>}</button><button type="button" role="menuitem" className={`profile-menu-item ${section === 'Paramètres' ? 'active' : ''}`} onClick={() => goToSection('Paramètres')}><span className="profile-menu-icon"><Settings2 size={16}/></span><span className="profile-menu-text"><b>Paramètres</b><small>Collaborateurs, clients et correspondances</small></span></button><span className="profile-dropdown-section">Session</span><button type="button" role="menuitem" className="profile-menu-item logout" onClick={handleLogout} disabled={loggingOut}><span className="profile-menu-icon"><LogOut size={16}/></span><span className="profile-menu-text"><b>Se déconnecter</b><small>Fermer la session sécurisée</small></span></button></div>}</div></div></header><div className="page-content">{body}{message&&<div className="toast-message" role="status"><Check size={15}/>{message}<button aria-label="Fermer le message" onClick={()=>setMessage('')}><X size={15}/></button></div>}</div></div>
    <input ref={productionInput} aria-label="Ajouter des fichiers de production" type="file" accept=".xlsx,.xls,.xlsm,.csv,.url" multiple hidden onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void importFiles(files)}}/><input ref={retourInput} aria-label="Ajouter des fichiers RETOUR" type="file" accept=".xlsx,.xls,.xlsm,.csv,.zip,.url" multiple hidden onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void importFiles(files)}}/><input ref={folderInput} aria-label="Ajouter un dossier de fichiers" type="file" accept=".xlsx,.xls,.xlsm,.csv,.url" multiple hidden {...{webkitdirectory:'',directory:''} as React.InputHTMLAttributes<HTMLInputElement>} onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void importFiles(files)}}/>
    {busy&&<div className="processing-overlay" role="status"><div className="processing-card"><LoaderCircle className="spin" size={30}/><strong>Analyse des fichiers dans le navigateur</strong><span>{progress}% traité</span><div className="progress-track"><i style={{width:`${progress}%`}}/></div></div></div>}
  </main>
}

function ChartCard({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}) {
  const cardRef = useRef<HTMLElement>(null)
  const [canExport, setCanExport] = useState(false)
  const [exporting, setExporting] = useState<'png' | 'svg' | ''>('')
  const [exportError, setExportError] = useState('')

  useEffect(() => {
    const node = cardRef.current
    if (!node) return
    const update = () => setCanExport(Boolean(node.querySelector('svg.recharts-surface')))
    update()
    const observer = new MutationObserver(update)
    observer.observe(node, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])

  const handleExport = async (format: 'png' | 'svg') => {
    const node = cardRef.current
    if (!node || exporting) return
    setExportError('')
    setExporting(format)
    try {
      await downloadChart(node, { title, subtitle, format })
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export impossible.')
    } finally {
      setExporting('')
    }
  }

  return <section ref={cardRef} className="chart-card">
    <div className="chart-card-heading">
      <div><h2>{title}</h2><p>{subtitle}</p></div>
      {canExport && <div className="chart-export-actions">
        <button type="button" className="chart-export-btn" onClick={() => handleExport('png')} disabled={Boolean(exporting)} aria-label={`Télécharger « ${title} » en PNG haute résolution`} title="Télécharger en PNG (haute résolution)"><ImageDown size={14}/><span>{exporting === 'png' ? '…' : 'PNG'}</span></button>
        <button type="button" className="chart-export-btn" onClick={() => handleExport('svg')} disabled={Boolean(exporting)} aria-label={`Télécharger « ${title} » en SVG vectoriel`} title="Télécharger en SVG (vectoriel, qualité illimitée)"><FileCode2 size={14}/><span>{exporting === 'svg' ? '…' : 'SVG'}</span></button>
      </div>}
    </div>
    {exportError && <p className="chart-export-error" role="alert">{exportError}</p>}
    {children}
  </section>
}
function ImportEmpty({onProduction,onReturns,onFolder}:{onProduction:()=>void;onReturns:()=>void;onFolder:()=>void}) {return <section className="import-panel"><div className="import-intro"><span className="import-icon"><FileSpreadsheet size={22}/></span><div><span className="eyebrow">DÉMARRER UNE ANALYSE</span><h2>Vos données, votre navigateur</h2><p>Importez un ou plusieurs mois de production et les retours clients. Rien n’est téléversé.</p></div></div><div className="import-steps"><button className="import-step" onClick={onProduction}><span className="step-icon"><FileSpreadsheet size={19}/></span><span><b>1. Fichiers de production</b><small>Un ou plusieurs mois · Excel ou CSV · Pôle 1</small></span><CloudUpload size={19}/></button><div className="step-connector"/><button className="import-step" onClick={onFolder}><span className="step-icon"><FolderOpen size={19}/></span><span><b>2. Dossier des retours</b><small>Sélectionner un répertoire complet</small></span><CloudUpload size={19}/></button><div className="step-connector"/><button className="import-step" onClick={onReturns}><span className="step-icon"><Plus size={19}/></span><span><b>Ou sélectionner plusieurs fichiers</b><small>Excel, CSV ou une archive ZIP</small></span><CloudUpload size={19}/></button></div><div className="import-foot"><span><ShieldCheck size={15}/>Analyse locale, sans stockage</span><span>En-têtes détectés automatiquement</span><span>OneDrive : synchronisez le dossier partagé puis importez-le en une seule fois</span></div></section>}
