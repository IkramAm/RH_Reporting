import * as XLSX from 'xlsx'
import JSZip from 'jszip'
import type { ParsedSheet } from './reporting-types'

const fields = {
  client: ['client', 'entreprise', 'enseigne', 'societe', 'société', 'raison sociale', 'nom du client', 'donneur ordre', 'donneur d ordre', 'etablissement', 'établissement'],
  clientGroup: ['nom du gc', 'nom gc', 'groupe client', 'nom du groupe'],
  cs: ['code cs', 'cs', 'centre de service', 'centre de gestion', 'pole', 'pôle', 'service'],
  year: ['annee', 'année'],
  month: ['mois'],
  employee: ['collaborateur', 'gestionnaire', 'traite par', 'traité par', 'salarie', 'salarié', 'nom complet'],
  employeeId: ['matricule', 'matricule collaborateur', 'id collaborateur', 'identifiant collaborateur'],
  firstName: ['prenom', 'prénom'],
  lastName: ['nom', 'nom collaborateur', 'nom du collaborateur'],
  date: ['date', 'date controle', 'date du controle', 'date de controle', 'date contrat', 'date de traitement', 'jour'],
  volume: ['volume', 'volumetrie', 'volumétrie', 'nombre de contrats', 'nb contrats', 'production', 'quantite', 'quantité', 'nb', 'total contrats', 'total'],
  contract: ['numero contrat', 'numéro contrat', 'n contrat', 'no contrat', 'n du contrat', 'contrat', 'numero de contrat', 'numéro de contrat', 'numero du contrat', 'numéro du contrat', 'reference contrat', 'référence contrat', 'n de contrat ou n interimaire', 'numero de contrat ou numero interimaire', 'numero contrat ou numero interim'],
  interim: ['numero interim', 'numéro intérimaire', 'n interim', 'n° intérimaire', 'n commande interimaire', 'n° commande interimaire', 'commande interimaire', 'interimaire', 'intérimaire'],
  status: ['statut', 'status', 'statut retour', 'status retour', 'ok ko', 'ok/ko', 'ok ou ko', 'conformite', 'conformité', 'resultat', 'résultat', 'controle', 'contrôle', 'decision', 'décision'],
  reason: ['motif', 'motif ko', 'anomalie', 'non conformite', 'non-conformité', 'cause'],
  comment: ['commentaire', 'observation', 'detail', 'détail', 'remarque'],
} as const

type SheetRole = 'production-client' | 'production-collab' | 'control' | 'cancellation' | 'ignored'
type ParseMode = SheetRole | 'detect' | 'detect-control'

const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const text = (value: unknown) => value instanceof Date ? value.toLocaleDateString('fr-FR') : String(value ?? '').trim()

function findHeader(headers: string[], aliases: readonly string[]) {
  const normalized = headers.map(normalize)
  const aliasKeys = aliases.map(normalize)
  const exact = normalized.flatMap((header, index) => aliasKeys.includes(header) ? [index] : [])
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return -1
  const candidates = normalized.map((header, index) => ({ index, score: Math.max(0, ...aliasKeys.filter(alias => alias.length >= 4 && header.includes(alias)).map(alias => alias.length)) })).filter(item => item.score > 0).sort((a, b) => b.score - a.score)
  if (!candidates.length || (candidates.length > 1 && candidates[0].score === candidates[1].score)) return -1
  return candidates[0].index
}

function classify(headers: string[]) {
  const has = (key: keyof typeof fields) => findHeader(headers, fields[key]) >= 0
  const controlScore = (['status', 'reason', 'interim', 'contract', 'client'] as (keyof typeof fields)[]).filter(has).length + (has('date') ? 1 : 0)
  const productionScore = (['cs', 'volume', 'employeeId', 'client'] as (keyof typeof fields)[]).filter(has).length
  return productionScore >= 2 && productionScore >= controlScore ? 'production' as const : controlScore >= 2 ? 'control' as const : 'unknown' as const
}

type ParseKind = 'production' | 'control' | 'cancellation'

const cancellationFields = {
  date: ['date', 'date annulation', 'date d annulation', 'date de l annulation', 'date de annulation', 'date contrat', 'date contrat annule'],
  employee: ['collaborateur', 'nom du collaborateur', 'nom collaborateur', 'nom et prenom', 'nom prenom', 'nom complet', 'salarie', 'salarié', 'gestionnaire', 'traite par', 'traité par'],
  employeeId: ['matricule', 'matricule du collaborateur', 'matricule collaborateur', 'id collaborateur', 'identifiant collaborateur'],
  firstName: ['prenom', 'prénom', 'prenom du collaborateur', 'prénom du collaborateur', 'prenom collaborateur'],
  lastName: ['nom', 'nom du collaborateur', 'nom collaborateur', 'nom de famille'],
  cs: ['code cs', 'cs', 'centre de service', 'centre de gestion', 'pole', 'pôle', 'service'],
  client: ['client', 'raison sociale', 'nom du client', 'entreprise', 'enseigne', 'societe', 'société'],
  year: ['annee', 'année'],
  month: ['mois'],
  source: ['source', 'source annulation', 'source d annulation', 'source de l annulation', 'origine', 'provenance'],
  cancellationReason: ['motif d annulation', 'motif annulation', 'motif de l annulation', 'motif de annulation', 'motif', 'raison annulation', 'cause annulation', 'raison'],
  correctiveAction: ['action corrective', 'actions correctives', 'action corrective annulation', 'action mise en place', 'action menee', 'action réalisée', 'action realisee', 'mesure corrective', 'action'],
  cancelledContract: ['n contrat annule', 'n° contrat annulé', 'numero contrat annule', 'numéro contrat annulé', 'numero du contrat annule', 'numéro du contrat annulé', 'no contrat annule', 'contrat annule', 'contrat annulé', 'n de contrat annule', 'reference contrat annule', 'référence contrat annulé'],
  newContract: ['n nouveau contrat', 'n° nouveau contrat', 'numero nouveau contrat', 'numéro nouveau contrat', 'numero du nouveau contrat', 'numéro du nouveau contrat', 'no nouveau contrat', 'nouveau contrat', 'n de nouveau contrat', 'contrat remplacant', 'contrat remplaçant', 'contrat de remplacement', 'contrat nouveau'],
} as const

const CANCELLATION_REQUIRED_FIELDS = ['date', 'employee', 'source', 'cancellationReason', 'correctiveAction', 'cancelledContract', 'newContract'] as const

const CANCELLATION_MISSING_LABELS: Record<string, string> = {
  date: 'Date',
  employee: 'Collaborateur',
  source: 'Source',
  cancellationReason: 'Motif d’annulation',
  correctiveAction: 'Action corrective',
  cancelledContract: 'N° Contrat annulé',
  newContract: 'N° Nouveau Contrat',
}

function mapCancellationHeaders(headers: string[]) {
  const mapping: Record<string, string> = {}
  for (const [field, aliases] of Object.entries(cancellationFields)) {
    const index = findHeader(headers, aliases)
    if (index >= 0) mapping[field] = headers[index]
  }
  const preferredClient = ['raison sociale', 'nom du client', 'client']
    .map(alias => headers.findIndex(header => normalize(header) === normalize(alias)))
    .find(index => index >= 0)
  if (preferredClient !== undefined && preferredClient >= 0) mapping.client = headers[preferredClient]
  const preferredCs = ['cs', 'centre de gestion', 'centre de service', 'code cs', 'pôle', 'pole', 'service']
    .map(alias => headers.findIndex(header => normalize(header) === normalize(alias)))
    .find(index => index >= 0)
  if (preferredCs !== undefined && preferredCs >= 0) mapping.cs = headers[preferredCs]
  return mapping
}

function mapHeaders(headers: string[], kind: ParseKind) {
  if (kind === 'cancellation') return mapCancellationHeaders(headers)
  const mapping: Record<string, string> = {}
  const combinedReference = headers.find(header => normalize(header).includes(' ou ') && normalize(header).includes('contrat') && normalize(header).includes('interimaire'))
  for (const [field, aliases] of Object.entries(fields)) {
    if (field === 'clientGroup' && kind !== 'production') continue
    if (field === 'interim' && combinedReference) continue
    if (kind === 'production' && ['status', 'reason', 'comment', 'interim'].includes(field)) continue
    if (kind === 'control' && ['cs', 'volume', 'year', 'month', 'clientGroup'].includes(field)) continue
    const index = findHeader(headers, aliases)
    if (index >= 0) mapping[field] = headers[index]
  }
  const preferredClient = ['raison sociale', 'nom du client', 'client', 'nom du gc']
    .map(alias => headers.findIndex(header => normalize(header) === alias))
    .find(index => index >= 0)
  if (preferredClient !== undefined && preferredClient >= 0) mapping.client = headers[preferredClient]
  const preferredCs = ['cs', 'centre de gestion', 'centre de service', 'code cs', 'pôle', 'pole', 'service']
    .map(alias => headers.findIndex(header => normalize(header) === normalize(alias)))
    .find(index => index >= 0)
  if (preferredCs !== undefined && preferredCs >= 0) mapping.cs = headers[preferredCs]
  return mapping
}

function roleFromSheetName(sheet: string): SheetRole | null {
  const name = normalize(sheet)
  if (!name) return null
  if (name.includes('annul')) return 'cancellation'
  if (name.includes('verif') || /^controles?\b/.test(name) || name.includes('controle conformite') || name.includes('controle qualite')) return 'control'
  if (name === 'cs' || name.startsWith('cs ')) {
    if (name.includes('coll') && name.includes('client') && name.includes('jour')) return 'production-client'
    if (name.includes('coll') && name.includes('jour') && !name.includes('agence') && !name.includes('client')) return 'production-collab'
    return 'ignored'
  }
  if (name.includes('contrat') && name.includes('attente')) return 'ignored'
  if (['consigne', 'feuil', 'sheet', 'suivi', 'chrono', 'param', 'notice', 'modele', 'aide', 'lisez', 'accueil', 'sommaire', 'synthese', 'global', 'total', 'annuel'].some(key => name.includes(key))) return 'ignored'
  return null
}

function ignoredNote(sheet: string, role: SheetRole): string {
  const name = normalize(sheet)
  if (role === 'cancellation') return 'Feuille des annulations détectée : elle est analysée dans la section « Suivi des annulations ».'
  if (name === 'cs' || name.startsWith('cs ')) return 'Feuille de production non retenue : seules les feuilles « CS x Coll. x Jour » et « CS x Coll. x Clients x Jour » sont utilisées.'
  if (name.includes('attente')) return 'Feuille « contrats en attente » non utilisée dans les calculs de conformité.'
  if (['consigne', 'notice', 'aide', 'lisez', 'accueil', 'sommaire', 'param', 'modele'].some(key => name.includes(key))) return 'Feuille d’informations ou de paramétrage : ignorée.'
  return 'Feuille auxiliaire sans rapport avec les contrats à vérifier : ignorée.'
}

const emptySheet = (source: string, sheet: string, kind: ParsedSheet['kind'], note: string, missing: string[] = []): ParsedSheet => ({ source, sheet, kind, headers: [], headerRow: -1, records: [], mapping: {}, missing, note })

const monthNumber = (value: unknown) => {
  const raw = normalize(value)
  const numeric = Number(raw)
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12) return numeric
  const months = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
  const index = months.indexOf(raw)
  return index < 0 ? 0 : index + 1
}

function findHeaderRow(rows: unknown[][], kind: ParseKind) {
  let bestRow = -1, bestScore = 0
  for (let index = 0; index < Math.min(rows.length, 35); index++) {
    const headers = (rows[index] ?? []).map(text)
    if (headers.filter(Boolean).length < 2) continue
    const score = Object.keys(mapHeaders(headers, kind)).length
    if (score > bestScore) { bestScore = score; bestRow = index }
  }
  return bestScore >= 2 ? bestRow : -1
}

function inspectRows(rows: unknown[][], source: string, sheet: string, mode: ParseMode): ParsedSheet {
  let bestRow = -1, bestHeaders: string[] = [], bestKind: ParseKind | 'unknown' = 'unknown'
  if (mode === 'detect' || mode === 'detect-control') {
    let bestScore = 0
    for (let index = 0; index < Math.min(rows.length, 35); index++) {
      const headers = (rows[index] ?? []).map(text)
      if (headers.filter(Boolean).length < 2) continue
      const kind = mode === 'detect-control' ? 'control' : classify(headers)
      if (kind === 'unknown') continue
      const score = Object.keys(mapHeaders(headers, kind)).length
      if (score > bestScore) { bestRow = index; bestScore = score; bestHeaders = headers; bestKind = kind }
    }
  } else {
    bestKind = mode === 'control' ? 'control' : mode === 'cancellation' ? 'cancellation' : 'production'
    bestRow = findHeaderRow(rows, bestKind)
    if (bestRow >= 0) bestHeaders = (rows[bestRow] ?? []).map(text)
  }
  if (bestRow < 0 || bestKind === 'unknown') {
    if (mode === 'cancellation') return emptySheet(source, sheet, 'cancellation', 'Feuille d’annulations sans ligne d’en-têtes exploitable.', ['En-tête d’annulations introuvable'])
    return mode === 'detect-control' ? emptySheet(source, sheet, 'ignored', 'Feuille sans structure de retour exploitable : ignorée.') : emptySheet(source, sheet, 'unknown', '', ['Structure non reconnue'])
  }

  const kind = bestKind
  const mapping = mapHeaders(bestHeaders, kind)
  const dayColumns = kind === 'production' ? bestHeaders.flatMap(header => {
    const day = Number(normalize(header))
    return /^\d{1,2}$/.test(normalize(header)) && day >= 1 && day <= 31 ? [{ header, day }] : []
  }) : []
  const dailyPivot = kind === 'production' && Boolean(mapping.year && mapping.month && mapping.employeeId && mapping.cs && dayColumns.length)
  if (dailyPivot) {
    mapping.pivot = 'daily'
    mapping.date = '__generatedDate'
    mapping.volume = '__generatedVolume'
  }
  if (kind === 'production') {
    const scope = mode === 'production-collab' ? 'collaborator' : mapping.client || !dailyPivot ? 'client' : 'collaborator'
    mapping.scope = scope
  }
  const required = kind === 'production'
    ? dailyPivot ? ['cs', 'employeeId'] : ['client', 'cs', 'employeeId']
    : kind === 'control' ? ['status']
      : [...CANCELLATION_REQUIRED_FIELDS]
  const missing = required.filter(key => !mapping[key])
  if (kind === 'control' && !mapping.contract && !mapping.interim) missing.push('n° de contrat ou n° intérimaire')
  if (kind === 'cancellation') missing.splice(0, missing.length, ...missing.map(key => CANCELLATION_MISSING_LABELS[key] || key))
  return finishRows(rows, source, sheet, bestRow, bestHeaders, kind, mapping, dailyPivot, dayColumns, missing, mode)
}

function finishRows(
  rows: unknown[][],
  source: string,
  sheet: string,
  bestRow: number,
  bestHeaders: string[],
  kind: ParseKind,
  mapping: Record<string, string>,
  dailyPivot: boolean,
  dayColumns: { header: string; day: number }[],
  missing: string[],
  mode: ParseMode,
): ParsedSheet {
  if (mode === 'detect-control' && (missing.includes('status') || missing.includes('n° de contrat ou n° intérimaire'))) {
    return emptySheet(source, sheet, 'ignored', 'Feuille sans structure de retour exploitable : ignorée.')
  }
  if (mode === 'detect' && kind === 'production' && missing.some(key => key === 'cs' || key === 'employeeId' || key === 'client')) {
    return emptySheet(source, sheet, 'unknown', '', ['Structure non reconnue'])
  }
  if (mode === 'detect' && kind === 'control' && missing.includes('status')) {
    return emptySheet(source, sheet, 'unknown', '', ['Structure non reconnue'])
  }

  const records: Record<string, unknown>[] = []
  rows.slice(bestRow + 1).forEach((row, index) => {
    const item: Record<string, unknown> = {}
    bestHeaders.forEach((header, column) => { if (header) item[header] = row?.[column] })
    if (!Object.values(item).some(value => text(value) !== '')) return
    const rowNumber = bestRow + index + 2
    if (!dailyPivot) {
      records.push({ ...item, __row: rowNumber })
      return
    }
    const year = Number(text(item[mapping.year!]))
    const month = monthNumber(item[mapping.month!])
    if (!Number.isInteger(year) || year < 1900 || !month) return
    for (const { header, day } of dayColumns) {
      const rawVolume = item[header]
      if (!text(rawVolume)) continue
      const volumeText = typeof rawVolume === 'number' ? String(rawVolume) : text(rawVolume).replace(/[\s\u00a0]/g, '').replace(',', '.')
      const volume = Number(volumeText.replace(/[^\d.+-]/g, ''))
      if (!Number.isFinite(volume) || volume === 0) continue
      const date = new Date(year, month - 1, day)
      if (date.getFullYear() !== year || date.getMonth() !== month - 1) continue
      records.push({ ...item, __row: rowNumber, __generatedDate: date, __generatedVolume: rawVolume })
    }
  })
  return { source, sheet, kind, headers: bestHeaders, headerRow: bestRow, records, mapping, missing }
}

const workbookPattern = /\.(xlsx|xls|xlsm|csv)$/i
const shortcutPattern = /\.url$/i
const baseName = (path: string) => path.split(/[\\/]/).pop() || path
const fileKey = (path: string) => baseName(path).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

async function bufferHash(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buffer)
      return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('')
    }
  } catch { /* repli sur une empreinte simple */ }
  const view = new Uint8Array(buffer)
  let hash = 2166136261
  for (let index = 0; index < view.length; index++) { hash ^= view[index]; hash = Math.imul(hash, 16777619) }
  return `fnv-${(hash >>> 0).toString(16)}-${view.length}`
}

function extractShortcutUrl(content: string): string {
  const match = content.match(/^\s*URL\s*=\s*(.+?)\s*$/mi)
  return match ? match[1].trim() : ''
}

function directDownloadUrl(raw: string): string {
  if (/Doc\.aspx/i.test(raw) && /[?&]action=/i.test(raw)) {
    return raw.replace(/([?&])action=[^&]*/i, '$1action=download').replace(/&mobileredirect=[^&]*/gi, '')
  }
  try {
    const url = new URL(raw)
    if (/(sharepoint\.com|1drv\.ms|onedrive\.live\.com|office\.com)$/i.test(url.hostname)) {
      url.searchParams.set('download', '1')
      return url.toString()
    }
    return raw
  } catch { return raw }
}

function shortcutTarget(source: string, content: string): { url: string; targetName: string; targetSource: string } | null {
  const url = extractShortcutUrl(content)
  if (!url) return null
  const prefix = (source.match(/^.*[\\/]/) || [''])[0]
  const base = baseName(source).replace(shortcutPattern, '')
  let targetName = workbookPattern.test(base) ? base : ''
  if (!targetName) {
    try {
      const fileParam = new URL(url).searchParams.get('file') || ''
      targetName = fileParam.replace(/%u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))).trim()
    } catch { targetName = '' }
  }
  if (!targetName) return null
  return { url, targetName, targetSource: `${prefix}${targetName}` }
}

async function filesFromInput(files: FileList | File[]): Promise<File[]> {
  const output: File[] = []
  for (const file of Array.from(files)) {
    if (/^~\$/i.test(file.name)) continue
    if (/\.zip$/i.test(file.name)) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer())
      for (const entry of Object.values(zip.files)) {
        const name = entry.name.split('/').pop() || entry.name
        if (!entry.dir && !/^~\$/i.test(name) && (workbookPattern.test(entry.name) || shortcutPattern.test(entry.name))) {
          const blob = await entry.async('blob')
          output.push(new File([blob], entry.name, { type: blob.type }))
        }
      }
    } else if (workbookPattern.test(file.name) || shortcutPattern.test(file.name)) output.push(file)
  }
  return output
}

export async function inspectFiles(files: FileList | File[], onProgress?: (value: number) => void): Promise<ParsedSheet[]> {
  const accepted = await filesFromInput(files)
  const realNames = new Set(accepted.filter(file => !shortcutPattern.test(file.name)).map(file => fileKey(file.name)))
  const seenShortcuts = new Set<string>()
  const parsed: ParsedSheet[] = []
  for (let index = 0; index < accepted.length; index++) {
    const file = accepted[index]
    const source = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    if (shortcutPattern.test(file.name)) {
      try {
        const target = shortcutTarget(source, await file.text())
        if (target) {
          const key = fileKey(target.targetName)
          if (!realNames.has(key) && !seenShortcuts.has(key)) {
            seenShortcuts.add(key)
            parsed.push({
              source: target.targetSource, sheet: 'Raccourci OneDrive', kind: 'shortcut', headers: [], headerRow: -1, records: [], mapping: {}, missing: [],
              note: 'Raccourci OneDrive / SharePoint : le contenu du classeur n’est pas inclus dans le fichier .url. Téléchargez le classeur via le lien puis importez-le : il remplacera automatiquement ce raccourci.',
              link: directDownloadUrl(target.url), originalLink: target.url, targetName: target.targetName, originSource: source,
            })
          }
        } else {
          parsed.push(emptySheet(source, 'Raccourci', 'unknown', '', ['Raccourci .url illisible ou lien introuvable']))
        }
      } catch {
        parsed.push(emptySheet(source, 'Raccourci', 'unknown', '', ['Raccourci .url illisible']))
      }
      onProgress?.(Math.round(((index + 1) / Math.max(accepted.length, 1)) * 100))
      continue
    }
    try {
      const buffer = await file.arrayBuffer()
      const fileHash = await bufferHash(buffer)
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true, dense: true })
      const roles = workbook.SheetNames.map(sheetName => ({ sheetName, role: roleFromSheetName(sheetName) }))
      const namedWorkbook = roles.some(item => item.role !== null && item.role !== 'ignored')
      const workbookSheets: ParsedSheet[] = []
      for (const { sheetName, role } of roles) {
        if (namedWorkbook && role === 'ignored') { workbookSheets.push(emptySheet(source, sheetName, 'ignored', ignoredNote(sheetName, 'ignored'))); continue }
        const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: '', raw: false })
        if (namedWorkbook && role) { workbookSheets.push(inspectRows(rows, source, sheetName, role)); continue }
        workbookSheets.push(inspectRows(rows, source, sheetName, namedWorkbook ? 'detect-control' : 'detect'))
      }
      if (!workbookSheets.length) workbookSheets.push(emptySheet(source, '', 'unknown', '', ['Classeur vide ou structure non reconnue']))
      workbookSheets.forEach(sheet => { sheet.fileHash = fileHash })
      const analyzable = workbookSheets.some(sheet => sheet.kind !== 'unknown' && sheet.kind !== 'ignored')
      parsed.push(...(analyzable ? workbookSheets.filter(sheet => sheet.kind !== 'unknown') : workbookSheets))
    } catch {
      parsed.push(emptySheet(source, '', 'unknown', '', ['Fichier illisible ou format non pris en charge']))
    }
    onProgress?.(Math.round(((index + 1) / Math.max(accepted.length, 1)) * 100))
  }
  return parsed
}
