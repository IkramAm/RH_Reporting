import ExcelJS from 'exceljs'
import { CANCELLATION_SOURCE_CATEGORIES, cancellationKpis, cancellationPeriod, cancellationReasonLabel, type CancellationEvolution } from './cancellations'
import { TEAMS, type PilotageData, type PilotageProblem, type TeamPerformance } from './decision-support'
import { injectNativeCharts, type ChartSpec } from './excel-charts'
import { formatMonthLabel, monthKeyOfDate } from './production-period'
import type { Cancellation, CancellationFileInfo, CancellationSourceCategory, Control, Issue, Production } from './reporting-types'

export type ExportAction = {
  title: string
  detail: string
  status: 'todo' | 'doing' | 'done'
  priority: string
  owner: string
  team: string
  dueDate: string
  sourceAlertId?: string
}

export type ExportData = {
  production: Production[]
  controls: Control[]
  issues: Issue[]
  periodLabel: string
  centreVolume: number
  centreProduction?: Production[]
  cancellations?: Cancellation[]
  cancellationFiles?: CancellationFileInfo[]
  cancellationEvolution?: CancellationEvolution | null
  teams?: TeamPerformance[]
  pilotage?: PilotageData
  actions?: ExportAction[]
}
const key = (...values: string[]) => JSON.stringify(values)
const productionMonth = (item: Production) => item.monthKey || monthKeyOfDate(item.date)
const columnLetter = (column: number) => {
  let result = ''
  let value = column
  while (value > 0) {
    const remainder = (value - 1) % 26
    result = String.fromCharCode(65 + remainder) + result
    value = Math.floor((value - 1) / 26)
  }
  return result
}
const sheetRef = (sheetName: string, column: number, row: number) => `'${sheetName.replace(/'/g, "''")}'!$${columnLetter(column)}$${row}`
const rangeRef = (sheetName: string, firstColumn: number, firstRow: number, lastColumn: number, lastRow: number) => `'${sheetName.replace(/'/g, "''")}'!$${columnLetter(firstColumn)}$${firstRow}:$${columnLetter(lastColumn)}$${lastRow}`
const ratioOrNull = (numerator: number, denominator: number): number | null => denominator > 0 ? numerator / denominator : null
const formatDueDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value || '—'
}
const signedIntegerFormat = '+#,##0;-#,##0;0'
const signedPercentFormat = '+0.0%;-0.0%;0.0%'
const signedPointsFormat = '+0.0" pt";-0.0" pt";0.0" pt"'
const severityLabel = (severity: string) => ({ critical: 'Critique', warning: 'À surveiller', positive: 'Positif', none: 'Suivi' } as Record<string, string>)[severity] || severity
const actionStatusLabel = (status: ExportAction['status']) => ({ todo: 'À faire', doing: 'En cours', done: 'Terminée' } as Record<ExportAction['status'], string>)[status] || status

export async function generateReporting(data: ExportData): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Reporting Conformité Pôle 1'
  workbook.created = new Date()
  const navy = '203449', light = 'EAF0F3', sand = 'F5F2EC', ink = '263746'
  const thinBorder: Partial<ExcelJS.Borders> = { top: { style: 'thin', color: { argb: 'FFD9E2E8' } }, bottom: { style: 'thin', color: { argb: 'FFD9E2E8' } }, left: { style: 'thin', color: { argb: 'FFD9E2E8' } }, right: { style: 'thin', color: { argb: 'FFD9E2E8' } } }
  const addSheet = (name: string, title: string, rows: (string | number | Date | null)[][]) => {
    const sheet = workbook.addWorksheet(name)
    sheet.addRow([title]); sheet.mergeCells(1, 1, 1, Math.max(1, rows[0]?.length || 1))
    sheet.getRow(1).height = 28
    sheet.getRow(1).font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${navy}` } }
    rows.forEach(row => sheet.addRow(row))
    const header = sheet.getRow(2); header.font = { bold: true, color: { argb: `FF${ink}` } }; header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${light}` } }
    sheet.views = [{ state: 'frozen', ySplit: 2 }]
    sheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(rows.length + 1, 2), column: Math.max(1, rows[0]?.length || 1) } }
    sheet.columns = Array.from({ length: rows[0]?.length || 1 }, (_, column) => ({ width: Math.min(42, Math.max(13, ...rows.slice(0, 60).map(row => String(row[column] ?? '').length + 2))) }))
    sheet.eachRow((row, rowNumber) => { if (rowNumber > 2 && rowNumber % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sand}` } } })
    return sheet
  }

  const months = [...new Set([
    ...data.production.map(productionMonth),
    ...(data.centreProduction || []).map(productionMonth),
    ...data.controls.map(item => monthKeyOfDate(item.date)),
  ].filter(Boolean))].sort()

  const statusCounts = { OK: 0, KO: 0, 'À statuer': 0 }
  for (const item of data.controls) statusCounts[item.status]++
  const evaluated = statusCounts.OK + statusCounts.KO
  addSheet('Synthèse', 'Reporting conformité — Pôle 1', [
    ['Indicateur', 'Valeur'], ['Période analysée', data.periodLabel], ['Mois analysés', months.length ? months.map(formatMonthLabel).join(', ') : '—'], ['Généré le', new Date()],
    ['Volumétrie Centre de Gestion Contrats (CS entier)', data.centreVolume],
    ['Production retenue Pôle 1', data.production.reduce((sum, item) => sum + item.volume, 0)], ['Contrats contrôlés', data.controls.length],
    ['OK', statusCounts.OK], ['KO', statusCounts.KO], ['À statuer', statusCounts['À statuer']],
    ['Taux de conformité', evaluated ? statusCounts.OK / evaluated : 0], ['Taux de KO', evaluated ? statusCounts.KO / evaluated : 0]
  ])

  const clients = new Map<string, { production: number; controls: number; ok: number; ko: number; pending: number }>()
  for (const item of data.production) { const row = clients.get(item.client) || { production: 0, controls: 0, ok: 0, ko: 0, pending: 0 }; row.production += item.volume; clients.set(item.client, row) }
  for (const item of data.controls) { const row = clients.get(item.client) || { production: 0, controls: 0, ok: 0, ko: 0, pending: 0 }; row.controls++; row[item.status === 'À statuer' ? 'pending' : item.status.toLowerCase() as 'ok' | 'ko']++; clients.set(item.client, row) }
  addSheet('Analyse clients', 'Analyse par client', [['Client', 'Production', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux conformité', 'Taux KO'], ...[...clients].map(([client, row]) => { const denominator = row.ok + row.ko; return [client, row.production, row.controls, row.ok, row.ko, row.pending, denominator ? row.ok / denominator : 0, denominator ? row.ko / denominator : 0] })])

  const employees = new Map<string, { name: string; id: string; client: string; production: number; controls: number; ok: number; ko: number; pending: number }>()
  for (const item of data.production) { const k = key(item.employeeId, item.employee, item.client); const row = employees.get(k) || { name: item.employee, id: item.employeeId, client: item.client, production: 0, controls: 0, ok: 0, ko: 0, pending: 0 }; row.production += item.volume; employees.set(k, row) }
  for (const item of data.controls) { const k = key(item.employeeId, item.employee, item.client); const row = employees.get(k) || { name: item.employee, id: item.employeeId, client: item.client, production: 0, controls: 0, ok: 0, ko: 0, pending: 0 }; row.controls++; row[item.status === 'À statuer' ? 'pending' : item.status.toLowerCase() as 'ok' | 'ko']++; employees.set(k, row) }
  addSheet('Analyse collaborateurs', 'Analyse par collaborateur et client', [['Collaborateur', 'Matricule', 'Client', 'Production', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux conformité'], ...[...employees.values()].map(row => [row.name, row.id, row.client, row.production, row.controls, row.ok, row.ko, row.pending, row.ok + row.ko ? row.ok / (row.ok + row.ko) : 0])])

  const reasons = new Map<string, { count: number; clients: Set<string>; employees: Set<string>; months: Map<string, number> }>()
  for (const item of data.controls) if (item.status === 'KO') {
    const name = item.reason || 'Motif non renseigné'
    const group = reasons.get(name) || { count: 0, clients: new Set<string>(), employees: new Set<string>(), months: new Map<string, number>() }
    group.count++
    group.clients.add(item.client)
    group.employees.add(item.employee)
    const month = monthKeyOfDate(item.date)
    if (month) group.months.set(month, (group.months.get(month) || 0) + 1)
    reasons.set(name, group)
  }
  addSheet('Analyse motifs KO', 'Fréquence et évolution mensuelle des motifs', [['Motif', 'Nombre de KO', 'Clients concernés', 'Collaborateurs concernés', 'Évolution mensuelle'], ...[...reasons].sort((a, b) => b[1].count - a[1].count).map(([reason, group]) => [reason, group.count, [...group.clients].sort().join(', '), [...group.employees].sort().join(', '), [...group.months].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => `${formatMonthLabel(month)}: ${count}`).join(' · ') || 'Date non renseignée'])])
  addSheet('Détail contrôles', 'Détail des contrôles filtrés', [['Date', 'Mois', 'Client', 'Collaborateur', 'Matricule', 'N° intérimaire', 'N° contrat', 'Statut', 'Motif', 'Commentaire', 'Fichier'], ...data.controls.map(item => { const month = monthKeyOfDate(item.date); return [item.date, month ? formatMonthLabel(month) : '—', item.client, item.employee, item.employeeId, item.interim, item.contract, item.status, item.reason, item.comment, item.source] })])
  addSheet('Production', 'Production Pôle 1 retenue après filtres', [['Date', 'Mois', 'Client', 'Collaborateur', 'Matricule', 'CS', 'Volume', 'N° contrat', 'Fichier'], ...data.production.map(item => { const month = productionMonth(item); return [item.date, month ? formatMonthLabel(month) : '—', item.client, item.employee, item.employeeId, item.cs, item.volume, item.contract, item.source] })])

  const monthlySheet = workbook.addWorksheet('Analyse production par mois')
  const monthSummary = months.map(month => {
    const productionVolume = data.production.filter(item => productionMonth(item) === month).reduce((sum, item) => sum + item.volume, 0)
    const centre = (data.centreProduction || []).filter(item => productionMonth(item) === month).reduce((sum, item) => sum + item.volume, 0)
    const controls = data.controls.filter(item => monthKeyOfDate(item.date) === month)
    const ok = controls.filter(item => item.status === 'OK').length
    const ko = controls.filter(item => item.status === 'KO').length
    const pending = controls.length - ok - ko
    const denominator = ok + ko
    return [formatMonthLabel(month), productionVolume, centre, controls.length, ok, ko, pending, denominator ? ok / denominator : 0, denominator ? ko / denominator : 0] as (string | number)[]
  })
  const employeeMap = new Map<string, { name: string; id: string; months: Map<string, number>; total: number }>()
  for (const item of data.production) {
    const k = `${item.employeeId}\u0000${item.employee}`
    const row = employeeMap.get(k) || { name: item.employee, id: item.employeeId, months: new Map<string, number>(), total: 0 }
    const month = productionMonth(item)
    if (month) row.months.set(month, (row.months.get(month) || 0) + item.volume)
    row.total += item.volume
    employeeMap.set(k, row)
  }
  const employeeMonthlyRows = [...employeeMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id)).map(row => [row.name, row.id, ...months.map(month => row.months.get(month) || 0), row.total] as (string | number)[])
  const clientMap = new Map<string, { months: Map<string, number>; total: number }>()
  for (const item of data.production) {
    const row = clientMap.get(item.client) || { months: new Map<string, number>(), total: 0 }
    const month = productionMonth(item)
    if (month) row.months.set(month, (row.months.get(month) || 0) + item.volume)
    row.total += item.volume
    clientMap.set(item.client, row)
  }
  const clientMonthlyRows = [...clientMap].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'fr')).map(([client, row]) => [client, ...months.map(month => row.months.get(month) || 0), row.total] as (string | number)[])

  const maxColumns = Math.max(9, months.length + 3, months.length + 2)
  const addMonthlySection = (title: string, headers: string[], rows: (string | number)[][], options: { percentColumns?: number[]; integerColumns?: number[]; totalRow?: boolean } = {}) => {
    monthlySheet.addRow([])
    const sectionRow = monthlySheet.addRow([title])
    monthlySheet.mergeCells(sectionRow.number, 1, sectionRow.number, maxColumns)
    sectionRow.font = { bold: true, size: 12, color: { argb: `FF${ink}` } }
    sectionRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sand}` } }
    sectionRow.height = 22
    const headerRow = monthlySheet.addRow(headers)
    headerRow.font = { bold: true, color: { argb: `FF${ink}` } }
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${light}` } }
    headerRow.eachCell(cell => { cell.border = thinBorder })
    rows.forEach((row, index) => {
      const added = monthlySheet.addRow(row)
      added.eachCell(cell => { cell.border = thinBorder })
      if (options.totalRow && index === rows.length - 1) added.font = { bold: true }
      if (index % 2 === 1) added.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sand}` } }
      options.percentColumns?.forEach(column => { const cell = added.getCell(column); if (typeof cell.value === 'number') cell.numFmt = '0.0%' })
      options.integerColumns?.forEach(column => { const cell = added.getCell(column); if (typeof cell.value === 'number') cell.numFmt = '#,##0' })
    })
  }
  monthlySheet.addRow(['Analyse de la production par mois — Pôle 1'])
  monthlySheet.mergeCells(1, 1, 1, maxColumns)
  monthlySheet.getRow(1).height = 28
  monthlySheet.getRow(1).font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
  monthlySheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${navy}` } }
  monthlySheet.views = [{ state: 'frozen', ySplit: 1 }]
  addMonthlySection(
    'Évolution de la production par mois',
    ['Mois', 'Production Pôle 1', 'Volumétrie Centre de Gestion Contrats', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux conformité', 'Taux KO'],
    monthSummary,
    { percentColumns: [8, 9], integerColumns: [2, 3, 4, 5, 6, 7] },
  )
  addMonthlySection(
    'Production par collaborateur et par mois',
    ['Collaborateur', 'Matricule', ...months.map(formatMonthLabel), 'Total'],
    employeeMonthlyRows,
    { integerColumns: Array.from({ length: months.length + 3 }, (_, index) => index + 1).filter(column => column !== 2) },
  )
  addMonthlySection(
    'Production par client et par mois',
    ['Client', ...months.map(formatMonthLabel), 'Total'],
    clientMonthlyRows,
    { integerColumns: Array.from({ length: months.length + 2 }, (_, index) => index + 2) },
  )
  monthlySheet.columns = Array.from({ length: maxColumns }, (_, index) => ({ width: index === 0 ? 32 : 16 }))
  monthlySheet.getColumn(1).width = Math.max(monthlySheet.getColumn(1).width || 13, 32)

  addSheet('Anomalies', 'Anomalies à vérifier', [['Fichier', 'Ligne', 'Type', 'Détail'], ...data.issues.map(item => [item.source, item.row ?? '', item.type, item.detail])])

  for (const name of ['Analyse clients', 'Analyse collaborateurs']) {
    const sheet = workbook.getWorksheet(name)
    sheet?.eachRow((row, rowNumber) => { if (rowNumber > 2) row.eachCell(cell => { if (typeof cell.value === 'number' && cell.value >= 0 && cell.value <= 1 && /taux/i.test(String(sheet.getRow(2).getCell(cell.col).value))) cell.numFmt = '0.0%' }) })
  }
  const summary = workbook.getWorksheet('Synthèse')
  if (summary) summary.eachRow((row, rowNumber) => {
    if (rowNumber <= 2) return
    const label = String(row.getCell(1).value ?? '')
    const cell = row.getCell(2)
    if (label === 'Généré le') cell.numFmt = 'dd/mm/yyyy'
    else if (/^Taux/i.test(label)) cell.numFmt = '0.0%'
    else if (typeof cell.value === 'number') cell.numFmt = '#,##0'
  })
  for (const name of ['Détail contrôles', 'Production']) workbook.getWorksheet(name)?.eachRow((row, rowNumber) => { if (rowNumber > 2 && row.getCell(1).value instanceof Date) row.getCell(1).numFmt = 'dd/mm/yyyy' })

  const cancellations = data.cancellations || []
  const cancelKpis = cancellationKpis(cancellations)
  const emptySourceCounts = (): Record<CancellationSourceCategory, number> => Object.fromEntries(CANCELLATION_SOURCE_CATEGORIES.map(source => [source, 0])) as Record<CancellationSourceCategory, number>
  const increment = (map: Map<string, number>, name: string) => map.set(name, (map.get(name) || 0) + 1)
  const topMapEntry = (map: Map<string, number>) => [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'))[0]
  const topMapLabel = (map: Map<string, number>) => {
    const top = topMapEntry(map)
    return top ? `${top[0]} (${top[1]})` : '—'
  }
  const formatMapBreakdown = (map: Map<string, number>) => [...map]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'))
    .map(([name, count]) => `${name} (${count})`)
    .join(' · ') || '—'

  const clientGroups = new Map<string, { total: number; bySource: Record<CancellationSourceCategory, number>; reasons: Map<string, number>; replaced: number }>()
  const employeeGroups = new Map<string, { name: string; id: string; total: number; bySource: Record<CancellationSourceCategory, number>; clients: Map<string, number>; reasons: Map<string, number> }>()
  const motifGroups = new Map<string, { count: number; bySource: Record<CancellationSourceCategory, number>; clients: Map<string, number>; collaborators: Map<string, number> }>()
  for (const item of cancellations) {
    const clientGroup = clientGroups.get(item.client) || { total: 0, bySource: emptySourceCounts(), reasons: new Map<string, number>(), replaced: 0 }
    clientGroup.total++
    clientGroup.bySource[item.source]++
    if (item.hasReplacement) clientGroup.replaced++
    increment(clientGroup.reasons, cancellationReasonLabel(item))
    clientGroups.set(item.client, clientGroup)

    const employeeKey = `${item.employeeId}\u0000${item.employee}`
    const employeeGroup = employeeGroups.get(employeeKey) || { name: item.employee, id: item.employeeId, total: 0, bySource: emptySourceCounts(), clients: new Map<string, number>(), reasons: new Map<string, number>() }
    employeeGroup.total++
    employeeGroup.bySource[item.source]++
    increment(employeeGroup.clients, item.client)
    increment(employeeGroup.reasons, cancellationReasonLabel(item))
    employeeGroups.set(employeeKey, employeeGroup)

    const reasonLabel = cancellationReasonLabel(item)
    const motifGroup = motifGroups.get(reasonLabel) || { count: 0, bySource: emptySourceCounts(), clients: new Map<string, number>(), collaborators: new Map<string, number>() }
    motifGroup.count++
    motifGroup.bySource[item.source]++
    increment(motifGroup.clients, item.client)
    increment(motifGroup.collaborators, item.employee)
    motifGroups.set(reasonLabel, motifGroup)
  }

  const cancelSheet = workbook.addWorksheet('Synthèse Annulations')
  const cancelMaxColumns = 10
  const addCancelTitle = (sheet: ExcelJS.Worksheet, title: string) => {
    sheet.addRow([title])
    sheet.mergeCells(1, 1, 1, cancelMaxColumns)
    sheet.getRow(1).height = 28
    sheet.getRow(1).font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${navy}` } }
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
  }
  addCancelTitle(cancelSheet, 'Synthèse des annulations — Pôle 1')
  const addCancelSection = (
    title: string,
    headers: string[],
    rows: (string | number)[][],
    options: { percentColumns?: number[]; integerColumns?: number[]; totalRow?: boolean } = {},
  ) => {
    if (cancelSheet.rowCount > 1) cancelSheet.addRow([])
    const sectionRow = cancelSheet.addRow([title])
    cancelSheet.mergeCells(sectionRow.number, 1, sectionRow.number, Math.max(cancelMaxColumns, headers.length))
    sectionRow.height = 22
    sectionRow.font = { bold: true, size: 12, color: { argb: `FF${navy}` } }
    sectionRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6E3' } }
    const headerRow = cancelSheet.addRow(headers)
    headerRow.height = 22
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E4A5F' } }
    headerRow.eachCell(cell => { cell.border = thinBorder; cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true } })
    rows.forEach((row, index) => {
      const added = cancelSheet.addRow(row)
      added.eachCell(cell => { cell.border = thinBorder; cell.alignment = { vertical: 'top', wrapText: true } })
      if (options.totalRow && index === rows.length - 1) added.font = { bold: true }
      else if (index % 2 === 1) added.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sand}` } }
      options.percentColumns?.forEach(column => { const cell = added.getCell(column); if (typeof cell.value === 'number') cell.numFmt = '0.0%' })
      options.integerColumns?.forEach(column => { const cell = added.getCell(column); if (typeof cell.value === 'number') cell.numFmt = '#,##0' })
    })
    return {
      headerRowNumber: headerRow.number,
      firstDataRow: headerRow.number + 1,
      lastDataRow: headerRow.number + rows.length - (options.totalRow ? 1 : 0),
      endRowNumber: headerRow.number + rows.length,
    }
  }

  const evolution = data.cancellationEvolution
  let evolutionText = 'Non disponible'
  if (evolution) {
    if (!evolution.hasComparable) evolutionText = 'Non disponible (aucune période précédente comparable)'
    else if (evolution.deltaPct === null) evolutionText = `Nouveau (${evolution.current} vs ${evolution.previous} sur la période précédente)`
    else {
      const pct = evolution.deltaPct.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      evolutionText = `${evolution.deltaPct > 0 ? '+' : ''}${pct} % (${evolution.current} vs ${evolution.previous} sur la période précédente)`
    }
  }
  const kpiRows: (string | number)[][] = [
    ['Nombre total d’annulations', cancelKpis.total],
    ['Collaborateurs concernés', cancelKpis.employees],
    ['Clients concernés', cancelKpis.clients],
    ['Contrats annulés avec nouveau contrat', cancelKpis.withReplacement],
    ['Contrats annulés sans nouveau contrat', cancelKpis.withoutReplacement],
    ['Évolution par rapport à la période précédente comparable', evolutionText],
  ]
  if (data.cancellationFiles) {
    kpiRows.push(['Fichiers RETOUR avec feuille Annulation', data.cancellationFiles.filter(file => file.sheetCount > 0).length])
    kpiRows.push(['Fichiers RETOUR sans feuille Annulation (non bloquant)', data.cancellationFiles.filter(file => file.status === 'Aucune feuille Annulation').length])
  }
  addCancelSection('KPI principaux', ['Indicateur', 'Valeur'], kpiRows, { integerColumns: [2] })

  const cancelSourceSection = addCancelSection(
    'Analyse par source',
    ['Source', 'Nombre d’annulations', 'Pourcentage du total'],
    [
      ...CANCELLATION_SOURCE_CATEGORIES.map(source => [source, cancelKpis.bySource[source], cancelKpis.total ? cancelKpis.bySource[source] / cancelKpis.total : 0] as (string | number)[]),
      ['Total', cancelKpis.total, cancelKpis.total ? 1 : 0],
    ],
    { percentColumns: [3], integerColumns: [2], totalRow: true },
  )

  const clientCancelRows = [...clientGroups].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'fr')).map(([client, group]) => [
    client,
    group.total,
    group.bySource.INTERNE,
    group.bySource.CS,
    group.bySource.AGENCE,
    group.bySource.CLIENT,
    group.bySource['Non renseignée / À vérifier'],
    topMapLabel(group.reasons),
    group.replaced,
  ] as (string | number)[])
  const clientSection = addCancelSection(
    'Analyse par client',
    ['Client', 'Total annulations', 'Interne', 'CS', 'Agence', 'Client', 'Non renseignée / À vérifier', 'Motif le plus fréquent', 'Contrats remplacés'],
    clientCancelRows,
    { integerColumns: [2, 3, 4, 5, 6, 7, 9] },
  )
  cancelSheet.autoFilter = { from: { row: clientSection.headerRowNumber, column: 1 }, to: { row: Math.max(clientSection.endRowNumber, clientSection.headerRowNumber), column: 9 } }

  addCancelSection(
    'Analyse par collaborateur',
    ['Matricule', 'Collaborateur', 'Total annulations', 'Interne', 'CS', 'Agence', 'Client', 'Non renseignée / À vérifier', 'Client le plus concerné', 'Motif le plus fréquent'],
    [...employeeGroups.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id)).map(group => [
      group.id,
      group.name,
      group.total,
      group.bySource.INTERNE,
      group.bySource.CS,
      group.bySource.AGENCE,
      group.bySource.CLIENT,
      group.bySource['Non renseignée / À vérifier'],
      topMapLabel(group.clients),
      topMapLabel(group.reasons),
    ] as (string | number)[]),
    { integerColumns: [3, 4, 5, 6, 7, 8] },
  )

  addCancelSection(
    'Analyse des motifs d’annulation',
    ['Motif', 'Occurrences', 'Répartition par source', 'Répartition par client', 'Répartition par collaborateur'],
    [...motifGroups].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], 'fr')).map(([motif, group]) => [
      motif,
      group.count,
      CANCELLATION_SOURCE_CATEGORIES.filter(source => group.bySource[source] > 0).map(source => `${source}: ${group.bySource[source]}`).join(' · ') || '—',
      formatMapBreakdown(group.clients),
      formatMapBreakdown(group.collaborators),
    ] as (string | number)[]),
    { integerColumns: [2] },
  )
  cancelSheet.columns = [34, 26, 22, 16, 16, 16, 24, 42, 26, 34].map(width => ({ width }))

  const cancellationDetailHeaders = ['Date', 'Mois', 'Client', 'Collaborateur', 'Matricule', 'Source', 'Source d’origine', 'Motif d’annulation', 'Action corrective', 'N° Contrat annulé', 'N° Nouveau Contrat', 'Contrat remplacé', 'Fichier', 'Feuille', 'Ligne']
  const cancellationDetailSheet = addSheet('Détail Annulations', 'Détail des annulations filtrées', [
    cancellationDetailHeaders,
    ...cancellations.map(item => {
      const month = cancellationPeriod(item)
      return [
        item.date,
        month ? formatMonthLabel(month) : '—',
        item.client,
        item.employee,
        item.employeeId,
        item.source,
        item.rawSource || '—',
        item.reason || '—',
        item.correctiveAction || '—',
        item.cancelledContract || '—',
        item.newContract || '—',
        item.hasReplacement ? 'Oui' : 'Non',
        item.file,
        item.sheet,
        item.row || '',
      ]
    }),
  ])
  const detailHeader = cancellationDetailSheet.getRow(2)
  detailHeader.height = 24
  detailHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  detailHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E4A5F' } }
  detailHeader.eachCell(cell => { cell.border = thinBorder; cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true } })
  const detailWidths = [13, 18, 30, 28, 14, 24, 24, 42, 42, 20, 20, 14, 40, 18, 8]
  detailWidths.forEach((width, index) => { cancellationDetailSheet.getColumn(index + 1).width = width })
  cancellationDetailSheet.eachRow((row, rowNumber) => {
    if (rowNumber <= 2) return
    row.eachCell(cell => {
      cell.border = thinBorder
      cell.alignment = { vertical: 'top', wrapText: [8, 9, 13].includes(Number(cell.col)) }
    })
    const dateCell = row.getCell(1)
    if (dateCell.value instanceof Date) dateCell.numFmt = 'dd/mm/yyyy'
    if (typeof row.getCell(15).value === 'number') row.getCell(15).numFmt = '0'
  })

  type DecisionSectionResult = { headerRowNumber: number; firstDataRow: number; lastDataRow: number; endRowNumber: number }
  type DecisionSectionOptions = {
    percentColumns?: number[]
    integerColumns?: number[]
    decimalColumns?: number[]
    totalRow?: boolean
    emptyMessage?: string
    rowFormats?: Record<number, Record<number, string>>
  }
  const createDecisionSheet = (name: string, title: string, scope: string, columnWidths: number[]) => {
    const sheet = workbook.addWorksheet(name)
    const maxColumns = columnWidths.length
    sheet.addRow([title])
    sheet.mergeCells(1, 1, 1, maxColumns)
    sheet.getRow(1).height = 30
    sheet.getRow(1).font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${navy}` } }
    sheet.getRow(1).alignment = { vertical: 'middle' }
    const scopeRow = sheet.addRow([scope])
    sheet.mergeCells(2, 1, 2, maxColumns)
    scopeRow.height = 32
    scopeRow.font = { italic: true, size: 10, color: { argb: 'FF526572' } }
    scopeRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${light}` } }
    scopeRow.alignment = { vertical: 'middle', wrapText: true }
    sheet.addRow([])
    sheet.columns = columnWidths.map(width => ({ width }))
    sheet.views = [{ state: 'frozen', ySplit: 3 }]
    return sheet
  }
  const addDecisionLine = (sheet: ExcelJS.Worksheet, maxColumns: number, text: string, options: { italic?: boolean; bold?: boolean } = {}) => {
    const row = sheet.addRow([text])
    sheet.mergeCells(row.number, 1, row.number, maxColumns)
    row.font = { italic: Boolean(options.italic), bold: Boolean(options.bold), size: 10, color: { argb: 'FF3C5361' } }
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${light}` } }
    row.getCell(1).alignment = { vertical: 'top', wrapText: true }
    const totalWidth = Array.from({ length: maxColumns }, (_, index) => sheet.getColumn(index + 1).width || 12).reduce((sum, width) => sum + width, 0)
    const charsPerLine = Math.max(24, totalWidth * 1.05)
    const lineCount = text.split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / charsPerLine)), 0)
    row.height = Math.min(180, Math.max(20, lineCount * 13.5 + 6))
    return row
  }
  const addDecisionSection = (
    sheet: ExcelJS.Worksheet,
    maxColumns: number,
    sectionTitle: string,
    headers: string[],
    rows: (string | number | null)[][],
    options: DecisionSectionOptions = {},
  ): DecisionSectionResult => {
    if (sheet.rowCount > 3) sheet.addRow([])
    const sectionRow = sheet.addRow([sectionTitle])
    sheet.mergeCells(sectionRow.number, 1, sectionRow.number, maxColumns)
    sectionRow.height = 24
    sectionRow.font = { bold: true, size: 12, color: { argb: `FF${navy}` } }
    sectionRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6E3' } }
    sectionRow.alignment = { vertical: 'middle' }
    const headerRow = sheet.addRow(headers)
    headerRow.height = 30
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    for (let column = 1; column <= headers.length; column++) {
      const cell = headerRow.getCell(column)
      cell.border = thinBorder
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E4A5F' } }
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    }
    const firstDataRow = headerRow.number + 1
    if (!rows.length) {
      const messageRow = sheet.addRow([options.emptyMessage || 'Aucune donnée disponible.'])
      for (let column = 1; column <= maxColumns; column++) {
        const cell = messageRow.getCell(column)
        cell.border = thinBorder
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } }
      }
      sheet.mergeCells(messageRow.number, 1, messageRow.number, maxColumns)
      messageRow.font = { italic: true, color: { argb: 'FF6B7C86' } }
      messageRow.getCell(1).alignment = { vertical: 'middle', wrapText: true }
      messageRow.height = 24
      return { headerRowNumber: headerRow.number, firstDataRow, lastDataRow: headerRow.number, endRowNumber: messageRow.number }
    }
    rows.forEach((row, index) => {
      const added = sheet.addRow(row)
      const isTotal = Boolean(options.totalRow && index === rows.length - 1)
      let maxLines = 1
      for (let column = 1; column <= headers.length; column++) {
        const value = row[column - 1]
        const cell = added.getCell(column)
        cell.border = thinBorder
        cell.alignment = { vertical: 'top', horizontal: typeof value === 'number' ? 'right' : 'left', wrapText: true }
        if (isTotal) cell.font = { bold: true }
        if (!isTotal && index % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${sand}` } }
        if (typeof value === 'number') {
          if (options.percentColumns?.includes(column)) cell.numFmt = '0.0%'
          else if (options.integerColumns?.includes(column)) cell.numFmt = '#,##0'
          else if (options.decimalColumns?.includes(column)) cell.numFmt = '#,##0.0'
          const customFormat = options.rowFormats?.[index]?.[column]
          if (customFormat) cell.numFmt = customFormat
        } else if (typeof value === 'string') {
          const columnWidth = sheet.getColumn(column).width || 12
          const charsPerLine = Math.max(6, columnWidth * 1.08)
          const lines = value.split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / charsPerLine)), 0)
          maxLines = Math.max(maxLines, lines)
        }
      }
      if (maxLines > 1) added.height = Math.min(180, Math.max(20, maxLines * 13.5 + 5))
    })
    return {
      headerRowNumber: headerRow.number,
      firstDataRow,
      lastDataRow: headerRow.number + rows.length - (options.totalRow ? 1 : 0),
      endRowNumber: headerRow.number + rows.length,
    }
  }
  const addDecisionNotes = (sheet: ExcelJS.Worksheet, maxColumns: number, sectionTitle: string, lines: string[], options: { bullet?: boolean } = {}) => {
    if (sheet.rowCount > 3) sheet.addRow([])
    const sectionRow = sheet.addRow([sectionTitle])
    sheet.mergeCells(sectionRow.number, 1, sectionRow.number, maxColumns)
    sectionRow.height = 24
    sectionRow.font = { bold: true, size: 12, color: { argb: `FF${navy}` } }
    sectionRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6E3' } }
    sectionRow.alignment = { vertical: 'middle' }
    const content = lines.length ? lines : ['—']
    const totalWidth = Array.from({ length: maxColumns }, (_, index) => sheet.getColumn(index + 1).width || 12).reduce((sum, width) => sum + width, 0)
    const charsPerLine = Math.max(24, totalWidth * 1.05)
    content.forEach((line, index) => {
      const text = options.bullet ? `• ${line}` : line
      const row = sheet.addRow([text])
      for (let column = 1; column <= maxColumns; column++) {
        const cell = row.getCell(column)
        cell.border = thinBorder
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: index % 2 === 1 ? `FF${sand}` : 'FFFFFFFF' } }
      }
      sheet.mergeCells(row.number, 1, row.number, maxColumns)
      row.font = { size: 10, color: { argb: 'FF263746' } }
      row.getCell(1).alignment = { vertical: 'top', wrapText: true }
      const lineCount = text.split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / charsPerLine)), 0)
      row.height = Math.min(180, Math.max(20, lineCount * 13.5 + 6))
    })
  }

  const teams = data.teams || []
  const pilotage = data.pilotage
  const actions = data.actions || []
  const charts: ChartSpec[] = []
  const teamLabelById = new Map<string, string>(TEAMS.map(team => [team.id, team.label]))
  for (const team of teams) teamLabelById.set(team.team.id, team.team.label)

  if (teams.length) {
    const teamSheet = createDecisionSheet(
      'Analyse équipes',
      'Analyse par équipe — Pôle 1',
      'Périmètre : données importées complètes (identique à la section Équipes & Performance affichée). Objectif mensuel équipe = moyenne du volume mensuel sur les mois complets (sinon tous les mois) ; objectif individuel = objectif équipe / effectif.',
      [24, 26, 13, 15, 15, 15, 15, 15, 13, 13, 12, 12, 12, 12, 13, 13, 13, 13, 36, 36],
    )
    const maxColumns = 20
    const totalSize = teams.reduce((sum, team) => sum + team.size, 0)
    const totalProduction = teams.reduce((sum, team) => sum + team.production, 0)
    const totalMonthlyTarget = teams.reduce((sum, team) => sum + team.monthlyTarget, 0)
    const totalReferenceVolume = teams.reduce((sum, team) => sum + team.referenceVolume, 0)
    const totalControls = teams.reduce((sum, team) => sum + team.controls, 0)
    const totalOk = teams.reduce((sum, team) => sum + team.ok, 0)
    const totalKo = teams.reduce((sum, team) => sum + team.ko, 0)
    const totalPending = teams.reduce((sum, team) => sum + team.pending, 0)
    const totalCancellations = teams.reduce((sum, team) => sum + team.cancellations, 0)
    const totalInternal = teams.reduce((sum, team) => sum + team.internalCancellations, 0)
    const totalBasisMonths = [...new Set(teams.flatMap(team => team.targetBasisMonths))].sort()
    const referenceMonths = [...new Set(teams.map(team => team.referenceMonth).filter(Boolean))].sort()
    const totalReferencePartial = teams.some(team => team.referencePartial)

    const teamSummaryRows: (string | number | null)[][] = [
      ...teams.map(team => [
        team.team.label,
        team.size,
        team.production,
        team.averageMonthlyVolume,
        team.monthlyTarget,
        team.targetPerCollaborator,
        team.referenceMonth ? `${formatMonthLabel(team.referenceMonth)}${team.referencePartial ? ' (partiel)' : ''}` : '—',
        team.referenceVolume,
        team.referenceTargetAchieved === null ? '—' : team.referenceTargetAchieved ? 'Oui' : 'Non',
        ratioOrNull(team.referenceVolume, team.monthlyTarget),
        team.controls,
        team.ok,
        team.ko,
        team.pending,
        team.conformity === null ? null : team.conformity / 100,
        team.cancellations,
        team.internalCancellations,
        ratioOrNull(team.cancellations, team.size),
        team.targetBasisMonths.length ? team.targetBasisMonths.map(formatMonthLabel).join(', ') : '—',
      ]),
      [
        'Total Pôle 1',
        totalSize,
        totalProduction,
        totalMonthlyTarget,
        totalMonthlyTarget,
        totalSize > 0 ? totalMonthlyTarget / totalSize : null,
        referenceMonths.length ? `${referenceMonths.map(formatMonthLabel).join(', ')}${totalReferencePartial ? ' (partiel)' : ''}` : '—',
        totalReferenceVolume,
        totalMonthlyTarget > 0 ? (totalReferenceVolume >= totalMonthlyTarget ? 'Oui' : 'Non') : '—',
        ratioOrNull(totalReferenceVolume, totalMonthlyTarget),
        totalControls,
        totalOk,
        totalKo,
        totalPending,
        totalOk + totalKo > 0 ? totalOk / (totalOk + totalKo) : null,
        totalCancellations,
        totalInternal,
        totalSize > 0 ? totalCancellations / totalSize : null,
        totalBasisMonths.length ? totalBasisMonths.map(formatMonthLabel).join(', ') : '—',
      ],
    ]
    const teamSummarySection = addDecisionSection(
      teamSheet,
      maxColumns,
      'Synthèse par équipe',
      ['Équipe', 'Effectif', 'Production totale', 'Moyenne mensuelle équipe', 'Objectif mensuel équipe', 'Objectif mensuel / collaborateur', 'Mois de référence', 'Production mois de référence', 'Objectif mensuel atteint', 'Taux de réalisation', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux de conformité', 'Annulations', 'Annulations internes', 'Annulations / collaborateur', 'Base de calcul de l’objectif'],
      teamSummaryRows,
      { integerColumns: [2, 3, 11, 12, 13, 14, 16, 17], decimalColumns: [4, 5, 6, 8, 18], percentColumns: [10, 15], totalRow: true },
    )

    const collaboratorRows: (string | number | null)[][] = teams.flatMap(team => [...team.collaborators]
      .sort((a, b) => b.production - a.production || a.name.localeCompare(b.name, 'fr'))
      .map(member => [
        team.team.label,
        member.name,
        member.displayId,
        member.production,
        member.monthlyAverage,
        member.monthlyTarget,
        member.referenceMonthVolume,
        member.targetAchieved === null ? '—' : member.targetAchieved ? 'Oui' : 'Non',
        member.achievementPct === null ? null : member.achievementPct / 100,
        member.controls,
        member.ok,
        member.ko,
        member.pending,
        member.conformity === null ? null : member.conformity / 100,
        member.cancellations,
        member.cancellationsBySource.INTERNE,
        member.monthlyTarget > 0 ? member.referenceMonthVolume - member.monthlyTarget : null,
        member.ok + member.ko > 0 ? member.ko / (member.ok + member.ko) : null,
        member.topClients.slice(0, 3).map(entry => `${entry.client} (${entry.volume})`).join(' · ') || '—',
        member.topKoReasons.slice(0, 3).map(entry => `${entry.reason} (${entry.count})`).join(' · ') || '—',
      ]))
    addDecisionSection(
      teamSheet,
      maxColumns,
      'Détail par collaborateur',
      ['Équipe', 'Collaborateur', 'Matricule', 'Production totale', 'Moyenne mensuelle', 'Objectif mensuel individuel', 'Production mois de référence', 'Objectif mensuel atteint', 'Taux de réalisation', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux de conformité', 'Annulations', 'Annulations internes', 'Écart vs objectif', 'Taux de KO', 'Top clients', 'Top motifs KO'],
      collaboratorRows,
      { integerColumns: [4, 7, 10, 11, 12, 13, 15, 16], decimalColumns: [5, 6, 17], percentColumns: [9, 14, 18], emptyMessage: 'Aucun collaborateur configuré dans les équipes.' },
    )

    const teamMonthlyRows: (string | number | null)[][] = teams.flatMap(team => team.monthly.map(point => [
      team.team.label,
      `${point.label}${point.partial ? ' *' : ''}`,
      point.partial ? 'Oui' : 'Non',
      point.volume,
      point.target,
      point.volume - point.target,
      ratioOrNull(point.volume, point.target),
      point.controls,
      point.ok,
      point.ko,
      point.pending,
      point.conformity === null ? null : point.conformity / 100,
      point.cancellations,
      point.internalCancellations,
    ]))
    addDecisionSection(
      teamSheet,
      maxColumns,
      'Évolution mensuelle par équipe',
      ['Équipe', 'Mois', 'Partiel', 'Production', 'Objectif mensuel équipe', 'Écart vs objectif', 'Taux de réalisation', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux de conformité', 'Annulations', 'Annulations internes'],
      teamMonthlyRows,
      { integerColumns: [4, 8, 9, 10, 11, 13, 14], decimalColumns: [5, 6], percentColumns: [7, 12], emptyMessage: 'Aucune évolution mensuelle disponible.' },
    )

    const teamClientRows: (string | number | null)[][] = teams.flatMap(team => team.clients.map(client => [
      team.team.label,
      client.client,
      client.production,
      client.controls,
      client.ok,
      client.ko,
      client.pending,
      client.conformity === null ? null : client.conformity / 100,
    ]))
    addDecisionSection(
      teamSheet,
      maxColumns,
      'Clients par équipe',
      ['Équipe', 'Client', 'Production', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux conformité'],
      teamClientRows,
      { integerColumns: [3, 4, 5, 6, 7], percentColumns: [8], emptyMessage: 'Aucun client associé aux équipes.' },
    )

    const teamKoRows: (string | number | null)[][] = teams.flatMap(team => team.koReasons.map(reason => [
      team.team.label,
      reason.reason,
      reason.count,
      ratioOrNull(reason.count, team.ko),
      ratioOrNull(reason.count, totalKo),
    ]))
    addDecisionSection(
      teamSheet,
      maxColumns,
      'Motifs de KO par équipe',
      ['Équipe', 'Motif de KO', 'Nombre de KO', 'Part des KO de l’équipe', 'Part des KO du Pôle 1'],
      teamKoRows,
      { integerColumns: [3], percentColumns: [4, 5], emptyMessage: 'Aucun KO enregistré pour les équipes.' },
    )

    addDecisionNotes(teamSheet, maxColumns, 'Méthode et périmètre', [
      'Périmètre : données importées complètes, identiques à la section Équipes & Performance affichée dans l’application.',
      'Objectif mensuel d’une équipe = moyenne de son volume mensuel sur les mois complets ; si aucun mois complet n’est disponible, moyenne sur tous les mois analysés. Objectif individuel = objectif mensuel de l’équipe / effectif.',
      'Écart vs objectif = production du mois de référence − objectif mensuel. Taux de réalisation = production du mois de référence / objectif mensuel.',
      'Les mois partiels (mois en cours) sont signalés « Oui » et par un astérisque (*) ; ils ne sont pas extrapolés.',
      'Taux de conformité = OK / (OK + KO). Taux de KO = KO / (OK + KO). Une cellule vide signifie que la base de calcul est absente.',
    ])

    if (teamSummarySection.lastDataRow >= teamSummarySection.firstDataRow) {
      const teamLabels = teams.map(team => team.team.label)
      const teamColors = teams.map(team => team.team.color)
      const categoryRef = rangeRef('Analyse équipes', 1, teamSummarySection.firstDataRow, 1, teamSummarySection.lastDataRow)
      const valueRef = (column: number) => rangeRef('Analyse équipes', column, teamSummarySection.firstDataRow, column, teamSummarySection.lastDataRow)
      const referenceMonthText = referenceMonths.length ? `${referenceMonths.map(formatMonthLabel).join(', ')}${totalReferencePartial ? ' (partiel)' : ''}` : '—'
      charts.push({
        kind: 'bar',
        title: 'Production totale par équipe',
        subtitle: 'Volume retenu Pôle 1 sur les données importées',
        categories: teamLabels,
        categoryRef,
        series: [{ name: 'Production totale', values: teams.map(team => team.production), color: '#738da0', colors: teamColors, formatCode: '#,##0' }],
        valueRefs: [valueRef(3)],
        dataLabels: true,
        axisFormat: '#,##0',
      })
      charts.push({
        kind: 'bar',
        title: 'Production de référence vs objectif mensuel',
        subtitle: `Mois de référence : ${referenceMonthText} · Objectif = moyenne mensuelle de l’équipe`,
        categories: teamLabels,
        categoryRef,
        series: [
          { name: `Production ${referenceMonths.length === 1 ? formatMonthLabel(referenceMonths[0]) : 'mois de référence'}`, values: teams.map(team => team.referenceVolume), color: '#738da0', formatCode: '#,##0.0' },
          { name: 'Objectif mensuel', values: teams.map(team => team.monthlyTarget), color: '#c4b79f', formatCode: '#,##0.0' },
        ],
        valueRefs: [valueRef(8), valueRef(5)],
        showLegend: true,
        dataLabels: true,
        axisFormat: '#,##0',
      })
      const teamConformity = teams.map(team => team.conformity === null ? null : team.conformity / 100)
      if (teamConformity.some(value => value !== null)) {
        charts.push({
          kind: 'bar',
          title: 'Taux de conformité par équipe',
          subtitle: 'OK / (OK + KO) sur les contrôles retenus',
          categories: teamLabels,
          categoryRef,
          series: [{ name: 'Taux de conformité', values: teamConformity, color: '#738da0', colors: teamColors, formatCode: '0.0%' }],
          valueRefs: [valueRef(15)],
          dataLabels: true,
          percentAxis: true,
        })
      }
      const teamAchievement = teams.map(team => team.monthlyTarget > 0 ? team.referenceVolume / team.monthlyTarget : null)
      if (teamAchievement.some(value => value !== null)) {
        charts.push({
          kind: 'bar',
          title: 'Taux de réalisation de l’objectif par équipe',
          subtitle: `Production du mois de référence / objectif mensuel${totalReferencePartial ? ' · mois partiel' : ''}`,
          categories: teamLabels,
          categoryRef,
          series: [{ name: 'Taux de réalisation', values: teamAchievement, color: '#819987', colors: teamColors, formatCode: '0.0%' }],
          valueRefs: [valueRef(10)],
          dataLabels: true,
          percentAxis: true,
        })
      }
    }
  }

  if (pilotage) {
    const pilotageColumns = [32, 20, 20, 18, 18, 14, 14, 14, 14, 14, 14, 14, 14, 14]
    const pilotageSheet = createDecisionSheet(
      'Pilotage & Décision',
      'Pilotage & Décision — Pôle 1',
      'Périmètre : données importées complètes (identique à la section Pilotage & Décision affichée). Comparaisons à date comparable lorsqu’un mois est partiel.',
      pilotageColumns,
    )
    const latestLabel = pilotage.latestMonth ? formatMonthLabel(pilotage.latestMonth) : '—'
    const previousLabel = pilotage.previousMonth ? formatMonthLabel(pilotage.previousMonth) : '—'
    const hasPrevious = Boolean(pilotage.previousMonth)
    const focus = pilotage.focus
    const previous = pilotage.previous
    const comparison = pilotage.comparison

    addDecisionNotes(
      pilotageSheet,
      14,
      `Synthèse mensuelle — ${latestLabel}${pilotage.summary.partial ? ' (mois partiel)' : ''}`,
      pilotage.summary.bullets.length ? pilotage.summary.bullets : ['Aucune synthèse disponible.'],
      { bullet: true },
    )

    const kpiRows: (string | number | null)[][] = [
      ['Production', focus.production, hasPrevious ? previous.production : null, comparison.productionDelta, comparison.productionDeltaPct === null ? null : comparison.productionDeltaPct / 100],
      ['Contrôles', focus.controls, hasPrevious ? previous.controls : null, comparison.controlsComparable ? focus.controls - previous.controls : null, null],
      ['OK', focus.ok, hasPrevious ? previous.ok : null, comparison.controlsComparable ? focus.ok - previous.ok : null, null],
      ['KO', focus.ko, hasPrevious ? previous.ko : null, comparison.koDelta, comparison.koDeltaPct === null ? null : comparison.koDeltaPct / 100],
      ['À statuer', focus.pending, hasPrevious ? previous.pending : null, comparison.controlsComparable ? focus.pending - previous.pending : null, null],
      ['Taux de conformité', focus.conformity === null ? null : focus.conformity / 100, hasPrevious && previous.conformity !== null ? previous.conformity / 100 : null, comparison.conformityDeltaPts, null],
      ['Annulations', focus.cancellations, hasPrevious ? previous.cancellations : null, comparison.cancellationsDelta, comparison.cancellationsDeltaPct === null ? null : comparison.cancellationsDeltaPct / 100],
      ['Annulations internes', focus.internalCancellations, hasPrevious ? previous.internalCancellations : null, comparison.internalDelta, comparison.internalDeltaPct === null ? null : comparison.internalDeltaPct / 100],
    ]
    const kpiRowFormats: Record<number, Record<number, string>> = {
      0: { 2: '#,##0', 3: '#,##0', 4: signedIntegerFormat, 5: signedPercentFormat },
      1: { 2: '#,##0', 3: '#,##0', 4: signedIntegerFormat },
      2: { 2: '#,##0', 3: '#,##0', 4: signedIntegerFormat },
      3: { 2: '#,##0', 3: '#,##0', 4: signedIntegerFormat, 5: signedPercentFormat },
      4: { 2: '#,##0', 3: '#,##0', 4: signedIntegerFormat },
      5: { 2: '0.0%', 3: '0.0%', 4: signedPointsFormat },
      6: { 2: '#,##0', 3: '#,##0', 4: signedIntegerFormat, 5: signedPercentFormat },
      7: { 2: '#,##0', 3: '#,##0', 4: signedIntegerFormat, 5: signedPercentFormat },
    }
    addDecisionSection(
      pilotageSheet,
      14,
      'Indicateurs clés — mois analysé vs mois précédent',
      ['Indicateur', `Mois analysé — ${latestLabel}`, `Mois précédent — ${previousLabel}`, 'Écart', 'Écart relatif'],
      kpiRows,
      { rowFormats: kpiRowFormats },
    )
    const compareDay = pilotage.compareDay
    const comparisonNote = !pilotage.latestMonth
      ? 'Aucun mois analysé : les indicateurs ne sont pas disponibles.'
      : compareDay
        ? `comparaison à date comparable (données du 1er au ${compareDay}) pour ${latestLabel} et ${previousLabel}.`
        : hasPrevious
          ? 'comparaison directe sur mois complets.'
          : 'aucun mois précédent consécutif disponible : les écarts ne sont pas calculés.'
    addDecisionLine(pilotageSheet, 14, `Lecture : ${comparisonNote} Une cellule vide correspond à une donnée non disponible ou non comparable.`, { italic: true })

    const criticalCount = pilotage.alerts.filter(alert => alert.severity === 'critical').length
    const warningCount = pilotage.alerts.filter(alert => alert.severity === 'warning').length
    const positiveCount = pilotage.alerts.filter(alert => alert.severity === 'positive').length
    const alertTotal = pilotage.alerts.length
    const severitySection = addDecisionSection(
      pilotageSheet,
      14,
      'Répartition des alertes par gravité',
      ['Gravité', 'Nombre d’alertes'],
      [['Critique', criticalCount], ['À surveiller', warningCount], ['Positif', positiveCount], ['Total', alertTotal]],
      { integerColumns: [2], totalRow: true },
    )
    if (alertTotal > 0) {
      charts.push({
        kind: 'bar',
        title: 'Alertes par gravité',
        subtitle: 'Répartition des alertes générées par le pilotage',
        categories: ['Critique', 'À surveiller', 'Positif'],
        categoryRef: rangeRef('Pilotage & Décision', 1, severitySection.firstDataRow, 1, severitySection.lastDataRow),
        series: [{ name: 'Alertes', values: [criticalCount, warningCount, positiveCount], color: '#c98d98', colors: ['#c98d98', '#c4b79f', '#819987'], formatCode: '0' }],
        valueRefs: [rangeRef('Pilotage & Décision', 2, severitySection.firstDataRow, 2, severitySection.lastDataRow)],
        dataLabels: true,
        axisFormat: '0',
      })
    }

    const pilotageMonthlyRows: (string | number | null)[][] = pilotage.monthly.map(point => [
      `${point.label}${point.partial ? ' *' : ''}`,
      point.partial ? 'Oui' : 'Non',
      point.production,
      point.controls,
      point.ok,
      point.ko,
      point.pending,
      point.conformity === null ? null : point.conformity / 100,
      point.cancellations,
      point.internalCancellations,
      point.productionDeltaPct === null ? null : point.productionDeltaPct / 100,
      point.koDelta,
      point.conformityDeltaPts,
      point.cancellationsDeltaPct === null ? null : point.cancellationsDeltaPct / 100,
    ])
    const pilotageMonthlyFormats: Record<number, Record<number, string>> = {}
    pilotageMonthlyRows.forEach((_, index) => {
      pilotageMonthlyFormats[index] = { 11: signedPercentFormat, 12: signedIntegerFormat, 13: signedPointsFormat, 14: signedPercentFormat }
    })
    const pilotageMonthlySection = addDecisionSection(
      pilotageSheet,
      14,
      'Évolution mensuelle — Pôle 1',
      ['Mois', 'Partiel', 'Production', 'Contrôles', 'OK', 'KO', 'À statuer', 'Taux conformité', 'Annulations', 'Annulations internes', 'Δ production %', 'Δ KO', 'Δ conformité (pts)', 'Δ annulations %'],
      pilotageMonthlyRows,
      { integerColumns: [3, 4, 5, 6, 7, 9, 10], percentColumns: [8], rowFormats: pilotageMonthlyFormats, emptyMessage: 'Aucun mois analysé.' },
    )
    if (pilotage.monthly.length && pilotageMonthlySection.lastDataRow >= pilotageMonthlySection.firstDataRow) {
      const monthlyLabels = pilotage.monthly.map(point => `${point.label}${point.partial ? ' *' : ''}`)
      const monthlyCategoryRef = rangeRef('Pilotage & Décision', 1, pilotageMonthlySection.firstDataRow, 1, pilotageMonthlySection.lastDataRow)
      charts.push({
        kind: 'bar',
        title: 'Évolution mensuelle de la production — Pôle 1',
        subtitle: 'Volume mensuel retenu ; * mois partiel non extrapolé',
        categories: monthlyLabels,
        categoryRef: monthlyCategoryRef,
        series: [{ name: 'Production Pôle 1', values: pilotage.monthly.map(point => point.production), color: '#738da0', formatCode: '#,##0' }],
        valueRefs: [rangeRef('Pilotage & Décision', 3, pilotageMonthlySection.firstDataRow, 3, pilotageMonthlySection.lastDataRow)],
        dataLabels: true,
        axisFormat: '#,##0',
      })
      const monthlyConformity = pilotage.monthly.map(point => point.conformity === null ? null : point.conformity / 100)
      if (monthlyConformity.some(value => value !== null)) {
        charts.push({
          kind: 'line',
          title: 'Évolution du taux de conformité — Pôle 1',
          subtitle: 'OK / (OK + KO) par mois ; * mois partiel',
          categories: monthlyLabels,
          categoryRef: monthlyCategoryRef,
          series: [{ name: 'Taux de conformité', values: monthlyConformity, color: '#819987', formatCode: '0.0%' }],
          valueRefs: [rangeRef('Pilotage & Décision', 8, pilotageMonthlySection.firstDataRow, 8, pilotageMonthlySection.lastDataRow)],
          percentAxis: true,
        })
      }
    }

    const trendLines = pilotage.trends.map(trend => `Tendance ${trend.type === 'positive' ? 'positive' : 'négative'} — ${trend.title} : ${trend.detail}`)
    addDecisionNotes(pilotageSheet, 14, 'Tendances observées', trendLines.length ? trendLines : ['Aucune tendance marquante sur les données importées.'], { bullet: true })
    addDecisionNotes(pilotageSheet, 14, 'Méthode et périmètre', [
      'Périmètre : données importées complètes, identiques à la section Pilotage & Décision affichée dans l’application.',
      'Les comparaisons mensuelles sont réalisées à date comparable lorsque l’un des deux mois est partiel (mois en cours).',
      'Taux de conformité = OK / (OK + KO). Les cellules vides correspondent à une base de calcul absente ou non comparable.',
      'Le détail des alertes, recommandations, problèmes et le suivi des actions figurent dans la feuille « Alertes & Actions ».',
    ])

    const actionSheet = createDecisionSheet(
      'Alertes & Actions',
      'Alertes, problèmes et suivi des actions — Pôle 1',
      'Périmètre : données importées complètes et actions saisies pendant la session (identique aux sections Pilotage & Décision affichées).',
      [18, 22, 34, 48, 32, 20, 20, 22, 14, 14, 14, 14],
    )
    const actionMaxColumns = 12
    const alertRows: (string | number | null)[][] = pilotage.alerts.map(alert => [
      severityLabel(alert.severity),
      alert.category,
      alert.title,
      alert.detail,
      alert.recommendation,
      alert.teamIds.length ? alert.teamIds.map(id => teamLabelById.get(id) || id).join(', ') : '—',
      alert.client || '—',
      alert.employeeName ? `${alert.employeeName}${alert.employeeId ? ` (${alert.employeeId})` : ''}` : alert.employeeId || '—',
      alert.month ? formatMonthLabel(alert.month) : '—',
    ])
    addDecisionSection(
      actionSheet,
      actionMaxColumns,
      'Alertes et recommandations',
      ['Gravité', 'Catégorie', 'Titre', 'Détail', 'Recommandation', 'Équipe(s) concernée(s)', 'Client', 'Collaborateur', 'Mois'],
      alertRows,
      { emptyMessage: 'Aucune alerte détectée sur les données importées.' },
    )

    const actionRows: (string | number | null)[][] = actions.map(action => [
      action.priority || '—',
      actionStatusLabel(action.status),
      action.title,
      action.detail || '—',
      action.owner || '—',
      action.team || '—',
      formatDueDate(action.dueDate),
      action.sourceAlertId ? 'Alerte Pilotage' : 'Action manuelle',
    ])
    addDecisionSection(
      actionSheet,
      actionMaxColumns,
      'Suivi des actions',
      ['Priorité', 'Statut', 'Intitulé', 'Détail', 'Responsable', 'Équipe', 'Échéance', 'Origine'],
      actionRows,
      { emptyMessage: 'Aucune action enregistrée dans le suivi pendant cette session.' },
    )

    const problemMetrics = (problem: PilotageProblem) => [
      problem.controls,
      problem.ko,
      problem.conformity === null ? null : problem.conformity / 100,
      problem.koDelta,
      problem.production,
      problem.productionDeltaPct === null ? null : problem.productionDeltaPct / 100,
      problem.cancellations ?? null,
    ]
    const buildProblemFormats = (rowCount: number): Record<number, Record<number, string>> => {
      const formats: Record<number, Record<number, string>> = {}
      for (let index = 0; index < rowCount; index++) formats[index] = { 9: signedIntegerFormat, 11: signedPercentFormat }
      return formats
    }
    const problemHeader = ['Gravité', 'Équipe(s)', 'Client', 'Problème détecté', 'Action recommandée', 'Contrôles', 'KO', 'Taux conformité', 'Δ KO', 'Production', 'Δ production %', 'Annulations']
    const clientProblemRows: (string | number | null)[][] = pilotage.clientProblems.map(problem => [
      severityLabel(problem.severity),
      problem.teamLabel || (problem.teamIds.length ? problem.teamIds.map(id => teamLabelById.get(id) || id).join(', ') : '—'),
      problem.secondary ? `${problem.label} (${problem.secondary})` : problem.label,
      problem.issue,
      problem.recommendation,
      ...problemMetrics(problem),
    ])
    addDecisionSection(
      actionSheet,
      actionMaxColumns,
      'Problèmes par client',
      problemHeader,
      clientProblemRows,
      { integerColumns: [6, 7, 10, 12], percentColumns: [8], rowFormats: buildProblemFormats(clientProblemRows.length), emptyMessage: 'Aucun problème client détecté sur le mois analysé.' },
    )

    const collaboratorProblemRows: (string | number | null)[][] = pilotage.collaboratorProblems.map(problem => [
      severityLabel(problem.severity),
      problem.teamLabel || (problem.teamIds.length ? problem.teamIds.map(id => teamLabelById.get(id) || id).join(', ') : '—'),
      `${problem.label}${problem.secondary ? ` (${problem.secondary})` : ''}`,
      problem.issue,
      problem.recommendation,
      ...problemMetrics(problem),
    ])
    addDecisionSection(
      actionSheet,
      actionMaxColumns,
      'Problèmes par collaborateur',
      ['Gravité', 'Équipe', 'Collaborateur', 'Problème détecté', 'Action recommandée', 'Contrôles', 'KO', 'Taux conformité', 'Δ KO', 'Production', 'Δ production %', 'Annulations'],
      collaboratorProblemRows,
      { integerColumns: [6, 7, 10, 12], percentColumns: [8], rowFormats: buildProblemFormats(collaboratorProblemRows.length), emptyMessage: 'Aucun problème collaborateur détecté sur le mois analysé.' },
    )

    const teamProblemRows: (string | number | null)[][] = pilotage.teamProblems.map(problem => [
      severityLabel(problem.severity),
      problem.label,
      problem.secondary || '—',
      problem.issue,
      problem.recommendation,
      ...problemMetrics(problem),
    ])
    addDecisionSection(
      actionSheet,
      actionMaxColumns,
      'Problèmes par équipe',
      ['Gravité', 'Équipe', 'Repère', 'Problème détecté', 'Action recommandée', 'Contrôles', 'KO', 'Taux conformité', 'Δ KO', 'Production', 'Δ production %', 'Annulations'],
      teamProblemRows,
      { integerColumns: [6, 7, 10, 12], percentColumns: [8], rowFormats: buildProblemFormats(teamProblemRows.length), emptyMessage: 'Aucun problème équipe détecté sur le mois analysé.' },
    )

    addDecisionNotes(actionSheet, actionMaxColumns, 'Méthode et périmètre', [
      'Périmètre : données importées complètes et suivi des actions de la session, identiques aux sections Pilotage & Décision affichées dans l’application.',
      'Les alertes, problèmes et recommandations sont calculés automatiquement à partir des données importées ; aucune donnée n’est inventée.',
      'Le suivi des actions reprend uniquement les actions saisies dans l’application pendant la session ; elles ne sont pas conservées après fermeture ou rafraîchissement de la page.',
      '« Suivi » indique un problème sans niveau de gravité critique ou avertissement (surveillance recommandée).',
    ])
  }

  if (cancelKpis.total > 0) {
    const sourceLabels = [...CANCELLATION_SOURCE_CATEGORIES]
    const sourceValues = sourceLabels.map(source => cancelKpis.bySource[source] ?? 0)
    if (sourceValues.some(value => value > 0) && cancelSourceSection.lastDataRow >= cancelSourceSection.firstDataRow) {
      charts.push({
        kind: 'bar',
        title: 'Annulations par source',
        subtitle: `${cancelKpis.total} annulation(s) — périmètre filtré`,
        categories: sourceLabels,
        categoryRef: rangeRef('Synthèse Annulations', 1, cancelSourceSection.firstDataRow, 1, cancelSourceSection.lastDataRow),
        series: [{ name: 'Annulations', values: sourceValues, color: '#c98d98', colors: ['#738da0', '#829987', '#c98d98', '#c4b79f', '#9aa9b4'], formatCode: '0' }],
        valueRefs: [rangeRef('Synthèse Annulations', 2, cancelSourceSection.firstDataRow, 2, cancelSourceSection.lastDataRow)],
        dataLabels: true,
        axisFormat: '0',
      })
    }
  }
  const topMotifs = [...reasons].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], 'fr')).slice(0, 8)
  if (topMotifs.length) {
    const motifFirstRow = 3
    const motifLastRow = motifFirstRow + topMotifs.length - 1
    charts.push({
      kind: 'bar',
      title: 'Top motifs de KO',
      subtitle: `${topMotifs.length} motif(s) le(s) plus fréquent(s) — contrôles filtrés`,
      categories: topMotifs.map(([reason]) => reason),
      categoryRef: rangeRef('Analyse motifs KO', 1, motifFirstRow, 1, motifLastRow),
      series: [{ name: 'Nombre de KO', values: topMotifs.map(([, group]) => group.count), color: '#c98d98', formatCode: '0' }],
      valueRefs: [rangeRef('Analyse motifs KO', 2, motifFirstRow, 2, motifLastRow)],
      dataLabels: true,
      axisFormat: '0',
    })
  }

  if (charts.length) {
    const chartSheet = workbook.addWorksheet('Graphiques')
    chartSheet.addRow(['Graphiques — Analyse équipes et Pilotage & Décision'])
    chartSheet.mergeCells(1, 1, 1, 18)
    chartSheet.getRow(1).height = 30
    chartSheet.getRow(1).font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
    chartSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${navy}` } }
    chartSheet.getRow(1).alignment = { vertical: 'middle' }
    chartSheet.columns = Array.from({ length: 18 }, () => ({ width: 11 }))
    const bands = Math.ceil(charts.length / 2)
    const noteRowNumber = 2 + bands * 19 + 1
    const noteRow = chartSheet.getRow(noteRowNumber)
    noteRow.getCell(1).value = 'Graphiques natifs Excel liés aux cellules des feuilles « Analyse équipes », « Pilotage & Décision », « Synthèse Annulations » et « Analyse motifs KO ». Les graphiques Équipes et Pilotage portent sur les données importées complètes ; les graphiques Annulations et Motifs KO reflètent les filtres actifs du classeur.'
    chartSheet.mergeCells(noteRowNumber, 1, noteRowNumber, 18)
    noteRow.font = { italic: true, size: 10, color: { argb: 'FF526572' } }
    noteRow.getCell(1).alignment = { vertical: 'top', wrapText: true }
    noteRow.height = 32
    chartSheet.views = [{ state: 'frozen', ySplit: 1 }]
  }

  const buffer = await workbook.xlsx.writeBuffer()
  const bytes = buffer as unknown as { buffer: ArrayBuffer; byteOffset: number; byteLength: number }
  const rawBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  return charts.length ? injectNativeCharts(rawBuffer, 'Graphiques', charts) : rawBuffer
}
