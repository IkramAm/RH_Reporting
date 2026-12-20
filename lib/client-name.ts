/**
 * Cas que le rapprochement automatique ne peut pas trancher.
 * Clé : extrait du nom de fichier (ou nom de fichier complet).
 * Valeur : raison sociale telle qu’elle apparaît dans la colonne « Raison Sociale » de la production.
 *
 * Exemple :
 *   'lm': 'LEROY MERLIN FRANCE',
 *   'sg': 'SOCIETE GENERALE',
 */
export const manualClientAliases: Record<string, string> = {}

export type ClientCandidate = string | { name: string; groups?: string[] }

const legalTokens = new Set([
  'sas', 'sasu', 'sarl', 'sa', 'eurl', 'sci', 'snc', 'sca', 'scs', 'sc', 'gmbh', 'ltd', 'limited', 'inc', 'llc', 'spa', 'bv', 'nv', 'plc',
  'asso', 'association', 'ste', 'societe', 'ets', 'etablissement', 'etablissements', 'cie', 'compagnie', 'co',
])

const filenameTokens = new Set([
  'retour', 'retours', 'return', 'production', 'prod', 'reporting', 'fichier', 'fichiers', 'export', 'copie', 'copy',
  'controle', 'controles', 'conformite', 'pole', 'p1', 'client', 'clients', 'ok', 'ko', 'mois', 'mensuel', 'mensuelle',
  'journalier', 'journaliere', 'quotidien', 'semaine', 'sem', 'trimestre', 'contrat', 'contrats', 'interim', 'interimaire',
  'commande', 'commandes', 'cg', 'cgs', 'cs', 'service', 'centre', 'gestion', 'tableau', 'suivi', 'final', 'maj',
  'nouveau', 'nouvelle', 'rev', 'v1', 'v2', 'v3', 'xlsx', 'xlsm', 'xls', 'csv', 'zip', 'url', 'mos', 'ttr', 'feuil', 'sheet',
  'cscd', 'productivite',
])

const monthTokens = new Set([
  'janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre',
  'jan', 'fev', 'mar', 'avr', 'jun', 'jul', 'sep', 'sept', 'oct', 'nov', 'dec',
])

const optionalTokens = new Set(['france', 'groupe', 'group', 'holding', 'international', 'services', 'service', 'solution', 'solutions', 'fr'])

const stopTokens = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'et', 'en', 'au', 'aux', 'a', 'pour', 'par', 'sur', 'chez', 'avec', 'ou', 'of', 'the', 'and'])

const abbreviations: Record<string, string> = { st: 'saint', gds: 'grands', gde: 'grande', gd: 'grand', pte: 'petite', pts: 'petits' }

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const looksLikeFilename = (value: string) => /[\\/]/.test(value) || /\.(xlsx|xlsm|xls|csv|zip|url)$/i.test(value)

function extraTokenSet(values: string[]) {
  const tokens = new Set<string>()
  for (const value of values) {
    for (const token of fold(String(value ?? '')).replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/)) {
      if (token.length >= 2) tokens.add(token)
    }
  }
  return tokens
}

export function similarToken(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length < 4 || b.length < 4) return false
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  if (long.length - short.length > 1) return false
  let i = 0, j = 0, edits = 0
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) { i++; j++; continue }
    edits++
    if (edits > 1) return false
    if (short.length === long.length) { i++; j++ } else j++
  }
  if (i < short.length || j < long.length) edits++
  return edits <= 1
}

function cleanSegment(value: string) {
  return String(value ?? '')
    .replace(/(?:\.(?:xlsx|xlsm|xls|csv|zip))?\.url$/i, ' ')
    .replace(/\.(xlsx|xlsm|xls|csv|zip)$/i, ' ')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/['’`]/g, '')
    .replace(/\b(?:19|20)\d{2}[-_. ](?:0?[1-9]|1[0-2])[-_. ]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}[-_. ](?:0?[1-9]|1[0-2])[-_. ](?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:0?[1-9]|1[0-2])[-_. ](?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:19|20)\d{2}[-_. ](?:0?[1-9]|1[0-2])\b/g, ' ')
    .replace(/\bs[-_. ]?\d{1,2}\b/gi, ' ')
    .replace(/['’`]/g, '')
}

function tokenize(value: string, fromFilename: boolean, blocked: Set<string>): string[] {
  const prepared = fromFilename ? cleanSegment(value) : String(value ?? '').replace(/['’`]/g, '')
  const parts = fold(prepared).replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean)
  const out: string[] = []
  for (const part of parts) {
    if (part.length < 2 || /^\d+$/.test(part)) continue
    const token = abbreviations[part] ?? part
    if (legalTokens.has(token) || stopTokens.has(token)) continue
    if (fromFilename && (filenameTokens.has(token) || blocked.has(token))) continue
    out.push(token)
  }
  const withoutMonths = out.filter(token => !monthTokens.has(token))
  return withoutMonths.length ? withoutMonths : out
}

const strongTokens = (tokens: string[]) => {
  const filtered = tokens.filter(token => !optionalTokens.has(token))
  return filtered.length ? filtered : tokens
}

export function normalizeClientName(value: unknown): string {
  const raw = String(value ?? '')
  return tokenize(raw, looksLikeFilename(raw), new Set()).join(' ')
}

function labelFromSegment(segment: string, blocked: Set<string>): string {
  const parts = cleanSegment(segment).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean)
  const kept = parts.filter(part => {
    const key = fold(part)
    if (key.length < 2 || /^\d+$/.test(key)) return false
    const expanded = abbreviations[key] ?? key
    if (legalTokens.has(expanded) || stopTokens.has(expanded)) return false
    if (filenameTokens.has(expanded) || blocked.has(expanded)) return false
    return true
  })
  while (kept.length && monthTokens.has(fold(kept[kept.length - 1]))) kept.pop()
  return kept.join(' ').trim()
}

export function clientFromFilename(source: string, extraNoise: string[] = []): string {
  const blocked = extraTokenSet(extraNoise)
  for (const segment of String(source ?? '').split(/[\\/]/).filter(Boolean).reverse()) {
    const label = labelFromSegment(segment, blocked)
    if (label) return label
  }
  return ''
}

type Variant = { tokens: string[]; strong: string[]; compact: string; direct: boolean }
type Entry = { name: string; variants: Variant[]; inPole1: boolean }

function scoreStrong(candidate: string[], candCompact: string, variant: string[], varCompact: string): number {
  if (!candidate.length || !variant.length) return 0
  if (candidate.length === variant.length && candidate.every((token, index) => token === variant[index])) return 0.97
  if (candCompact === varCompact && candCompact.length >= 3) return 0.96
  const candSet = new Set(candidate)
  if (variant.every(token => candSet.has(token))) {
    // Le nom du client est entièrement présent dans le libellé (qui peut contenir ville, agence…).
    return candidate.length === variant.length ? 0.96 : 0.9 + 0.06 * (variant.length / candidate.length)
  }
  const varSet = new Set(variant)
  if (candidate.every(token => varSet.has(token))) {
    // Le libellé est un préfixe (marque seule) du nom complet du client.
    const isPrefix = candidate.every((token, index) => variant[index] === token)
    return isPrefix ? 0.88 + 0.06 * (candidate.length / variant.length) : 0.8 + 0.05 * (candidate.length / variant.length)
  }
  let prefix = 0
  while (prefix < candidate.length && prefix < variant.length && similarToken(candidate[prefix], variant[prefix])) prefix++
  if (prefix >= 1) {
    const used = new Set<number>()
    let similar = 0
    for (const token of variant) {
      const index = candidate.findIndex((other, position) => !used.has(position) && similarToken(token, other))
      if (index >= 0) { used.add(index); similar++ }
    }
    const coverage = similar / variant.length
    if (prefix >= 2 && coverage >= 0.6) return 0.7 + 0.15 * coverage + 0.12 * (similar / candidate.length)
    if (variant.length === 1 && similarToken(candidate[0], variant[0])) return 0.85
  }
  if (candCompact.length >= 4 && varCompact.length >= 4) {
    if (varCompact.includes(candCompact)) {
      const ratio = candCompact.length / varCompact.length
      if (ratio >= 0.5) return 0.8 + 0.08 * ratio
    }
    if (candCompact.includes(varCompact)) {
      const ratio = varCompact.length / candCompact.length
      if (ratio >= 0.5) return 0.8 + 0.08 * ratio
    }
  }
  if (candidate.length === variant.length) {
    const used = new Set<number>()
    const all = variant.every(token => {
      const index = candidate.findIndex((other, position) => !used.has(position) && similarToken(token, other))
      if (index < 0) return false
      used.add(index)
      return true
    })
    if (all) return 0.9
  }
  return 0
}

function scoreVariant(tokens: string[], strong: string[], compact: string, variant: Variant): number {
  const score = scoreStrong(strong, compact, variant.strong, variant.compact)
  if (score < 0.96) return score
  if (tokens.length === variant.tokens.length && tokens.every((token, index) => token === variant.tokens[index])) return 1
  if (tokens.join('') === variant.tokens.join('')) return 0.99
  return score
}

export function createClientResolver(clients: ClientCandidate[], aliases: Record<string, string> = {}, extraNoise: string[] = [], pole1Clients: Iterable<string> = []) {
  const blocked = extraTokenSet(extraNoise)
  const pole1Set = new Set(Array.from(pole1Clients, client => String(client ?? '').trim()).filter(Boolean))
  const entries: Entry[] = []
  const seen = new Set<string>()
  for (const item of clients) {
    const name = String(typeof item === 'string' ? item : item.name ?? '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    const variants: Variant[] = []
    const addVariant = (label: string, direct: boolean) => {
      const tokens = tokenize(label, false, blocked)
      if (!tokens.length) return
      const strong = strongTokens(tokens)
      const compact = strong.join('')
      if (variants.some(variant => variant.compact === compact && variant.direct === direct)) return
      variants.push({ tokens, strong, compact, direct })
    }
    addVariant(name, true)
    if (typeof item !== 'string') for (const group of item.groups ?? []) addVariant(group, false)
    entries.push({ name, variants, inPole1: pole1Set.has(name) })
  }
  const exactMap = new Map<string, Set<string>>()
  for (const entry of entries) {
    for (const variant of entry.variants) {
      if (!variant.direct) continue
      const key = variant.tokens.join(' ')
      const names = exactMap.get(key) ?? new Set<string>()
      names.add(entry.name)
      exactMap.set(key, names)
    }
  }
  const aliasEntries = Object.entries(aliases)
    .filter(([, canonical]) => String(canonical ?? '').trim())
    .map(([alias, canonical]) => ({ tokens: tokenize(alias, true, blocked), canonical: String(canonical).trim() }))
    .filter(alias => alias.tokens.length)
    .sort((a, b) => b.tokens.length - a.tokens.length || b.canonical.length - a.canonical.length)

  const matchTokens = (tokens: string[]): string | null => {
    if (!tokens.length) return null
    const exact = exactMap.get(tokens.join(' '))
    if (exact && exact.size === 1) return [...exact][0]
    const strong = strongTokens(tokens)
    const compact = strong.join('')
    const scored: { entry: Entry; score: number; direct: boolean }[] = []
    for (const entry of entries) {
      let best = 0, direct = false
      for (const variant of entry.variants) {
        const score = scoreVariant(tokens, strong, compact, variant)
        if (score > best || (score === best && variant.direct && !direct)) { best = score; direct = variant.direct }
      }
      if (best >= 0.8) scored.push({ entry, score: best, direct })
    }
    if (!scored.length) return null
    const maxScore = Math.max(...scored.map(item => item.score))
    let contenders = scored.filter(item => item.score >= maxScore - 0.03)
    if (contenders.some(item => item.direct)) contenders = contenders.filter(item => item.direct)
    if (contenders.some(item => item.entry.inPole1)) contenders = contenders.filter(item => item.entry.inPole1)
    contenders.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
    if (contenders.length > 1 && contenders[0].score - contenders[1].score < 0.005) return null
    return contenders[0].entry.name
  }

  const cache = new Map<string, string | null>()
  const resolve = (candidate: string, fromFilename = false): string | null => {
    const trimmed = String(candidate ?? '').trim()
    if (!trimmed) return null
    const cacheKey = `${fromFilename ? 'F' : 'R'}|${trimmed}`
    if (cache.has(cacheKey)) return cache.get(cacheKey)!
    const tokens = tokenize(trimmed, fromFilename, blocked)
    let result: string | null = null
    if (tokens.length) {
      const alias = aliasEntries.find(item => item.tokens.every(token => tokens.some(other => similarToken(token, other))))
      if (alias) {
        const canonicalTokens = tokenize(alias.canonical, false, blocked)
        const exact = exactMap.get(canonicalTokens.join(' '))
        result = exact && exact.size === 1 ? [...exact][0] : alias.canonical
      } else result = matchTokens(tokens)
    }
    cache.set(cacheKey, result)
    return result
  }
  return resolve
}

export function resolveClientName(
  candidate: string,
  canonicalClients: string[],
  aliases: Record<string, string> = {},
  extraNoise: string[] = [],
): string | null {
  const raw = String(candidate ?? '')
  return createClientResolver(canonicalClients, aliases, extraNoise)(raw, looksLikeFilename(raw) || extraNoise.length > 0)
}
