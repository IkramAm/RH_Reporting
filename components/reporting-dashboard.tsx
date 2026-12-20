'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowDownToLine, BadgeCheck, Bell, BriefcaseBusiness, CalendarDays, Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardCheck, CloudUpload, FileSpreadsheet, Filter, FolderOpen, Gauge, LayoutDashboard, ListFilter, LoaderCircle, Menu, Plus, RefreshCw, Search, Settings2, ShieldCheck, SlidersHorizontal, UsersRound, X } from 'lucide-react'
import { buildAnalysis } from '@/lib/reporting-analysis'
import { formatMonthLabel, formatMonthShort, formatPeriodRange, monthKeyOfDate, recordPeriod, sheetMonths } from '@/lib/production-period'
import { clearSavedFolder, collectFolderFiles, loadSavedFolder, pickFolder, saveFolder, canPickFolder, type FsDirectoryHandle } from '@/lib/synced-folder'
import type { Analysis, Control, Employee, Issue, ParsedSheet, Production } from '@/lib/reporting-types'
import { ClientChart, ClientComplianceChart, DailyProductionChart, EmployeeComplianceChart, EmployeeKoChart, MonthlyClientChart, MonthlyEmployeeChart, MonthlyVolumeChart, ProductionTrendChart, ReasonsChart, ReasonTrendChart, StatusChart, TrendChart } from './reporting-charts'

type Section = 'Vue d’ensemble' | 'Valider l’analyse' | 'Production' | 'Analyse multi-mois' | 'Clients' | 'Collaborateurs' | 'Motifs KO' | 'Détail des contrôles' | 'Anomalies' | 'Paramètres'
const nav: { name: Section; icon: typeof LayoutDashboard }[] = [
  { name: 'Vue d’ensemble', icon: LayoutDashboard }, { name: 'Valider l’analyse', icon: CheckCircle2 }, { name: 'Production', icon: BriefcaseBusiness }, { name: 'Analyse multi-mois', icon: CalendarDays }, { name: 'Clients', icon: BriefcaseBusiness }, { name: 'Collaborateurs', icon: UsersRound }, { name: 'Motifs KO', icon: ListFilter }, { name: 'Détail des contrôles', icon: ClipboardCheck }, { name: 'Anomalies', icon: AlertCircle }, { name: 'Paramètres', icon: Settings2 },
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
  ['client', 'Client'], ['cs', 'CS / Pôle'], ['employee', 'Collaborateur'], ['employeeId', 'Matricule'], ['firstName', 'Prénom'], ['lastName', 'Nom'], ['date', 'Date'], ['volume', 'Volume'], ['contract', 'N° contrat'], ['interim', 'N° intérimaire'], ['status', 'Statut'], ['reason', 'Motif'], ['comment', 'Commentaire'],
] as const
function missingFields(kind: ParsedSheet['kind'], mapping: Record<string, string>) {
  if (kind === 'unknown' || kind === 'ignored' || kind === 'cancellation' || kind === 'shortcut') return []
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
  return <><div className="table-toolbar"><label className="search-box"><Search size={16}/><input aria-label="Rechercher dans le tableau" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Rechercher dans toutes les colonnes…"/></label><span className="table-result-count">{visibleRows.length} / {rows.length} ligne(s)</span></div><div className="table-scroll"><table><thead><tr>{headers.map((header,index)=><th key={header} aria-sort={sort?.column===index?sort.direction:'none'}><button className="table-sort" onClick={()=>setSort(current=>current?.column===index?{column:index,direction:current.direction==='ascending'?'descending':'ascending'}:{column:index,direction:'ascending'})}>{header}<ChevronDown size={13}/></button></th>)}</tr><tr className="column-filter-row">{headers.map((header,index)=><th key={header}><input aria-label={`Filtrer la colonne ${header}`} value={columnFilters[index]||''} onChange={event=>setColumnFilters(current=>({...current,[index]:event.target.value}))} placeholder="Filtrer…"/></th>)}</tr></thead><tbody>{visibleRows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody>{totalRow&&<tfoot className="table-total-row"><tr>{totalRow.map((cell,j)=><td key={j}>{cell}</td>)}</tr></tfoot>}</table></div></>
}

function statusPill(status: string) { return <span className={`status-pill ${status === 'OK' ? 'is-ok' : status === 'KO' ? 'is-ko' : 'is-pending'}`}><i/>{status}</span> }

export function ReportingDashboard() {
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
  const [periodMode, setPeriodMode] = useState<'all' | 'month' | 'range' | 'compare'>('all')
  const [selectedMonth, setSelectedMonth] = useState('')
  const [rangeStartMonth, setRangeStartMonth] = useState('')
  const [rangeEndMonth, setRangeEndMonth] = useState('')
  const [compareMonths, setCompareMonths] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [exporting, setExporting] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const productionInput = useRef<HTMLInputElement>(null)
  const retourInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const mobileMenuRef = useRef<HTMLButtonElement>(null)
  const folderHandleRef = useRef<FsDirectoryHandle | null>(null)
  const syncedSourcesRef = useRef<Set<string>>(new Set())
  const [folderName, setFolderName] = useState('')
  const [canPick, setCanPick] = useState(false)

  useEffect(() => {
    setCanPick(canPickFolder())
    void loadSavedFolder().then(handle => { if (handle) { folderHandleRef.current = handle; setFolderName(handle.name) } })
  }, [])

  const aliases = useMemo(() => Object.fromEntries(aliasesText.split('\n').map(line=>line.split(/[;=]/).map(value=>value.trim())).filter(parts=>parts.length>=2&&parts[0]&&parts[1]).map(([alias,canonical])=>[alias,canonical])), [aliasesText])
  const analysis: Analysis = useMemo(() => buildAnalysis(sheets, employees.filter(item=>item.id.trim()&&item.name.trim()), aliases), [sheets, employees, aliases])
  const clients = [...new Set([...analysis.production.map(item=>item.client),...analysis.controls.map(item=>item.client)])].sort()
  const collaborators = [...new Set([...analysis.production.map(item=>`${item.employeeId} — ${item.employee}`),...analysis.controls.map(item=>`${item.employeeId} — ${item.employee}`)])].sort()
  const productionMonths = useMemo(() => [...new Set(analysis.productionFiles.flatMap(file => file.months))].sort(), [analysis.productionFiles])
  const availableMonths = useMemo(() => {
    const months = new Set<string>(productionMonths)
    for (const item of analysis.production) if (item.monthKey) months.add(item.monthKey)
    for (const item of analysis.centreProduction) if (item.monthKey) months.add(item.monthKey)
    for (const item of analysis.controls) { const month = monthKeyOfDate(item.date); if (month) months.add(month) }
    return [...months].sort()
  }, [productionMonths, analysis.production, analysis.centreProduction, analysis.controls])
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
      const importedFiles = new Set(next.filter(sheet=>sheet.kind==='production'||sheet.kind==='control').map(sheet=>baseKey(sheet.source)))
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
      setMessage(`${importedNext.filter(sheet=>sheet.kind==='control').length} feuille(s) retour analysée(s) • ${importedNext.filter(sheet=>sheet.kind==='production').length} feuille(s) production • ${importedNext.filter(sheet=>sheet.kind==='shortcut').length} raccourci(s) OneDrive • ${importedNext.filter(sheet=>sheet.kind==='ignored'||sheet.kind==='cancellation').length} feuille(s) ignorée(s)${skipIncomingSources.size?` • ${skipIncomingSources.size} fichier(s) ignoré(s) comme doublon`:''}`)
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
    setSheets(current => current.filter(sheet => sheet.source !== source || sheet.kind === 'control'))
    setMessage(`Fichier de production retiré : ${displayName(source)}`)
  }
  const resetProductionFiles = () => {
    if (!analysis.productionFiles.length) return
    if (!window.confirm('Retirer tous les fichiers de production importés ? Les fichiers RETOUR seront conservés.')) return
    setValidated(false)
    setSheets(current => {
      const sources = new Set(current.filter(sheet => sheet.kind === 'production').map(sheet => sheet.source))
      return current.filter(sheet => !sources.has(sheet.source) || sheet.kind === 'control')
    })
    setPeriodMode('all'); setSelectedMonth(''); setRangeStartMonth(''); setRangeEndMonth(''); setCompareMonths([])
    setMessage('Fichiers de production réinitialisés. Les fichiers RETOUR sont conservés.')
  }
  const reset = () => { setSheets([]); setValidated(false); setEmployees(defaultEmployees.map(employee => ({ ...employee }))); setAliasesText(''); setClientFilter('Tous les clients'); setEmployeeFilter('Tous les collaborateurs'); setStatusFilter('Tous les statuts'); setMotifFilter('Tous les motifs'); setPeriodMode('all'); setSelectedMonth(''); setRangeStartMonth(''); setRangeEndMonth(''); setCompareMonths([]); folderHandleRef.current=null; syncedSourcesRef.current=new Set(); setFolderName(''); void clearSavedFolder(); setMessage('Session réinitialisée. Les fichiers n’ont jamais quitté votre navigateur.') }
  const updateEmployee = (index: number, key: keyof Employee, value: string) => { setValidated(false); setEmployees(current=>current.map((employee,i)=>i===index?{...employee,[key]:value}:employee)) }
  const updateMapping = (sheetIndex: number, field: string, column: string) => { setValidated(false); setSheets(current=>current.map((sheet,i)=>{ if(i!==sheetIndex)return sheet; const mapping={...sheet.mapping,[field]:column}; return {...sheet,mapping,missing:missingFields(sheet.kind,mapping)} })) }
  const updateKind = (sheetIndex: number, kind: ParsedSheet['kind']) => { setValidated(false); setSheets(current=>current.map((sheet,i)=>i===sheetIndex?{...sheet,kind,missing:missingFields(kind,sheet.mapping)}:sheet)) }
  const updateAliases = (value: string) => { setValidated(false); setAliasesText(value) }
  const filteredIssues = analysis.issues
  const distinctReturnFiles = new Set(sheets.filter(sheet=>sheet.kind==='control').map(sheet=>sheet.source)).size
  const shortcutSheets = sheets.filter(sheet=>sheet.kind==='shortcut')
  const recognizedFiles = new Set(sheets.filter(sheet=>sheet.kind==='production'||sheet.kind==='control').map(sheet=>sheet.source)).size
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
        worker.postMessage({ type: 'export', data: { production: filteredProduction, controls: filteredControls, issues: filteredIssues, periodLabel, centreVolume, centreProduction: filteredCentreProduction } })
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

  const renderValidation = () => <>
    <SectionHeader eyebrow="ÉTAPE 3 SUR 4 · CONTRÔLE AVANT CALCUL" title="Valider l’analyse" subtitle="Vérifiez les fichiers, les collaborateurs et les associations de colonnes avant d’afficher le reporting." action={<button className="button-primary" onClick={()=>{setValidated(true);setSection('Vue d’ensemble')}} disabled={!recognizedFiles}><Check size={16}/>Valider et afficher le reporting</button>}/>
    <div className="validation-upload-actions"><button className="button-secondary" onClick={()=>productionInput.current?.click()}><Plus size={15}/>Ajouter production</button><button className="button-secondary" onClick={()=>retourInput.current?.click()}><Plus size={15}/>Ajouter des RETOUR</button><button className="button-secondary" onClick={()=>folderInput.current?.click()}><FolderOpen size={15}/>Importer un dossier ou ZIP</button>{folderActions()}</div>
    {productionFilesPanel()}
    <div className="validation-grid"><article className="validation-card"><div className="validation-card-title"><FileSpreadsheet size={17}/><strong>Fichiers de cette session</strong></div><div className="validation-stats"><span><b>{sheets.length}</b><small>feuilles détectées</small></span><span><b>{distinctReturnFiles}</b><small>fichiers RETOUR</small></span><span><b>{shortcutSheets.length}</b><small>raccourci(s) OneDrive</small></span><span><b>{recognizedFiles}</b><small>fichiers analysables</small></span><span><b>{anomalyFiles}</b><small>avec anomalies</small></span></div><button className="text-action" onClick={()=>setSection('Paramètres')}>Vérifier les colonnes et retirer des fichiers <ChevronDown size={14}/></button></article><article className="validation-card"><div className="validation-card-title"><UsersRound size={17}/><strong>Filtre de périmètre Pôle 1</strong></div><p>La production ne retient que les lignes dont le CS est exactement « CENTRE DE GESTION CONTRATS », dont le matricule est présent dans votre liste et dont le client appartient à la liste des clients Pôle 1.</p><div className="validation-checks"><span><i className={sheets.some(sheet=>sheet.kind==='production')?'check-good':'check-warn'}>{sheets.some(sheet=>sheet.kind==='production')?'✓':'!'}</i>{sheets.some(sheet=>sheet.kind==='production')?'Fichier de production détecté':'Fichier de production manquant'}</span><span><i className={employees.some(item=>item.id.trim()&&item.name.trim())?'check-good':'check-warn'}>{employees.some(item=>item.id.trim()&&item.name.trim())?'✓':'!'}</i>{employees.filter(item=>item.id.trim()&&item.name.trim()).length} collaborateur(s) configuré(s) sur 12</span><span><i className={productionVolume?'check-good':'check-warn'}>{productionVolume?'✓':'!'}</i>{productionVolume.toLocaleString('fr-FR')} volume(s) Pôle 1 retenu(s) • {centreVolume.toLocaleString('fr-FR')} volume(s) Centre de Gestion Contrats • {productionMonths.length} mois détecté(s)</span></div><button className="text-action" onClick={()=>setSection('Paramètres')}>Configurer la liste des collaborateurs <ChevronDown size={14}/></button></article></div>
    {shortcutSheets.length>0&&<section className="validation-issues shortcut-panel"><div className="validation-card-title"><CloudUpload size={17}/><strong>Raccourcis OneDrive à charger</strong><span className="issue-count">{shortcutSheets.length}</span></div><p className="shortcut-help">Ces fichiers <b>.url</b> sont des raccourcis vers des classeurs OneDrive/SharePoint : le navigateur ne peut pas lire leur contenu directement. Cliquez sur <b>Télécharger le classeur</b> (connectez-vous à OneDrive si demandé), puis ajoutez le fichier téléchargé avec « Ajouter des RETOUR » : il remplacera automatiquement le raccourci. Vous pouvez aussi importer le dossier OneDrive synchronisé : pour 50 fichiers ou plus, synchronisez le dossier partagé dans OneDrive, puis cliquez sur « Importer le dossier OneDrive synchronisé » ; les analyses suivantes se relancent en un clic avec « Réanalyser ».</p><div className="issue-list">{shortcutSheets.map(sheet=><div className="issue-row" key={sheet.source}><span className="issue-marker">!</span><span><b>{sheet.targetName||sheet.source}</b><small>{sheet.source}</small></span><span className="shortcut-actions">{sheet.originalLink&&<a className="shortcut-link" href={sheet.originalLink} target="_blank" rel="noreferrer">Ouvrir le lien</a>}{sheet.link&&<a className="shortcut-link primary" href={sheet.link} target="_blank" rel="noreferrer"><ArrowDownToLine size={13}/>Télécharger le classeur</a>}</span></div>)}</div></section>}
    <section className="validation-issues"><div className="validation-card-title"><AlertCircle size={17}/><strong>À vérifier avant validation</strong><span className="issue-count">{analysis.issues.length}</span></div>{analysis.issues.length?<div className="issue-list">{analysis.issues.slice(0,12).map((issue,index)=><div className="issue-row" key={`${issue.source}-${issue.row}-${index}`}><span className="issue-marker">!</span><span><b>{issue.type}</b><small>{issue.source}{issue.row?` · ligne ${issue.row}`:''} — {issue.detail}</small></span></div>)}</div>:<p className="all-clear"><BadgeCheck size={17}/>Aucune anomalie détectée sur les fichiers analysés.</p>}{analysis.issues.length>12&&<button className="text-action" onClick={()=>setSection('Anomalies')}>Afficher toutes les anomalies <ChevronDown size={14}/></button>}</section>
    <div className="validation-footnote"><ShieldCheck size={16}/>La validation ne téléverse aucun fichier. Les données restent en mémoire dans cet onglet uniquement.</div>
  </>

  const renderOverview = () => <>
    <SectionHeader eyebrow="PILOTAGE • PÔLE 1 · ISLAND ESCAPE" title="Vue d’ensemble" subtitle="Suivez votre production et la conformité des contrôles, sans mélanger les deux." action={<button className="button-primary" onClick={download} disabled={!recognizedFiles||exporting}>{exporting?<LoaderCircle className="spin" size={16}/>:<ArrowDownToLine size={16}/>} {exporting?'Génération Excel…':'Télécharger le reporting Excel'}</button>}/>
    <div className="filter-bar"><span className="filter-label"><SlidersHorizontal size={15}/> Filtres</span><select aria-label="Période" value={periodMode} onChange={event=>{const mode=event.target.value as typeof periodMode; setPeriodMode(mode); if(mode==='compare'&&!compareMonths.length) setCompareMonths(availableMonths)}}><option value="all">Toute la période importée</option><option value="month">Un mois spécifique</option><option value="range">Période personnalisée</option><option value="compare">Comparaison entre plusieurs mois</option></select>{periodMode==='month'&&<select aria-label="Mois spécifique" value={activeMonth} onChange={event=>setSelectedMonth(event.target.value)} disabled={!availableMonths.length}>{availableMonths.length?availableMonths.map(month=><option key={month} value={month}>{formatMonthLabel(month)}</option>):<option value="">Aucun mois disponible</option>}</select>}{periodMode==='range'&&<><select aria-label="Mois de début" value={activeRangeStart} onChange={event=>setRangeStartMonth(event.target.value)} disabled={!availableMonths.length}>{availableMonths.map(month=><option key={month} value={month}>{formatMonthLabel(month)}</option>)}</select><span className="range-separator">au</span><select aria-label="Mois de fin" value={activeRangeEnd} onChange={event=>setRangeEndMonth(event.target.value)} disabled={!availableMonths.length}>{availableMonths.map(month=><option key={month} value={month}>{formatMonthLabel(month)}</option>)}</select></>}{periodMode==='compare'&&<div className="compare-months" role="group" aria-label="Mois à comparer">{availableMonths.map(month=>{const active=compareSet.has(month);return <button key={month} type="button" className={`compare-month ${active?'active':''}`} aria-pressed={active} onClick={()=>toggleCompareMonth(month)}>{formatMonthLabel(month)}</button>})}</div>}<select aria-label="Client" value={clientFilter} onChange={event=>setClientFilter(event.target.value)}><option>Tous les clients</option>{clients.map(item=><option key={item}>{item}</option>)}</select><select aria-label="Collaborateur" value={employeeFilter} onChange={event=>setEmployeeFilter(event.target.value)}><option>Tous les collaborateurs</option>{collaborators.map(item=><option key={item}>{item}</option>)}</select><select aria-label="Statut" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option>Tous les statuts</option><option>OK</option><option>KO</option><option>À statuer</option></select><select aria-label="Motif du KO" value={motifFilter} onChange={event=>setMotifFilter(event.target.value)}><option>Tous les motifs</option>{motives.map(item=><option key={item}>{item}</option>)}</select><span className="period-note"><CalendarDays size={14}/>{periodLabel}</span><span className="filter-scope">Statut et motif filtrent les contrôles ; production, contrôles et volumétrie Centre sont filtrés par période, client et collaborateur.</span></div>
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
  const renderProduction = () => {const rows=filteredProduction.map(item=>[euroDate(item.date),item.monthKey?formatMonthLabel(item.monthKey):'—',item.client,item.employee,item.employeeId,item.cs,item.volume,item.contract||'—',item.source] as (string|number)[]);const totalRow:(string|number)[]=['Total','—','—','—','—','—',productionVolume,'—','—'];return <><SectionHeader eyebrow="ANALYSE DÉTAILLÉE" title="Production Pôle 1" subtitle={`${productionVolume.toLocaleString('fr-FR')} volume(s) retenu(s) sur ${periodLabel} après le filtre CS, la liste de matricules et la liste des clients Pôle 1.`}/>{productionFilesPanel()}<ChartCard title="Volumétrie dans le temps" subtitle="Production journalière continue sur toute la période importée (jours sans production à 0)"><ProductionTrendChart production={filteredProduction}/></ChartCard><DataTable headers={['Date','Mois','Client','Collaborateur','Matricule','CS','Volume','N° contrat','Fichier']} rows={rows} totalRow={totalRow} empty="Aucune ligne de production dans le périmètre sélectionné."/></>}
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
  const renderAnomalies = () => <><SectionHeader eyebrow="QUALITÉ DES DONNÉES" title="Anomalies à vérifier" subtitle={`${anomalyFiles} fichier(s) ou source(s) concernés • ${filteredIssues.length} anomalie(s) détectée(s).`}/><div className="anomaly-summary"><span><FileSpreadsheet size={16}/>{sheets.length} feuille(s) importée(s)</span><span><CheckCircle2 size={16}/>{recognizedFiles} fichier(s) reconnu(s)</span><span><AlertCircle size={16}/>{filteredIssues.length} anomalie(s)</span></div><DataTable headers={['Fichier','Ligne','Anomalie','Détail']} rows={filteredIssues.map(issue=>[issue.source,issue.row??'—',issue.type,issue.detail])} empty="Aucune anomalie recensée. Les correspondances sont déterminées à partir de colonnes exactes ou de votre table de référence."/></>
  const renderSettings = () => <><SectionHeader eyebrow="CONFIGURATION DE SESSION" title="Paramètres du Pôle 1" subtitle="Les paramètres restent dans la mémoire de cette session et ne sont pas envoyés à un serveur."/>{productionFilesPanel()}{sheets.length>0&&<div className="settings-import-actions"><button className="button-secondary" onClick={()=>productionInput.current?.click()}><Plus size={15}/>Ajouter des fichiers de production</button><button className="button-secondary" onClick={()=>retourInput.current?.click()}><Plus size={15}/>Ajouter des fichiers RETOUR</button><button className="button-secondary" onClick={()=>folderInput.current?.click()}><FolderOpen size={15}/>Ajouter un dossier ou ZIP</button>{folderActions()}</div>}<div className="settings-grid"><section className="settings-card"><div className="settings-card-heading"><div className="metric-icon sage"><UsersRound size={17}/></div><div><h2>Collaborateurs Pôle 1</h2><p>Le matricule est la clé principale. Les 12 profils de référence sont préremplis et modifiables.</p></div></div><div className="employee-editor"><div className="employee-editor-label"><span>Matricule</span><span>Nom</span><span>Prénom</span></div>{employees.map((employee,index)=><div className="employee-editor-row" key={index}><span className="row-number">{String(index+1).padStart(2,'0')}</span><input aria-label={`Matricule ${index+1}`} value={employee.id} onChange={e=>updateEmployee(index,'id',e.target.value)} placeholder="Matricule"/><input aria-label={`Nom ${index+1}`} value={employee.name} onChange={e=>updateEmployee(index,'name',e.target.value)} placeholder="Nom"/><input aria-label={`Prénom ${index+1}`} value={employee.firstName||''} onChange={e=>updateEmployee(index,'firstName',e.target.value)} placeholder="Prénom"/></div>)}</div></section><section className="settings-card"><div className="settings-card-heading"><div className="metric-icon"><BriefcaseBusiness size={17}/></div><div><h2>Correspondance des clients</h2><p>Associez un nom de fichier ou une variante à la raison sociale utilisée dans la production.</p></div></div><textarea className="alias-input" value={aliasesText} onChange={event=>updateAliases(event.target.value)} placeholder={'Exemple :\nACME RETOUR;ACME GROUPE\nAcme Intérim;ACME GROUPE'} rows={7}/><div className="input-hint"><CircleHelp size={14}/>Le client d’un retour est lu dans le nom du fichier, puis rapproché de la raison sociale. Pour un cas ambigu : « extrait du fichier;RAISON SOCIALE », ou la même correspondance dans lib/client-name.ts.</div></section></div>{sheets.length>0&&<section className="settings-card mappings-card"><div className="settings-card-heading"><div className="metric-icon"><SlidersHorizontal size={17}/></div><div><h2>Vérifier les colonnes détectées</h2><p>Corrigez les associations avant de vous fier aux résultats.</p></div></div><div className="mapping-list">{sheets.map((sheet,index)=><details className="mapping-item" key={`${sheet.source}-${sheet.sheet}-${index}`} open={sheet.missing.length>0||sheet.kind==='unknown'}><summary><span><FileSpreadsheet size={16}/>{sheet.source} · {sheet.sheet||'Classeur'} <i className={`file-kind ${sheet.kind}`}>{sheet.kind==='production'?'Production':sheet.kind==='control'?'Retour':sheet.kind==='cancellation'?'Annulations':sheet.kind==='ignored'?'Ignorée':sheet.kind==='shortcut'?'Raccourci OneDrive':'Non reconnu'}</i></span></summary><div className="mapping-toolbar">{sheet.kind==='shortcut'?<span className="mapping-kind-note">{sheet.originSource?`Raccourci .url : ${sheet.originSource}`:'Raccourci .url'}</span>:<label>Type de feuille<select value={sheet.kind} onChange={event=>updateKind(index,event.target.value as ParsedSheet['kind'])}><option value="unknown">Non reconnu</option><option value="production">Production Pôle 1</option><option value="control">RETOUR / contrôle</option></select></label>}<button className="icon-button" aria-label={`Retirer ${sheet.source}`} onClick={()=>removeSheet(index)}><X size={15}/></button></div>{sheet.kind==='ignored'||sheet.kind==='cancellation'||sheet.kind==='shortcut'?<p className="mapping-warning">{sheet.note||'Feuille non exploitée dans cette version du reporting.'}{sheet.kind==='shortcut'&&<span className="shortcut-actions inline">{sheet.originalLink&&<a className="shortcut-link" href={sheet.originalLink} target="_blank" rel="noreferrer">Ouvrir le lien</a>}{sheet.link&&<a className="shortcut-link primary" href={sheet.link} target="_blank" rel="noreferrer">Télécharger le classeur</a>}</span>}</p>:sheet.headerRow<0?<p className="mapping-warning">En-têtes non détectés. Vérifiez que le fichier contient une ligne de titres dans les 40 premières lignes.</p>:<div className="mapping-grid">{mapFields.filter(([key])=>sheet.kind==='unknown'||(sheet.kind==='production'?['client','cs','employee','employeeId','firstName','lastName','date','volume','contract'].includes(key):['client','employee','employeeId','firstName','lastName','date','contract','interim','status','reason','comment'].includes(key))).map(([key,label])=><label key={key}>{label}<select value={sheet.mapping[key]||''} onChange={event=>updateMapping(index,key,event.target.value)}><option value="">Non associé</option>{sheet.headers.map((header,i)=><option key={`${header}-${i}`} value={header}>{header||`Colonne ${i+1}`}</option>)}</select></label>)}</div>}</details>)}</div></section>}</>

  const selectedView = section==='Valider l’analyse'?renderValidation():section==='Vue d’ensemble'?renderOverview():section==='Production'?renderProduction():section==='Analyse multi-mois'?renderMultiMonth():section==='Clients'?renderClients():section==='Collaborateurs'?renderEmployees():section==='Motifs KO'?renderReasons():section==='Détail des contrôles'?renderDetails():section==='Anomalies'?renderAnomalies():renderSettings()
  const body = !validated && sheets.length && section!=='Paramètres' && section!=='Valider l’analyse' ? renderValidation() : selectedView
  return <main className="app-shell"><aside className={`sidebar ${mobileNavOpen?'sidebar-open':''}`} id="primary-navigation"><a className="brand" href="#top"><span className="brand-mark"><ShieldCheck size={21}/></span><span><b>Cap Conformité</b><small>CENTRE DE GESTION CONTRATS</small></span></a><div className="side-label">ESPACE DE PILOTAGE</div><nav aria-label="Navigation principale">{nav.map(item=><button key={item.name} className={`nav-item ${section===item.name?'active':''}`} onClick={()=>{setSection(item.name);setMobileNavOpen(false);mobileMenuRef.current?.focus()}}><item.icon size={17}/><span>{item.name}</span>{item.name==='Anomalies'&&analysis.issues.length>0&&<i className="nav-count">{analysis.issues.length}</i>}</button>)}</nav><div className="sidebar-bottom"><div className="team-chip"><span className="team-avatar">P1</span><span><b>Équipe Pôle 1 · ISLAND ESCAPE</b><small>Gestion des contrats RH</small></span><ChevronDown size={15}/></div><div className="local-badge"><span/><span>Traitement local activé</span></div></div></aside>{mobileNavOpen&&<button className="sidebar-backdrop" aria-label="Fermer la navigation" onClick={()=>{setMobileNavOpen(false);mobileMenuRef.current?.focus()}}/>}<div className="workspace" id="top"><header className="topbar"><button ref={mobileMenuRef} className="mobile-menu" aria-label={mobileNavOpen?'Fermer la navigation':'Ouvrir la navigation'} aria-expanded={mobileNavOpen} aria-controls="primary-navigation" onClick={()=>setMobileNavOpen(open=>!open)}><Menu size={19}/></button><div className="breadcrumb">Reporting <span>/</span> <b>{section}</b></div><div className="topbar-right"><span className="topbar-scope"><span/> Pôle 1 · ISLAND ESCAPE · {productionScopeLabel}</span><button className="top-icon" aria-label="Annonces"><Bell size={17}/></button><button className="avatar-button" aria-label="Responsable d’équipe — Meryeme">M</button></div></header><div className="page-content">{body}{message&&<div className="toast-message" role="status"><Check size={15}/>{message}<button aria-label="Fermer le message" onClick={()=>setMessage('')}><X size={15}/></button></div>}</div></div>
    <input ref={productionInput} aria-label="Ajouter des fichiers de production" type="file" accept=".xlsx,.xls,.xlsm,.csv,.url" multiple hidden onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void importFiles(files)}}/><input ref={retourInput} aria-label="Ajouter des fichiers RETOUR" type="file" accept=".xlsx,.xls,.xlsm,.csv,.zip,.url" multiple hidden onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void importFiles(files)}}/><input ref={folderInput} aria-label="Ajouter un dossier de fichiers" type="file" accept=".xlsx,.xls,.xlsm,.csv,.url" multiple hidden {...{webkitdirectory:'',directory:''} as React.InputHTMLAttributes<HTMLInputElement>} onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void importFiles(files)}}/>
    {busy&&<div className="processing-overlay" role="status"><div className="processing-card"><LoaderCircle className="spin" size={30}/><strong>Analyse des fichiers dans le navigateur</strong><span>{progress}% traité</span><div className="progress-track"><i style={{width:`${progress}%`}}/></div></div></div>}
  </main>
}

function ChartCard({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}) {return <section className="chart-card"><div className="chart-card-heading"><div><h2>{title}</h2><p>{subtitle}</p></div></div>{children}</section>}
function ImportEmpty({onProduction,onReturns,onFolder}:{onProduction:()=>void;onReturns:()=>void;onFolder:()=>void}) {return <section className="import-panel"><div className="import-intro"><span className="import-icon"><FileSpreadsheet size={22}/></span><div><span className="eyebrow">DÉMARRER UNE ANALYSE</span><h2>Vos données, votre navigateur</h2><p>Importez un ou plusieurs mois de production et les retours clients. Rien n’est téléversé.</p></div></div><div className="import-steps"><button className="import-step" onClick={onProduction}><span className="step-icon"><FileSpreadsheet size={19}/></span><span><b>1. Fichiers de production</b><small>Un ou plusieurs mois · Excel ou CSV · Pôle 1</small></span><CloudUpload size={19}/></button><div className="step-connector"/><button className="import-step" onClick={onFolder}><span className="step-icon"><FolderOpen size={19}/></span><span><b>2. Dossier des retours</b><small>Sélectionner un répertoire complet</small></span><CloudUpload size={19}/></button><div className="step-connector"/><button className="import-step" onClick={onReturns}><span className="step-icon"><Plus size={19}/></span><span><b>Ou sélectionner plusieurs fichiers</b><small>Excel, CSV ou une archive ZIP</small></span><CloudUpload size={19}/></button></div><div className="import-foot"><span><ShieldCheck size={15}/>Analyse locale, sans stockage</span><span>En-têtes détectés automatiquement</span><span>OneDrive : synchronisez le dossier partagé puis importez-le en une seule fois</span></div></section>}
