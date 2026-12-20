import { clientFromFilename, createClientResolver, manualClientAliases, normalizeClientName, similarToken } from './client-name'
import { normalizeCancellationSource, UNKNOWN_CANCELLATION_SOURCE } from './cancellations'
import { isPole1ClientLabel, pole1ClientLabel } from './pole1-clients'
import { formatMonthLabel, monthKeyOfDate, parsePeriodKey, periodFromFilename, recordPeriod, sheetMonths, toMonthKey } from './production-period'
import type { Analysis, Cancellation, CancellationFileInfo, Control, Employee, Issue, ParsedSheet, Production, ProductionFileInfo, Status } from './reporting-types'

const CS_TARGET = normalizeTarget('CENTRE DE GESTION CONTRATS')
function normalizeTarget(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() }
const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const tokensOf = (value: unknown) => normalize(value).split(' ').filter(Boolean)
const text = (value: unknown) => value instanceof Date ? value.toLocaleDateString('fr-FR') : String(value ?? '').trim()
const numberValue = (value: unknown) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  let raw = String(value ?? '').replace(/[\s\u00a0€$]/g, '')
  if (/^[-+]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(raw)) raw = raw.replace(/\./g, '').replace(',', '.')
  else if (/^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw)) raw = raw.replace(/,/g, '')
  else raw = raw.replace(',', '.')
  const n = Number(raw.replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}
const get = (row: Record<string, unknown>, mapping: Record<string, string>, key: string) => mapping[key] ? row[mapping[key]] : undefined
const makeDate = (year: number, month: number, day: number): Date | null => {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}
const excelSerialDate = (serial: number) => {
  const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000))
  return makeDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate())
}
const dateValue = (value: unknown): Date | null => {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    const utcMidnight = value.getUTCHours() === 0 && value.getUTCMinutes() === 0 && value.getUTCSeconds() === 0
    return utcMidnight ? makeDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()) : makeDate(value.getFullYear(), value.getMonth() + 1, value.getDate())
  }
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? excelSerialDate(value) : null
  const raw = String(value ?? '').trim()
  if (!raw) return null
  if (/^\d{5}(?:\.\d+)?$/.test(raw)) return excelSerialDate(Number(raw))
  const french = raw.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/)
  if (french) {
    const first = Number(french[1]), second = Number(french[2])
    const year = french[3].length === 2 ? 2000 + Number(french[3]) : Number(french[3])
    return second > 12 && first <= 12 ? makeDate(year, first, second) : makeDate(year, second, first)
  }
  // Format dégradé sans second séparateur, ex. « 30/072026 » → 30/07/2026.
  const concatenated = raw.match(/^(\d{1,2})[/.\-](\d{1,2})((?:19|20)\d{2})$/)
  if (concatenated) {
    const first = Number(concatenated[1]), second = Number(concatenated[2]), year = Number(concatenated[3])
    return second <= 12 ? makeDate(year, second, first) : makeDate(year, first, second)
  }
  const iso = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (iso) return makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return null
  return makeDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate())
}
const isTotalRow = (row: Record<string, unknown>) => Object.values(row).some(value => /^(total|sous[\s.-]*total|subtotal)(?:\b|[\s:._-])/i.test(text(value)))
const employeeName = (record: Record<string, unknown>, mapping: Record<string, string>) => {
  const full = text(get(record, mapping, 'employee'))
  const first = text(get(record, mapping, 'firstName'))
  const last = text(get(record, mapping, 'lastName'))
  return full || [first, last].filter(Boolean).join(' ')
}
const toStatus = (value: unknown): Status => {
  const normalized = normalize(value)
  if (['ok', 'conforme', 'conformite', 'valide', 'valid', 'oui', '1'].includes(normalized) || normalized.startsWith('ok ')) return 'OK'
  if (['ko', 'non conforme', 'nonconforme', 'non conformite', 'refuse', 'refus', 'non', '0'].includes(normalized) || normalized.startsWith('ko ') || normalized.startsWith('non conforme ')) return 'KO'
  return 'À statuer'
}
const dateKey = (date: Date | null) => date ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : 'sans-date'
const periodFields = (record: Record<string, unknown>, mapping: Record<string, string>, date: Date | null) => {
  const key = recordPeriod(record, mapping) || monthKeyOfDate(date)
  const period = parsePeriodKey(key)
  const limit = toMonthKey(new Date().getFullYear(), new Date().getMonth() + 1)
  if (period && period.key <= limit) return { year: period.year, month: period.month, monthKey: period.key }
  return { year: date ? date.getFullYear() : null, month: date ? date.getMonth() + 1 : null, monthKey: date ? toMonthKey(date.getFullYear(), date.getMonth() + 1) : '' }
}

export function buildAnalysis(sheets: ParsedSheet[], employees: Employee[], aliases: Record<string, string> = {}): Analysis {
  const issues: Issue[] = [], production: Production[] = [], controls: Control[] = [], centreProduction: Production[] = []
  const currentMonthKey = toMonthKey(new Date().getFullYear(), new Date().getMonth() + 1)
  const futureDates = new Map<string, { source: string; sheet: string; label: string; count: number; samples: Set<string> }>()
  const flagFutureDate = (scope: 'production' | 'control' | 'cancellation', source: string, sheet: string, date: Date) => {
    const key = `${scope}\u0000${source}\u0000${sheet}`
    const entry = futureDates.get(key) || { source, sheet, label: scope === 'production' ? 'ligne(s) de production' : scope === 'control' ? 'contrôle(s)' : 'annulation(s)', count: 0, samples: new Set<string>() }
    entry.count++
    if (entry.samples.size < 4 && !entry.samples.has(date.toLocaleDateString('fr-FR'))) entry.samples.add(date.toLocaleDateString('fr-FR'))
    futureDates.set(key, entry)
  }
  const rowDate = (raw: unknown, scope: 'production' | 'control' | 'cancellation', source: string, sheet: string): { date: Date | null; future: boolean } => {
    const parsed = dateValue(raw)
    if (!parsed) return { date: null, future: false }
    const month = monthKeyOfDate(parsed)
    if (month && month > currentMonthKey) { flagFutureDate(scope, source, sheet, parsed); return { date: null, future: true } }
    return { date: parsed, future: false }
  }
  const configured = employees.filter(employee => employee.id.trim())
  const idCounts = new Map<string, number>()
  configured.forEach(employee => idCounts.set(normalize(employee.id), (idCounts.get(normalize(employee.id)) || 0) + 1))
  idCounts.forEach((count, id) => { if (count > 1) issues.push({ source: 'Paramètres de session', type: 'Matricule configuré en double', detail: `Le matricule « ${id} » apparaît plusieurs fois. Aucune de ses lignes ne sera rapprochée.` }) })
  const uniqueEmployees = configured.filter(employee => idCounts.get(normalize(employee.id)) === 1)
  const employeeById = new Map(uniqueEmployees.map(employee => [normalize(employee.id), employee]))
  const nameMatches = new Map<string, Employee[]>()
  for (const employee of uniqueEmployees) {
    for (const variant of [employee.name, employee.firstName && `${employee.name} ${employee.firstName}`, employee.firstName && `${employee.firstName} ${employee.name}`].filter(Boolean) as string[]) {
      const key = normalize(variant)
      if (!key) continue
      const matches = nameMatches.get(key) || []
      if (!matches.some(match => match.id === employee.id)) matches.push(employee)
      nameMatches.set(key, matches)
    }
  }
  const employeeByName = new Map<string, Employee>()
  nameMatches.forEach((matches, key) => { if (matches.length === 1) employeeByName.set(key, matches[0]) })
  const employeeTokens = uniqueEmployees.map(employee => ({ employee, tokens: [...tokensOf(employee.name), ...tokensOf(employee.firstName || '')] })).filter(item => item.tokens.length)

  const findEmployee = (id: string, name: string): { employee?: Employee; unknownReason?: 'ambiguous' | 'not-found' | 'empty' } => {
    const idKey = normalize(id)
    if (idKey) { const match = employeeById.get(idKey); if (match) return { employee: match } }
    const nameKey = normalize(name)
    if (nameKey) {
      const exact = employeeByName.get(nameKey)
      if (exact) return { employee: exact }
      const candidateTokens = nameKey.split(' ').filter(Boolean)
      if (candidateTokens.length) {
        const matches = employeeTokens.filter(item => candidateTokens.every(token => item.tokens.some(other => token === other || similarToken(token, other)))).map(item => item.employee)
        if (matches.length === 1) return { employee: matches[0] }
        if (matches.length > 1) return { unknownReason: 'ambiguous' }
      }
    }
    return { unknownReason: idKey || nameKey ? 'not-found' : 'empty' }
  }

  const mergedAliases = { ...manualClientAliases, ...Object.fromEntries(Object.entries(aliases).filter(([, canonical]) => String(canonical ?? '').trim())) }
  const aliasLookup = new Map(Object.entries(mergedAliases).map(([alias, canonical]) => [normalizeClientName(alias), String(canonical).trim()] as const).filter(([key]) => key))
  const employeeNoise = employees.flatMap(employee => [employee.name, employee.firstName || ''].filter(Boolean))
  const productionSheets = sheets.filter(sheet => sheet.kind === 'production')
  const clientSheets = productionSheets.filter(sheet => sheet.mapping.scope !== 'collaborator' && (sheet.mapping.client || sheet.mapping.pivot !== 'daily'))
  const collabSheets = productionSheets.filter(sheet => sheet.mapping.scope === 'collaborator')
  const primaryProductionSheets = new Set(clientSheets.length ? clientSheets : productionSheets)

  const clientStats = new Map<string, { count: number; groups: Set<string>; inPole1: boolean }>()
  for (const sheet of clientSheets) {
    if (!sheet.mapping.client || !sheet.mapping.cs || !sheet.mapping.employeeId) continue
    for (const record of sheet.records) {
      if (isTotalRow(record)) continue
      const raw = text(get(record, sheet.mapping, 'client'))
      if (!raw) continue
      const group = sheet.mapping.clientGroup ? text(get(record, sheet.mapping, 'clientGroup')) : ''
      const canonical = pole1ClientLabel(raw, group) || aliasLookup.get(normalizeClientName(raw)) || raw
      const stat = clientStats.get(canonical) || { count: 0, groups: new Set<string>(), inPole1: false }
      stat.count++
      if (group) stat.groups.add(group)
      const cs = text(get(record, sheet.mapping, 'cs'))
      const id = text(get(record, sheet.mapping, 'employeeId'))
      if (normalize(cs) === CS_TARGET && employeeById.has(normalize(id))) stat.inPole1 = true
      clientStats.set(canonical, stat)
    }
  }
  const clientCandidates = [...clientStats.entries()].sort((a, b) => b[1].count - a[1].count)
  const resolveClient = createClientResolver(
    clientCandidates.map(([name, stat]) => ({ name, groups: [...stat.groups] })),
    mergedAliases,
    employeeNoise,
    clientCandidates.filter(([, stat]) => stat.inPole1).map(([name]) => name),
  )
  const hasProductionClients = clientCandidates.length > 0

  const productionClientCache = new Map<string, string>()
  const resolveProductionClient = (rawClient: string, sheet: ParsedSheet, rawGroup = ''): string => {
    const raw = rawClient.trim()
    const pole1 = pole1ClientLabel(raw, rawGroup)
    if (pole1) return pole1
    if (sheet.mapping.client && raw) {
      const cacheKey = `${raw}\u0000${rawGroup}`
      const cached = productionClientCache.get(cacheKey)
      if (cached) return cached
      const aliased = aliasLookup.get(normalizeClientName(raw))
      const result = aliased
        ? (clientStats.has(aliased) ? aliased : resolveClient(aliased, false) || aliased)
        : (clientStats.has(raw) ? raw : resolveClient(raw, false) || raw)
      productionClientCache.set(cacheKey, result)
      return result
    }
    return clientFromFilename(sheet.source, employeeNoise) || 'Client non renseigné'
  }

  const controlClientCache = new Map<string, { client: string; matched: boolean }>()
  const resolveControlClient = (rawClient: string, source: string, hasClientColumn: boolean): { client: string; matched: boolean } => {
    const cacheKey = `${hasClientColumn ? 'C' : 'N'}|${source}\u0000${rawClient}`
    const cached = controlClientCache.get(cacheKey)
    if (cached) return cached
    let result: { client: string; matched: boolean } | null = null
    if (hasClientColumn && rawClient.trim()) {
      const pole1 = pole1ClientLabel(rawClient)
      if (pole1) result = { client: pole1, matched: true }
      else {
        const aliased = aliasLookup.get(normalizeClientName(rawClient))
        const resolved = aliased ? (clientStats.has(aliased) ? aliased : resolveClient(aliased, false) || aliased) : resolveClient(rawClient, false)
        if (aliased) result = { client: resolved || aliased, matched: true }
        else if (resolved) result = { client: resolved, matched: true }
      }
    }
    if (!result) {
      for (const segment of [...new Set(source.split(/[\\/]/).filter(Boolean).reverse())]) {
        const match = resolveClient(segment, true)
        if (match) { result = { client: match, matched: true }; break }
      }
    }
    if (result) {
      const pole1 = pole1ClientLabel(result.client)
      if (pole1) result = { ...result, client: pole1 }
    }
    if (!result) {
      const filenameLabel = clientFromFilename(source, employeeNoise)
      const pole1 = pole1ClientLabel(filenameLabel)
      result = filenameLabel
        ? { client: pole1 || filenameLabel, matched: !hasProductionClients }
        : rawClient.trim() ? { client: pole1ClientLabel(rawClient) || rawClient.trim(), matched: false } : { client: 'Client non renseigné', matched: false }
    }
    controlClientCache.set(cacheKey, result)
    return result
  }

  const pendingClientIssues = new Map<string, { row?: number; detail: string }>()
  const noteUnmatchedClient = (source: string, row: number | undefined, label: string) => {
    if (!hasProductionClients || pendingClientIssues.has(source)) return
    const sample = label.replace(/'/g, '').trim() || 'extrait du fichier'
    pendingClientIssues.set(source, { row, detail: `« ${label || source} » ne correspond à aucune raison sociale de la production. Ajoutez la correspondance dans Paramètres au format « ${sample};RAISON SOCIALE » (ou dans lib/client-name.ts).` })
  }

  const centreSheets = collabSheets.length ? collabSheets : clientSheets
  const centreRowSeen = new Map<string, string>()
  const centreDuplicates = new Map<string, { source: string; sheet: string; rows: number }>()
  for (const sheet of centreSheets) {
    if (!sheet.mapping.cs || !sheet.mapping.employeeId) continue
    for (const record of sheet.records) {
      if (isTotalRow(record)) continue
      const cs = text(get(record, sheet.mapping, 'cs'))
      if (normalize(cs) !== CS_TARGET) continue
      const rawVolume = get(record, sheet.mapping, 'volume')
      if (sheet.mapping.volume && !text(rawVolume)) continue
      const volume = sheet.mapping.volume ? numberValue(rawVolume) : 1
      if (!(volume > 0)) continue
      const { date } = rowDate(get(record, sheet.mapping, 'date'), 'production', sheet.source, sheet.sheet)
      const employeeId = text(get(record, sheet.mapping, 'employeeId'))
      const employee = employeeName(record, sheet.mapping)
      const contract = text(get(record, sheet.mapping, 'contract'))
      const signature = `${normalize(employeeId)}|${normalize(employee)}|${dateKey(date)}|${volume}|${normalize(contract)}`
      const previousSource = centreRowSeen.get(signature)
      if (previousSource && previousSource !== sheet.source) {
        const key = `${sheet.source}\u0000${sheet.sheet}`
        const entry = centreDuplicates.get(key) || { source: sheet.source, sheet: sheet.sheet, rows: 0 }
        entry.rows++
        centreDuplicates.set(key, entry)
        continue
      }
      if (!previousSource) centreRowSeen.set(signature, sheet.source)
      centreProduction.push({
        client: sheet.mapping.client ? text(get(record, sheet.mapping, 'client')) || 'Client non renseigné' : '',
        employee, employeeId, date, volume, contract, cs, source: sheet.source, row: Number(record.__row) || 0,
        ...periodFields(record, sheet.mapping, date),
      })
    }
  }
  centreDuplicates.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Doublon potentiel', detail: `${rows} ligne(s) de production Centre (feuille « ${sheet} ») déjà présente(s) dans un autre fichier : exclue(s) pour éviter un double comptage.` }))

  const productionMonthSeen = new Map<string, string>()
  const productionHashSeen = new Map<string, string>()
  const productionDataMonths = new Map<string, Set<string>>()
  const duplicateHashReported = new Set<string>()
  for (const sheet of productionSheets) {
    const scope = sheet.mapping.scope || 'client'
    const months = new Set<string>()
    for (const record of sheet.records) {
      if (isTotalRow(record)) continue
      const month = recordPeriod(record, sheet.mapping)
      if (month) months.add(month)
    }
    const fileMonths = productionDataMonths.get(sheet.source) || new Set<string>()
    months.forEach(month => fileMonths.add(month))
    productionDataMonths.set(sheet.source, fileMonths)
    for (const month of months) {
      const key = `${scope}|${month}`
      const previous = productionMonthSeen.get(key)
      if (previous && previous !== sheet.source) issues.push({ source: sheet.source, type: 'Mois de production en double', detail: `La feuille « ${sheet.sheet} » couvre ${formatMonthLabel(month)}, déjà présent dans « ${previous} ». Vérifiez pour éviter un double comptage des volumes.` })
      else if (!previous) productionMonthSeen.set(key, sheet.source)
    }
    if (sheet.fileHash) {
      const previousHash = productionHashSeen.get(sheet.fileHash)
      if (previousHash && previousHash !== sheet.source) {
        const reportKey = `${sheet.fileHash}|${sheet.source}`
        if (!duplicateHashReported.has(reportKey)) {
          duplicateHashReported.add(reportKey)
          issues.push({ source: sheet.source, type: 'Fichier de production identique', detail: `Contenu identique à « ${previousHash} » (même empreinte de fichier). Un seul des deux fichiers doit être conservé pour éviter un double comptage.` })
        }
      } else if (!previousHash) productionHashSeen.set(sheet.fileHash, sheet.source)
    }
  }
  for (const [source, months] of productionDataMonths) {
    const filenamePeriod = periodFromFilename(source)?.key || null
    if (!filenamePeriod || !months.size || months.has(filenamePeriod)) continue
    issues.push({ source, type: 'Période du fichier incohérente', detail: `Le nom du fichier annonce ${formatMonthLabel(filenamePeriod)}, mais les colonnes Année/Mois des données indiquent ${[...months].sort().map(formatMonthLabel).join(', ')}. La période des données est utilisée en priorité.` })
  }

  const excludedCs = new Map<string, { source: string; sheet: string; rows: number }>()
  const outOfScope = new Map<string, { source: string; sheet: string; rows: number; volume: number }>()
  const outOfClientScope = new Map<string, { source: string; sheet: string; rows: number; volume: number }>()
  const unknownControlEmployees = new Map<string, { source: string; label: string; count: number; reason: string }>()
  const productionContracts = new Map<string, number>()
  const productionRowSeen = new Map<string, { source: string; row: number }>()
  const crossSourceProductionDuplicates = new Map<string, { source: string; other: string; rows: number; volume: number }>()
  const controlReferenceKeys = new Set<string>()
  const controlSignatures = new Set<string>()

  const fileNameKey = (path: string) => (path.split(/[\\/]/).pop() || path).toLowerCase()
  const hasRealFile = (target: string) => sheets.some(other => (other.kind === 'production' || other.kind === 'control' || other.kind === 'cancellation') && fileNameKey(other.source) === fileNameKey(target))
  for (const sheet of sheets) {
    if (sheet.kind === 'shortcut') {
      if (!hasRealFile(sheet.targetName || sheet.source)) issues.push({ source: sheet.originSource || sheet.source, type: 'Raccourci OneDrive à charger', detail: `« ${sheet.targetName || sheet.source} » est un raccourci OneDrive/SharePoint (.url) : son contenu n’est pas lisible directement par le navigateur. Téléchargez le classeur via le lien fourni puis importez-le (ou importez le dossier synchronisé) : il remplacera ce raccourci.` })
      continue
    }
    if (sheet.kind === 'unknown') { issues.push({ source: sheet.source, type: 'Fichier non reconnu', detail: sheet.missing.join(', ') || 'Aucune structure exploitable détectée' }); continue }
    if (sheet.kind !== 'production' && sheet.kind !== 'control') continue
    if (sheet.missing.length) issues.push({ source: sheet.source, type: 'Colonnes manquantes', detail: `${sheet.sheet ? `Feuille « ${sheet.sheet} » : ` : ''}${sheet.missing.join(', ')}` })
    if (sheet.kind === 'production' && (!sheet.mapping.employeeId || !sheet.mapping.cs)) continue
    if (sheet.kind === 'control' && (!sheet.mapping.status || (!sheet.mapping.contract && !sheet.mapping.interim))) continue
    if (sheet.kind === 'production' && sheet.mapping.pivot !== 'daily' && !sheet.mapping.contract) issues.push({ source: sheet.source, type: 'Contrôle des doublons limité', detail: 'Aucun numéro de contrat détecté : les doublons ne peuvent pas être supprimés de façon fiable.' })
    if (sheet.kind === 'production' && !sheet.mapping.volume) issues.push({ source: sheet.source, type: 'Volume calculé par ligne', detail: 'Aucune colonne de volume détectée : chaque ligne de production retenue compte pour une unité.' })
    const sheetKey = `${sheet.source}\u0000${sheet.sheet}`
    for (const record of sheet.records) {
      const rowNumber = Number(record.__row) || undefined
      if (sheet.kind === 'production') {
        if (!primaryProductionSheets.has(sheet)) continue
        if (isTotalRow(record)) { issues.push({ source: sheet.source, row: rowNumber, type: 'Ligne ignorée', detail: `Ligne de total identifiée (feuille « ${sheet.sheet} »)` }); continue }
        const cs = text(get(record, sheet.mapping, 'cs'))
        if (normalize(cs) !== CS_TARGET) {
          const entry = excludedCs.get(sheetKey) || { source: sheet.source, sheet: sheet.sheet, rows: 0 }
          entry.rows++; excludedCs.set(sheetKey, entry)
          continue
        }
        const id = text(get(record, sheet.mapping, 'employeeId'))
        const name = employeeName(record, sheet.mapping)
        const employee = id ? employeeById.get(normalize(id)) : findEmployee('', name).employee
        if (!employee) {
          const raw = get(record, sheet.mapping, 'volume')
          const parsedVolume = sheet.mapping.volume ? numberValue(raw) : 1
          const entry = outOfScope.get(sheetKey) || { source: sheet.source, sheet: sheet.sheet, rows: 0, volume: 0 }
          entry.rows++; entry.volume += parsedVolume > 0 ? parsedVolume : 0
          outOfScope.set(sheetKey, entry)
          continue
        }
        const rawVolume = get(record, sheet.mapping, 'volume')
        if (sheet.mapping.volume && !text(rawVolume)) { issues.push({ source: sheet.source, row: rowNumber, type: 'Volume absent', detail: 'La ligne de production ne contient pas de volume.' }); continue }
        const rawVolumeText = String(rawVolume ?? '').trim()
        const normalizedVolumeText = rawVolumeText.replace(/[\s\u00a0€$]/g, '')
        const validVolumeText = /^[+-]?\d+(?:[,.]\d+)?$/.test(normalizedVolumeText) || /^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(normalizedVolumeText)
        if (sheet.mapping.volume && typeof rawVolume !== 'number' && !validVolumeText) { issues.push({ source: sheet.source, row: rowNumber, type: 'Volume invalide', detail: `Valeur de volume non numérique : ${rawVolumeText}` }); continue }
        const volume = sheet.mapping.volume ? numberValue(rawVolume) : 1
        if (volume < 0) { issues.push({ source: sheet.source, row: rowNumber, type: 'Volume invalide', detail: `Volume négatif : ${volume}` }); continue }
        const { date, future: productionDateFuture } = rowDate(get(record, sheet.mapping, 'date'), 'production', sheet.source, sheet.sheet)
        if (sheet.mapping.date && !date && !productionDateFuture) issues.push({ source: sheet.source, row: rowNumber, type: 'Date absente ou invalide', detail: 'La ligne sera incluse uniquement dans les périodes globales, sans date précise.' })
        const contract = text(get(record, sheet.mapping, 'contract'))
        const rawClientValue = get(record, sheet.mapping, 'client')
        const rawClientText = text(rawClientValue)
        const rawClientGroup = sheet.mapping.clientGroup ? text(get(record, sheet.mapping, 'clientGroup')) : ''
        const client = resolveProductionClient(rawClientText, sheet, rawClientGroup)
        const allowedClient = !hasProductionClients || Boolean(pole1ClientLabel(rawClientText, rawClientGroup) || pole1ClientLabel(client) || isPole1ClientLabel(client))
        if (!allowedClient) {
          const entry = outOfClientScope.get(sheetKey) || { source: sheet.source, sheet: sheet.sheet, rows: 0, volume: 0 }
          entry.rows++; entry.volume += volume
          outOfClientScope.set(sheetKey, entry)
          continue
        }
        if (contract) {
          const key = `${normalize(client)}|${normalize(contract)}|${normalize(employee.id)}|${dateKey(date)}`
          const previousRow = productionContracts.get(key)
          if (previousRow !== undefined) { issues.push({ source: sheet.source, row: rowNumber, type: 'Doublon potentiel', detail: `Production ignorée — contrat ${contract}, client ${client} (déjà présent ligne ${previousRow})` }); continue }
          productionContracts.set(key, rowNumber || 0)
        } else {
          const signature = `${normalize(client)}|${normalize(employee.id)}|${dateKey(date)}|${volume}`
          const previous = productionRowSeen.get(signature)
          if (previous && previous.source !== sheet.source) {
            const duplicateKey = `${sheet.source}\u0000${previous.source}`
            const entry = crossSourceProductionDuplicates.get(duplicateKey) || { source: sheet.source, other: previous.source, rows: 0, volume: 0 }
            entry.rows++; entry.volume += volume
            crossSourceProductionDuplicates.set(duplicateKey, entry)
            continue
          }
          if (!previous) productionRowSeen.set(signature, { source: sheet.source, row: rowNumber || 0 })
        }
        production.push({ client, employee: [employee.name, employee.firstName].filter(Boolean).join(' '), employeeId: employee.id, date, volume, contract, cs, source: sheet.source, row: rowNumber || 0, ...periodFields(record, sheet.mapping, date) })
      } else {
        const rawClient = text(get(record, sheet.mapping, 'client'))
        const clientResolution = resolveControlClient(rawClient, sheet.source, Boolean(sheet.mapping.client))
        const client = clientResolution.client
        if (!clientResolution.matched) noteUnmatchedClient(sheet.source, rowNumber, clientFromFilename(sheet.source, employeeNoise) || rawClient || client)
        const id = text(get(record, sheet.mapping, 'employeeId'))
        const name = employeeName(record, sheet.mapping)
        const found = findEmployee(id, name)
        const returnEmployee = found.employee
        if (!returnEmployee) {
          const key = `${sheet.source}\u0000${name || id}`
          const entry = unknownControlEmployees.get(key) || { source: sheet.source, label: name || (id ? `matricule ${id}` : ''), count: 0, reason: found.unknownReason || 'empty' }
          entry.count++; unknownControlEmployees.set(key, entry)
          continue
        }
        const statusRaw = get(record, sheet.mapping, 'status'), status = toStatus(statusRaw)
        if (text(statusRaw) && status === 'À statuer') issues.push({ source: sheet.source, row: rowNumber, type: 'Statut inconnu', detail: text(statusRaw) })
        const { date: controlDate, future: controlDateFuture } = rowDate(get(record, sheet.mapping, 'date'), 'control', sheet.source, sheet.sheet)
        if (sheet.mapping.date && !controlDate && !controlDateFuture) issues.push({ source: sheet.source, row: rowNumber, type: 'Date absente ou invalide', detail: 'Le contrôle reste inclus dans les périodes globales, sans date précise.' })
        if (id && name) {
          const nameMatch = findEmployee('', name).employee
          if (nameMatch && normalize(nameMatch.id) !== normalize(returnEmployee.id)) issues.push({ source: sheet.source, row: rowNumber, type: 'Matricule et nom divergents', detail: `Le matricule ${id} et le nom « ${name} » désignent des collaborateurs différents.` })
        }
        const control: Control = { date: controlDate, client, employee: [returnEmployee.name, returnEmployee.firstName].filter(Boolean).join(' '), employeeId: returnEmployee.id, interim: text(get(record, sheet.mapping, 'interim')), contract: text(get(record, sheet.mapping, 'contract')), status, reason: text(get(record, sheet.mapping, 'reason')), comment: text(get(record, sheet.mapping, 'comment')), source: sheet.source, row: rowNumber || 0, reportedEmployeeName: name, reportedEmployeeId: id }
        const reference = control.contract || control.interim
        if (reference) {
          if ((reference.match(/\d/g) || []).length >= 4) {
            const referenceKey = `${normalize(control.client)}|${normalize(reference)}|${dateKey(control.date)}`
            const signature = [referenceKey, normalize(returnEmployee.id), normalize(control.status), normalize(control.reason), normalize(control.comment), normalize(control.interim)].join('|')
            if (controlSignatures.has(signature)) { issues.push({ source: sheet.source, row: rowNumber, type: 'Doublon ignoré', detail: `Ligne identique déjà comptée (référence ${reference}, client ${control.client}) : elle n’est pas recomptée.` }); continue }
            controlSignatures.add(signature)
            if (controlReferenceKeys.has(referenceKey)) issues.push({ source: sheet.source, row: rowNumber, type: 'Doublon potentiel', detail: `Référence ${reference}, client ${control.client} — ligne distincte conservée dans le décompte.` })
            controlReferenceKeys.add(referenceKey)
          }
        } else {
          issues.push({ source: sheet.source, row: rowNumber, type: 'Référence de contrat absente', detail: 'Le contrôle est conservé, mais ne peut pas être dédoublonné ni rapproché à la production.' })
        }
        controls.push(control)
      }
    }
  }

  excludedCs.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Lignes hors périmètre', detail: `${rows} ligne(s) de la feuille « ${sheet} » écartée(s) : le CS ne correspond pas exactement à CENTRE DE GESTION CONTRATS.` }))
  outOfScope.forEach(({ source, sheet, rows, volume }) => issues.push({ source, type: 'Lignes hors périmètre Pôle 1', detail: `${rows} ligne(s) de la feuille « ${sheet} » écartée(s) : collaborateur hors liste Pôle 1 (volume exclu : ${volume.toLocaleString('fr-FR')}).` }))
  outOfClientScope.forEach(({ source, sheet, rows, volume }) => issues.push({ source, type: 'Lignes hors périmètre clients Pôle 1', detail: `${rows} ligne(s) de la feuille « ${sheet} » écartée(s) : client hors liste des clients Pôle 1 (volume exclu : ${volume.toLocaleString('fr-FR')}).` }))
  crossSourceProductionDuplicates.forEach(({ source, other, rows, volume }) => issues.push({ source, type: 'Doublon potentiel', detail: `${rows} ligne(s) de production déjà présente(s) dans « ${other} » (volume exclu : ${volume.toLocaleString('fr-FR')}) : ignorée(s) pour éviter un double comptage.` }))
  unknownControlEmployees.forEach(({ source, label, count, reason }) => {
    const detail = reason === 'ambiguous'
      ? `« ${label} » correspond à plusieurs collaborateurs configurés (${count} contrôle(s) écarté(s)) : précisez le nom ou le matricule.`
      : label ? `« ${label} » ne correspond à aucun collaborateur du Pôle 1 configuré (${count} contrôle(s) écarté(s)).` : `${count} contrôle(s) sans collaborateur identifiable écarté(s).`
    issues.push({ source, type: 'Collaborateur non reconnu', detail })
  })

  const productionByContract = new Map<string, Production[]>()
  const productionByReference = new Map<string, Production[]>()
  for (const item of production) if (item.contract) {
    const key = `${normalize(item.client)}|${normalize(item.contract)}`
    productionByContract.set(key, [...(productionByContract.get(key) || []), item])
    productionByReference.set(normalize(item.contract), [...(productionByReference.get(normalize(item.contract)) || []), item])
  }
  for (const item of controls) {
    const hasClient = clientStats.has(item.client)
    const candidates = item.contract
      ? hasClient ? productionByContract.get(`${normalize(item.client)}|${normalize(item.contract)}`) || [] : productionByReference.get(normalize(item.contract)) || []
      : []
    const dateCandidates = candidates.filter(candidate => item.date && candidate.date && dateKey(candidate.date) === dateKey(item.date))
    const matches = dateCandidates.length ? dateCandidates : candidates
    const employeeIds = new Set(matches.map(candidate => normalize(candidate.employeeId)))
    const productionMatch = employeeIds.size === 1 ? matches[0] : undefined
    if (candidates.length && employeeIds.size > 1) issues.push({ source: item.source, row: item.row, type: 'Rapprochement contrat ambigu', detail: `Plusieurs collaborateurs correspondent ${hasClient ? `au client « ${item.client} » et ` : ''}au contrat ${item.contract}.` })
    if (productionMatch) {
      const reportedId = item.reportedEmployeeId
      if (reportedId && normalize(reportedId) !== normalize(productionMatch.employeeId)) {
        issues.push({ source: item.source, row: item.row, type: 'Matricules différents entre les fichiers', detail: `Le retour indique ${reportedId}, la production indique ${productionMatch.employeeId} pour le même client et contrat. Le rapprochement collaborateur reste à vérifier.` })
      } else {
        const reportedName = item.reportedEmployeeName
        if (reportedName && normalize(reportedName) !== normalize(productionMatch.employee) && findEmployee('', reportedName).employee?.id !== productionMatch.employeeId) {
          issues.push({ source: item.source, row: item.row, type: 'Noms différents entre les fichiers', detail: `Retour : « ${reportedName} » — Production : « ${productionMatch.employee} ». Rapprochement effectué par client et numéro de contrat.` })
        }
        item.employee = productionMatch.employee
        item.employeeId = productionMatch.employeeId
        if (!hasClient) item.client = productionMatch.client
      }
    }
  }
  const outOfClientControls = new Map<string, { source: string; rows: number }>()
  const scopedControls = controls.filter(item => {
    if (!employeeById.has(normalize(item.employeeId))) return false
    const mapped = pole1ClientLabel(item.client)
    if (mapped) { item.client = mapped; return true }
    if (isPole1ClientLabel(item.client)) return true
    if (!hasProductionClients) return true
    const entry = outOfClientControls.get(item.source) || { source: item.source, rows: 0 }
    entry.rows++; outOfClientControls.set(item.source, entry)
    return false
  })
  outOfClientControls.forEach(({ source, rows }) => issues.push({ source, type: 'Contrôles hors périmètre clients Pôle 1', detail: `${rows} contrôle(s) écarté(s) : client hors liste des clients Pôle 1.` }))
  if (hasProductionClients) {
    const stillUnresolved = new Set(scopedControls.filter(item => !clientStats.has(item.client)).map(item => item.source))
    for (const [source, issue] of pendingClientIssues) {
      if (stillUnresolved.has(source)) issues.push({ source, row: issue.row, type: 'Client du fichier à vérifier', detail: issue.detail })
    }
  }

  const cancellations: Cancellation[] = []
  const cancellationFiles: CancellationFileInfo[] = []
  const cancellationName = (record: Record<string, unknown>, mapping: Record<string, string>) => {
    const full = text(get(record, mapping, 'employee'))
    const first = text(get(record, mapping, 'firstName'))
    const last = text(get(record, mapping, 'lastName'))
    if (full && mapping.employee && mapping.lastName && mapping.employee === mapping.lastName && first) return [last || full, first].filter(Boolean).join(' ')
    return full || [last, first].filter(Boolean).join(' ')
  }
  const resolveCancellationEmployee = (id: string, name: string): { employee?: Employee; unknownReason?: 'ambiguous' | 'not-found' | 'empty' } => {
    const idKey = normalize(id)
    if (idKey) {
      const match = employeeById.get(idKey)
      return match ? { employee: match } : { unknownReason: 'not-found' }
    }
    const nameTokens = String(name ?? '').split(/[\s|;,\-–—/]+/).filter(Boolean)
    for (const token of nameTokens) {
      const key = normalize(token)
      if (key && employeeById.has(key)) return { employee: employeeById.get(key) }
    }
    if (nameTokens.some(token => /[a-z]/i.test(token) && /\d/.test(token))) return { unknownReason: 'not-found' }
    return findEmployee('', name)
  }
  const cancellationSeen = new Map<string, { source: string; sheet: string; row: number }>()
  const cancelDuplicates = new Map<string, { source: string; sheet: string; rows: number }>()
  const cancelUnknownEmployees = new Map<string, { source: string; sheet: string; label: string; count: number; reason: string }>()
  const cancelNotExploitable = new Map<string, { source: string; sheet: string; rows: number }>()
  const cancelMissingDates = new Map<string, { source: string; sheet: string; rows: number }>()
  const cancelIncomplete = new Map<string, { source: string; sheet: string; noReason: number; noAction: number; noCancelledContract: number }>()
  const cancelSourceToCheck = new Map<string, { source: string; sheet: string; count: number; values: Set<string> }>()
  const cancelOutCs = new Map<string, { source: string; sheet: string; rows: number }>()
  const cancelOutClients = new Map<string, { source: string; sheet: string; rows: number }>()
  const cancelDivergent = new Map<string, { source: string; sheet: string; rows: number }>()
  const bumpCancel = <T extends { rows: number }>(map: Map<string, T>, key: string, create: () => T) => {
    const entry = map.get(key) || create()
    entry.rows += 1
    map.set(key, entry)
  }
  const cancellationSheetKey = (sheet: ParsedSheet) => `${sheet.source}\u0000${sheet.sheet}`

  for (const sheet of sheets) {
    if (sheet.kind !== 'cancellation' || sheet.headerRow < 0) continue
    const sheetKey = cancellationSheetKey(sheet)
    if (sheet.missing.length) issues.push({ source: sheet.source, type: 'Annulation — Colonnes manquantes', detail: `Feuille « ${sheet.sheet} » : ${sheet.missing.join(', ')}` })
    for (const record of sheet.records) {
      const rowNumber = Number(record.__row) || undefined
      if (isTotalRow(record)) continue
      const rawDate = get(record, sheet.mapping, 'date')
      const { date, future: cancellationDateFuture } = rowDate(rawDate, 'cancellation', sheet.source, sheet.sheet)
      const cancelledContract = text(get(record, sheet.mapping, 'cancelledContract'))
      const newContract = text(get(record, sheet.mapping, 'newContract'))
      if (!date && !cancelledContract && !newContract) {
        bumpCancel(cancelNotExploitable, sheetKey, () => ({ source: sheet.source, sheet: sheet.sheet, rows: 0 }))
        continue
      }
      const cs = sheet.mapping.cs ? text(get(record, sheet.mapping, 'cs')) : ''
      if (sheet.mapping.cs && normalize(cs) !== CS_TARGET) {
        bumpCancel(cancelOutCs, sheetKey, () => ({ source: sheet.source, sheet: sheet.sheet, rows: 0 }))
        continue
      }
      const id = text(get(record, sheet.mapping, 'employeeId'))
      const reportedName = cancellationName(record, sheet.mapping)
      const found = resolveCancellationEmployee(id, reportedName)
      const employee = found.employee
      if (!employee) {
        const label = id ? `matricule ${id}${reportedName ? ` (${reportedName})` : ''}` : reportedName
        const key = `${sheetKey}\u0000${label || 'sans-collaborateur'}`
        const entry = cancelUnknownEmployees.get(key) || { source: sheet.source, sheet: sheet.sheet, label, count: 0, reason: found.unknownReason || 'empty' }
        entry.count++
        cancelUnknownEmployees.set(key, entry)
        continue
      }
      const matchedNameId = !id ? reportedName.split(/[\s|;,\-–—/]+/).find(token => normalize(token) === normalize(employee.id)) || '' : ''
      const rawClient = sheet.mapping.client ? text(get(record, sheet.mapping, 'client')) : ''
      const clientResolution = resolveControlClient(rawClient, sheet.source, Boolean(sheet.mapping.client))
      let client = clientResolution.client
      const mappedClient = pole1ClientLabel(client)
      if (mappedClient) client = mappedClient
      if (hasProductionClients && !isPole1ClientLabel(client)) {
        bumpCancel(cancelOutClients, sheetKey, () => ({ source: sheet.source, sheet: sheet.sheet, rows: 0 }))
        continue
      }
      if (id && reportedName) {
        const nameMatch = findEmployee('', reportedName).employee
        if (nameMatch && normalize(nameMatch.id) !== normalize(employee.id)) bumpCancel(cancelDivergent, sheetKey, () => ({ source: sheet.source, sheet: sheet.sheet, rows: 0 }))
      }
      const rawSource = text(get(record, sheet.mapping, 'source'))
      const source = normalizeCancellationSource(rawSource)
      if (source === UNKNOWN_CANCELLATION_SOURCE) {
        const entry = cancelSourceToCheck.get(sheetKey) || { source: sheet.source, sheet: sheet.sheet, count: 0, values: new Set<string>() }
        entry.count++
        entry.values.add(rawSource || '(vide)')
        cancelSourceToCheck.set(sheetKey, entry)
      }
      const reason = text(get(record, sheet.mapping, 'cancellationReason'))
      const correctiveAction = text(get(record, sheet.mapping, 'correctiveAction'))
      if (!date && !cancellationDateFuture) bumpCancel(cancelMissingDates, sheetKey, () => ({ source: sheet.source, sheet: sheet.sheet, rows: 0 }))
      if (!reason || !correctiveAction || !cancelledContract) {
        const entry = cancelIncomplete.get(sheetKey) || { source: sheet.source, sheet: sheet.sheet, noReason: 0, noAction: 0, noCancelledContract: 0 }
        if (!reason) entry.noReason++
        if (!correctiveAction) entry.noAction++
        if (!cancelledContract) entry.noCancelledContract++
        cancelIncomplete.set(sheetKey, entry)
      }
      const signature = [normalize(client), normalize(employee.id), dateKey(date), normalize(source), normalize(rawSource), normalize(reason), normalize(correctiveAction), normalize(cancelledContract), normalize(newContract)].join('|')
      if (cancellationSeen.has(signature)) {
        bumpCancel(cancelDuplicates, sheetKey, () => ({ source: sheet.source, sheet: sheet.sheet, rows: 0 }))
        continue
      }
      cancellationSeen.set(signature, { source: sheet.source, sheet: sheet.sheet, row: rowNumber || 0 })
      cancellations.push({
        date,
        client,
        employee: [employee.name, employee.firstName].filter(Boolean).join(' '),
        employeeId: employee.id,
        source,
        rawSource,
        reason,
        correctiveAction,
        cancelledContract,
        newContract,
        hasReplacement: Boolean(newContract),
        cs,
        file: sheet.source,
        sheet: sheet.sheet,
        row: rowNumber || 0,
        reportedEmployeeName: matchedNameId ? undefined : reportedName,
        reportedEmployeeId: id || matchedNameId,
        ...periodFields(record, sheet.mapping, date),
      })
    }
  }

  cancelNotExploitable.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Annulation — Ligne non exploitable', detail: `${rows} ligne(s) de la feuille « ${sheet} » écartée(s) : ni date valide ni numéro de contrat renseigné.` }))
  cancelOutCs.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Annulation — Lignes hors périmètre CS', detail: `${rows} ligne(s) de la feuille « ${sheet} » écartée(s) : le CS ne correspond pas exactement à CENTRE DE GESTION CONTRATS.` }))
  cancelOutClients.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Annulation — Lignes hors périmètre clients Pôle 1', detail: `${rows} ligne(s) de la feuille « ${sheet} » écartée(s) : client hors liste des clients Pôle 1.` }))
  cancelUnknownEmployees.forEach(({ source, sheet, label, count, reason }) => {
    const detail = reason === 'ambiguous'
      ? `« ${label} » correspond à plusieurs collaborateurs configurés (${count} annulation(s) écartée(s), feuille « ${sheet} ») : précisez le nom ou le matricule.`
      : label ? `« ${label} » ne correspond à aucun collaborateur du Pôle 1 configuré (${count} annulation(s) écartée(s), feuille « ${sheet} »).` : `${count} annulation(s) sans collaborateur identifiable écartée(s) (feuille « ${sheet} »).`
    issues.push({ source, type: 'Annulation — Collaborateur non reconnu', detail })
  })
  cancelDivergent.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Annulation — Matricule et nom divergents', detail: `${rows} ligne(s) de la feuille « ${sheet} » : le matricule a été retenu comme identifiant principal, mais le nom renseigné désigne un autre collaborateur.` }))
  cancelMissingDates.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Annulation — Date absente ou invalide', detail: `${rows} annulation(s) de la feuille « ${sheet} » conservée(s) sans date précise : incluses uniquement dans les périodes globales.` }))
  cancelIncomplete.forEach(({ source, sheet, noReason, noAction, noCancelledContract }) => {
    const parts = [noReason ? `${noReason} sans motif` : '', noAction ? `${noAction} sans action corrective` : '', noCancelledContract ? `${noCancelledContract} sans n° de contrat annulé` : ''].filter(Boolean)
    if (parts.length) issues.push({ source, type: 'Annulation — Données incomplètes', detail: `Feuille « ${sheet} » : ${parts.join(', ')}.` })
  })
  cancelSourceToCheck.forEach(({ source, sheet, count, values }) => {
    const sample = [...values].slice(0, 8).join(', ') + (values.size > 8 ? ', …' : '')
    issues.push({ source, type: 'Annulation — Source à vérifier', detail: `Feuille « ${sheet} » : ${count} annulation(s) avec une source vide ou non reconnue (${sample}) classée(s) « Non renseignée / À vérifier ».` })
  })
  cancelDuplicates.forEach(({ source, sheet, rows }) => issues.push({ source, type: 'Annulation — Doublon ignoré', detail: `${rows} ligne(s) identique(s) de la feuille « ${sheet} » non recomptée(s) pour éviter un double comptage.` }))

  const returnFileSources = new Map<string, ParsedSheet[]>()
  for (const sheet of sheets) {
    if (sheet.kind !== 'control' && sheet.kind !== 'cancellation') continue
    returnFileSources.set(sheet.source, [...(returnFileSources.get(sheet.source) || []), sheet])
  }
  const retainedCancellationCounts = new Map<string, number>()
  for (const item of cancellations) retainedCancellationCounts.set(item.file, (retainedCancellationCounts.get(item.file) || 0) + 1)
  for (const [source, fileSheets] of returnFileSources) {
    const cancelSheets = fileSheets.filter(sheet => sheet.kind === 'cancellation')
    const rows = retainedCancellationCounts.get(source) || 0
    if (!cancelSheets.length) {
      cancellationFiles.push({ source, sheetCount: 0, sheets: [], rows: 0, status: 'Aucune feuille Annulation', detail: 'Ce fichier RETOUR ne contient aucune feuille Annulation exploitable (non bloquant).' })
      continue
    }
    const sheetNames = cancelSheets.map(sheet => sheet.sheet)
    const readable = cancelSheets.filter(sheet => sheet.headerRow >= 0)
    if (!readable.length) {
      cancellationFiles.push({ source, sheetCount: cancelSheets.length, sheets: sheetNames, rows: 0, status: 'Sans en-tête exploitable', detail: `Feuille(s) ${sheetNames.map(name => `« ${name} »`).join(', ')} : aucune ligne d’en-têtes exploitable.` })
      continue
    }
    const recordCount = readable.reduce((sum, sheet) => sum + sheet.records.length, 0)
    const missingColumns = [...new Set(cancelSheets.flatMap(sheet => sheet.missing))]
    let status: CancellationFileInfo['status'] = 'Exploitée'
    let detail = `${rows} annulation(s) retenue(s)`
    if (rows === 0 && recordCount === 0) {
      status = 'Vide'
      detail = 'Feuille Annulation présente, mais aucune ligne de données.'
    } else if (rows === 0) {
      status = 'Aucune ligne retenue'
      detail = 'Lignes présentes dans la feuille Annulation, mais aucune retenue après contrôles (voir la section Anomalies).'
    }
    if (missingColumns.length) detail += ` · Colonnes manquantes : ${missingColumns.join(', ')}`
    cancellationFiles.push({ source, sheetCount: cancelSheets.length, sheets: sheetNames, rows, status, detail })
  }
  cancellationFiles.sort((a, b) => a.source.localeCompare(b.source, 'fr'))

  const productionFileMap = new Map<string, ParsedSheet[]>()
  for (const sheet of productionSheets) productionFileMap.set(sheet.source, [...(productionFileMap.get(sheet.source) || []), sheet])
  const productionRowsBySource = new Map<string, { rows: number; volume: number }>()
  for (const item of production) {
    const stats = productionRowsBySource.get(item.source) || { rows: 0, volume: 0 }
    stats.rows++; stats.volume += item.volume
    productionRowsBySource.set(item.source, stats)
  }
  const sourcesByHash = new Map<string, Set<string>>()
  for (const sheet of productionSheets) if (sheet.fileHash) {
    const sources = sourcesByHash.get(sheet.fileHash) || new Set<string>()
    sources.add(sheet.source)
    sourcesByHash.set(sheet.fileHash, sources)
  }
  const productionFiles: ProductionFileInfo[] = [...productionFileMap].map(([source, fileSheets]) => {
    const dataMonths = new Set<string>()
    for (const sheet of fileSheets) for (const month of sheetMonths(sheet)) dataMonths.add(month)
    for (const item of production) if (item.source === source && item.monthKey) dataMonths.add(item.monthKey)
    const months = [...dataMonths].sort()
    const filenamePeriod = periodFromFilename(source)?.key || null
    const stats = productionRowsBySource.get(source) || { rows: 0, volume: 0 }
    const fileHash = fileSheets.find(sheet => sheet.fileHash)?.fileHash
    const missingColumns = [...new Set(fileSheets.flatMap(sheet => sheet.missing.filter(missing => ['cs', 'employeeId'].includes(missing))))]
    const blocking = fileSheets.every(sheet => !sheet.mapping.cs || !sheet.mapping.employeeId || sheet.missing.some(missing => ['cs', 'employeeId'].includes(missing)))
    const hashSources = fileHash ? [...(sourcesByHash.get(fileHash) || [])].filter(other => other !== source) : []
    let status: ProductionFileInfo['status'] = 'Analysé'
    let detail = months.length ? `Mois détecté${months.length > 1 ? 's' : ''} : ${months.map(formatMonthLabel).join(', ')}` : 'Aucune période détectée dans les données.'
    if (blocking) {
      status = 'Invalide'
      detail = `Colonnes obligatoires manquantes : ${missingColumns.join(', ') || 'structure de production non exploitable'}.`
    } else if (hashSources.length) {
      status = 'Doublon'
      detail = `Contenu identique à « ${hashSources.join(', ')} » (empreinte de fichier).`
    } else if (filenamePeriod && months.length && !months.includes(filenamePeriod)) {
      status = 'Incohérence'
      detail = `Nom du fichier : ${formatMonthLabel(filenamePeriod)} • Données : ${months.map(formatMonthLabel).join(', ')}.`
    } else if (!months.length) {
      status = 'Période non détectée'
      detail = filenamePeriod ? `Nom du fichier : ${formatMonthLabel(filenamePeriod)} (colonnes Année/Mois absentes des données).` : 'Aucune période détectée dans les données ni dans le nom du fichier.'
    } else if (filenamePeriod && months.includes(filenamePeriod)) {
      detail = `Mois détecté${months.length > 1 ? 's' : ''} : ${months.map(formatMonthLabel).join(', ')} · cohérent avec le nom du fichier`
    }
    return { source, sheetCount: fileSheets.length, months, filenamePeriod, rows: stats.rows, volume: stats.volume, status, detail, fileHash }
  }).sort((a, b) => (a.months[0] || '9999').localeCompare(b.months[0] || '9999') || a.source.localeCompare(b.source, 'fr'))
  futureDates.forEach(({ source, sheet, label, count, samples }) => {
    const sampleList = [...samples]
    const sampleText = sampleList.join(', ') + (count > sampleList.length ? ', …' : '')
    issues.push({ source, type: 'Date aberrante postérieure au mois en cours', detail: `${count} ${label} de la feuille « ${sheet} » portent une date dans le futur (${sampleText}). Probable erreur de saisie ou de recopie Excel : ces lignes restent comptées dans les totaux globaux, mais ne sont rattachées à aucun mois pour éviter des mois d’analyse futurs. Corrigez la date dans le fichier source.` })
  })
  return { production, controls: scopedControls, issues, files: sheets, centreProduction, productionFiles, cancellations, cancellationFiles }
}
