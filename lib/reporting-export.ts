import ExcelJS from 'exceljs'
import { formatMonthLabel, monthKeyOfDate } from './production-period'
import type { Control, Issue, Production } from './reporting-types'

export type ExportData = { production: Production[]; controls: Control[]; issues: Issue[]; periodLabel: string; centreVolume: number; centreProduction?: Production[] }
const key = (...values: string[]) => JSON.stringify(values)
const productionMonth = (item: Production) => item.monthKey || monthKeyOfDate(item.date)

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
  const buffer = await workbook.xlsx.writeBuffer()
  const bytes = buffer as unknown as { buffer: ArrayBuffer; byteOffset: number; byteLength: number }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}
