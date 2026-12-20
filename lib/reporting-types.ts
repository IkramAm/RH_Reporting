export type Status = 'OK' | 'KO' | 'À statuer'
export type Employee = { id: string; name: string; firstName?: string }
export type Production = { client: string; employee: string; employeeId: string; date: Date | null; volume: number; contract: string; cs: string; source: string; row: number; year: number | null; month: number | null; monthKey: string }
export type Control = { date: Date | null; client: string; employee: string; employeeId: string; interim: string; contract: string; status: Status; reason: string; comment: string; source: string; row: number; reportedEmployeeName?: string; reportedEmployeeId?: string }
export type Issue = { source: string; row?: number; type: string; detail: string }
export type CancellationSourceCategory = 'INTERNE' | 'CS' | 'AGENCE' | 'CLIENT' | 'Non renseignée / À vérifier'
export type Cancellation = {
  date: Date | null
  client: string
  employee: string
  employeeId: string
  source: CancellationSourceCategory
  rawSource: string
  reason: string
  correctiveAction: string
  cancelledContract: string
  newContract: string
  hasReplacement: boolean
  cs: string
  file: string
  sheet: string
  row: number
  reportedEmployeeName?: string
  reportedEmployeeId?: string
  year: number | null
  month: number | null
  monthKey: string
}
export type CancellationFileStatus = 'Exploitée' | 'Vide' | 'Sans en-tête exploitable' | 'Aucune ligne retenue' | 'Aucune feuille Annulation'
export type CancellationFileInfo = { source: string; sheetCount: number; sheets: string[]; rows: number; status: CancellationFileStatus; detail: string }
export type SheetKind = 'production' | 'control' | 'cancellation' | 'ignored' | 'shortcut' | 'unknown'
export type ParsedSheet = { source: string; sheet: string; kind: SheetKind; headers: string[]; headerRow: number; records: Record<string, unknown>[]; mapping: Record<string, string>; missing: string[]; note?: string; link?: string; originalLink?: string; targetName?: string; originSource?: string; fileHash?: string }
export type ProductionFileInfo = { source: string; sheetCount: number; months: string[]; filenamePeriod: string | null; rows: number; volume: number; status: 'Analysé' | 'Incohérence' | 'Doublon' | 'Période non détectée' | 'Invalide'; detail: string; fileHash?: string }
export type Analysis = { production: Production[]; controls: Control[]; issues: Issue[]; files: ParsedSheet[]; centreProduction: Production[]; productionFiles: ProductionFileInfo[]; cancellations: Cancellation[]; cancellationFiles: CancellationFileInfo[] }
