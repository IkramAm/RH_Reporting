export type Pole1ClientEntry = {
  label: string
  rawPatterns?: RegExp[]
  groupPatterns?: RegExp[]
}

export const POLE1_CLIENTS: Pole1ClientEntry[] = [
  { label: 'La poste', rawPatterns: [/\bla poste\b/] },
  { label: '3M / SOA LOGISTIQUE', rawPatterns: [/\bsoa logistics?\b/] },
  { label: '3M Valenciennes', rawPatterns: [/\b3m france\b/, /\b3m valenciennes\b/] },
  { label: 'ACIA AUTOMOTIVE Compiègne', rawPatterns: [/\bacia automotive\b/] },
  { label: 'Agro digital Bordeaux', rawPatterns: [/\bagro digital\b/, /\bagd 33\b/] },
  { label: 'Airbus OP et SAS Toulouse', rawPatterns: [/\bairbus\b/] },
  { label: 'ALLIANCE HEALTHCARE REPARTITION Lille', rawPatterns: [/\balliance healthcare\b/] },
  { label: 'Ampere (MOS Douai) Valenciennes', rawPatterns: [/\bampere\b.*\bdouai\b/, /\bdouai\b.*\bampere\b/] },
  { label: 'Ampere (MOS Maubeuge) Valenciennes', rawPatterns: [/\bampere\b.*\bmaubeuge\b/, /\bmaubeuge\b.*\bampere\b/] },
  { label: 'Ampere (RUITZ)', rawPatterns: [/\bampere\b.*\bruitz\b/, /\bruitz\b.*\bampere\b/] },
  { label: 'Ampere', rawPatterns: [/\bampere\b/] },
  { label: 'Andros Toulouse', rawPatterns: [/\bandros\b/] },
  { label: '3 F S Compiègne', rawPatterns: [/\b3 f s\b/] },
  { label: 'Fedex Express Compiègne', rawPatterns: [/\bfedex express\b.*\bcompiegne\b/, /\bcompiegne\b.*\bfedex express\b/] },
  { label: 'Fedex Serris', rawPatterns: [/\bfedex\b.*\bserris\b/, /\bfederal express\b.*\bserris\b/] },
  { label: 'Fedex Compiègne', rawPatterns: [/\bfedex\b.*\bcompiegne\b/, /\bfederal express\b.*\bcompiegne\b/, /\bfederal express\b/, /\bfedex\b/] },
  { label: 'BACCARAT', rawPatterns: [/\bbaccarat\b/] },
  { label: 'Boncolac Marseille', rawPatterns: [/\bboncolac\b/] },
  { label: 'BOULANGERIE NEUHAUSER Lille', rawPatterns: [/\bboulangerie neuhauser\b/] },
  { label: 'Calsun Lyon Grand compte Lyon', rawPatterns: [/\bcalsun\b/], groupPatterns: [/\bcalsun\b/] },
  { label: 'CHARCU-PAC Lille', rawPatterns: [/\bcharcu pac\b/] },
  { label: 'CT LOG Marseille', rawPatterns: [/\bctlog\b/, /\bct log\b/] },
  { label: 'Delabli (MOS Jonzac) Toulouse', rawPatterns: [/\blabeyrie\b/], groupPatterns: [/\blabeyrie delabri\b/] },
  { label: 'DEMO INJECTION Compiègne', rawPatterns: [/\bdemo injection\b/] },
  { label: 'DYAD Valenciennes', rawPatterns: [/\bdyad\b/] },
  { label: 'EUROCABLE Lille', rawPatterns: [/\beurocable\b/] },
  { label: 'EUROPEENNE DE DISTRIBUTION ET LOGISTIQUE Compiègne', rawPatterns: [/\beuropeenne de distribution et logistique\b/] },
  { label: 'SERVICES CORRESPONDANCE BAGAGES Compiègne', rawPatterns: [/\bservices correspondance bagages\b/] },
  { label: 'Arcelormittal (MOS bar le duc) Lille', rawPatterns: [/\barcelormittal\b/, /\barcelor mittal\b/] },
  { label: 'Flex N Gate (Mos Montbeliard) Besançon', rawPatterns: [/\bflex n gate\b/] },
  { label: 'FOURNEO Boulogne', rawPatterns: [/\bfourneo\b/] },
  { label: 'François martenot Dijon', rawPatterns: [/\bfrancois martenot\b/] },
  { label: 'GEODIS Besançon', rawPatterns: [/\bgeodis\b/, /\bgemodis\b/], groupPatterns: [/\bgeodis\b/] },
  { label: 'GER\'SON PIERROT GOURMAND Toulouse', rawPatterns: [/\bger son\b/, /\bgerson\b/, /\bpierrot gourmand\b/] },
  { label: 'Glaces Thiriet Lille', rawPatterns: [/\bglaces thiriet\b/, /\bthiriet\b/] },
  { label: 'HYDRO BUILDING SYSTEMS FRANCE Compiègne', rawPatterns: [/\bhydro building systems\b/] },
  { label: 'Kuhn (MOS chateaubriand) Bordeaux', rawPatterns: [/\bkuhn\b/] },
  { label: 'Le Galaxie Lille', rawPatterns: [/\ble galaxie\b/] },
  { label: 'les grands chais Bordeaux', rawPatterns: [/\bgrands chais\b/] },
  { label: 'L\'OREAL FRANCE Compiègne', rawPatterns: [/\bl oreal\b/, /\bloreal\b/, /\bbeaute recherche\b/], groupPatterns: [/\bloreal\b/] },
  { label: 'Mondelez France Biscuits Production SAS Compiègne', rawPatterns: [/\bmondelez\b.*\bbiscuits\b/] },
  { label: 'Mondelez France Bordeaux', rawPatterns: [/\bmondelez\b.*\bbordeaux\b/, /\bmondelez france\b/] },
  { label: 'NEXANS Valenciennes', rawPatterns: [/\bnexans\b/] },
  { label: 'PATISSERIE PASQUIER VRON Compiègne', rawPatterns: [/\bpasquier\b/] },
  { label: 'Raynal et Roquelaur provence Marseille', rawPatterns: [/\braynal et roquelaure\b/] },
  { label: 'Ridor', rawPatterns: [/\bridor\b/] },
  { label: 'SA ATELIERS LR ETANCO Compiègne', rawPatterns: [/\bateliers lr etanco\b/, /\blr etanco\b/] },
  { label: 'SOCIETE INDUSTRIELLE LESAFFRE Valenciennes', rawPatterns: [/\bsociete industrielle lesaffre\b/, /\blesaffre\b/] },
  { label: 'SOCIETE VEHICULES AUTOMOBILES BATILLY (SOVAB) Lille', rawPatterns: [/\bsociete vehicules automobiles batilly\b/, /\bsovab\b/] },
  { label: 'St Gobain PAM Lille', rawPatterns: [/\bsaint gobain pam\b/, /\bst gobain pam\b/] },
  { label: 'STEELCASE', rawPatterns: [/\bsteelcase\b/] },
  { label: 'TOTALENERGIES MARKETING FRANCE Toulouse', rawPatterns: [/\btotalenergies\b/] },
  { label: 'TRADIFRAIS Toulouse', rawPatterns: [/\btradifrais\b/] },
  { label: 'UPS (SCS + United parcel) Bordeaux', rawPatterns: [/\bunited parcel service\b/] },
  { label: 'WM88 Lille', rawPatterns: [/\bwm88\b/] },
]

const POLE1_LABELS = new Set(POLE1_CLIENTS.map(entry => entry.label))

export function foldClient(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function pole1ClientLabel(raw?: unknown, group?: unknown): string | null {
  const rawText = foldClient(raw)
  const groupText = foldClient(group)
  if (rawText) {
    for (const entry of POLE1_CLIENTS) {
      if (entry.rawPatterns?.some(pattern => pattern.test(rawText))) return entry.label
    }
  }
  if (groupText || rawText) {
    for (const entry of POLE1_CLIENTS) {
      if (!entry.groupPatterns) continue
      if ((groupText && entry.groupPatterns.some(pattern => pattern.test(groupText))) || (rawText && entry.groupPatterns.some(pattern => pattern.test(rawText)))) return entry.label
    }
  }
  return null
}

export function isPole1ClientLabel(label: unknown): boolean {
  return POLE1_LABELS.has(String(label ?? '').trim())
}
