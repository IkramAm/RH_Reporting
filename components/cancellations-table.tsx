'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { cancellationReasonLabel } from '@/lib/cancellations'
import type { Cancellation, CancellationSourceCategory } from '@/lib/reporting-types'

type SortKey = 'date' | 'client' | 'employee' | 'source' | 'reason' | 'correctiveAction' | 'cancelledContract' | 'newContract'

const columns: { key: SortKey; label: string }[] = [
  { key: 'date', label: 'Date' },
  { key: 'client', label: 'Client' },
  { key: 'employee', label: 'Collaborateur' },
  { key: 'source', label: 'Source' },
  { key: 'reason', label: 'Motif d’annulation' },
  { key: 'correctiveAction', label: 'Action corrective' },
  { key: 'cancelledContract', label: 'N° Contrat annulé' },
  { key: 'newContract', label: 'N° Nouveau Contrat' },
]

const fold = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const dateText = (date: Date | null) => date ? date.toLocaleDateString('fr-FR') : '—'
const sourceClass = (source: CancellationSourceCategory) => source === 'INTERNE' ? 'source-interne' : source === 'CS' ? 'source-cs' : source === 'AGENCE' ? 'source-agence' : source === 'CLIENT' ? 'source-client' : 'source-unknown'

function compareText(a: string, b: string) {
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' })
}

function sortValue(item: Cancellation, key: SortKey): string | number {
  if (key === 'date') return item.date ? item.date.getTime() : -Infinity
  if (key === 'source') return item.source
  if (key === 'reason') return cancellationReasonLabel(item)
  return item[key]
}

export default function CancellationsTable({ cancellations }: { cancellations: Cancellation[] }) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; direction: 'ascending' | 'descending' }>({ key: 'date', direction: 'descending' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [selected, setSelected] = useState<Cancellation | null>(null)

  useEffect(() => { setPage(1) }, [search, cancellations])

  useEffect(() => {
    if (!selected) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selected])

  const filtered = useMemo(() => {
    const needle = fold(search)
    if (!needle) return cancellations
    return cancellations.filter(item => fold([
      dateText(item.date), item.client, item.employee, item.employeeId, item.source, item.rawSource,
      item.reason, item.correctiveAction, item.cancelledContract, item.newContract, item.file, item.sheet,
    ].join(' ')).includes(needle))
  }, [cancellations, search])

  const sorted = useMemo(() => {
    const direction = sort.direction === 'ascending' ? 1 : -1
    return [...filtered].sort((a, b) => {
      const left = sortValue(a, sort.key)
      const right = sortValue(b, sort.key)
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * direction
      return compareText(String(left ?? ''), String(right ?? '')) * direction
    })
  }, [filtered, sort])

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const start = sorted.length ? (safePage - 1) * pageSize + 1 : 0
  const end = Math.min(sorted.length, safePage * pageSize)
  const visible = sorted.slice((safePage - 1) * pageSize, safePage * pageSize)

  const toggleSort = (key: SortKey) => {
    setSort(current => current.key === key
      ? { key, direction: current.direction === 'ascending' ? 'descending' : 'ascending' }
      : { key, direction: key === 'date' ? 'descending' : 'ascending' })
  }

  return <div className="cancellation-table-wrap">
    <div className="cancellation-table-toolbar">
      <div className="search-box cancellation-search">
        <Search size={15} aria-hidden="true" />
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher une annulation, un client, un contrat, un motif…" aria-label="Rechercher dans les annulations" />
      </div>
      <div className="pagination-size">
        <label htmlFor="cancellation-page-size">Lignes par page</label>
        <select id="cancellation-page-size" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setPage(1) }}>
          {[10, 15, 25, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}
        </select>
      </div>
    </div>
    <div className="table-scroll cancellation-detail-scroll">
      <table>
        <thead>
          <tr>
            {columns.map(column => <th key={column.key} aria-sort={sort.key === column.key ? sort.direction : 'none'}>
              <button type="button" className="sort-button" onClick={() => toggleSort(column.key)} title={`Trier par ${column.label}`}>
                {column.label}
                <span aria-hidden="true">{sort.key === column.key ? (sort.direction === 'ascending' ? '↑' : '↓') : '↕'}</span>
              </button>
            </th>)}
          </tr>
        </thead>
        <tbody>
          {visible.map((item, index) => <tr key={`${item.file}|${item.sheet}|${item.row}|${item.cancelledContract}|${index}`} className="clickable-row" tabIndex={0} onClick={() => setSelected(item)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(item) } }} title="Cliquer pour afficher le détail de l’annulation">
            <td className="cell-nowrap">{dateText(item.date)}</td>
            <td>{item.client}</td>
            <td><span className="cell-strong">{item.employee}</span><small className="cell-sub">{item.employeeId}</small></td>
            <td><span className={`source-pill ${sourceClass(item.source)}`} title={item.source === 'Non renseignée / À vérifier' && item.rawSource ? `Valeur d’origine : ${item.rawSource}` : item.source}>{item.source}</span></td>
            <td className="cell-wrap">{cancellationReasonLabel(item)}</td>
            <td className="cell-wrap">{item.correctiveAction || '—'}</td>
            <td className="cell-nowrap">{item.cancelledContract || '—'}</td>
            <td className="cell-nowrap">{item.newContract || '—'}</td>
          </tr>)}
          {!visible.length && <tr><td colSpan={columns.length} className="empty-cell">Aucune annulation ne correspond aux filtres ou à la recherche.</td></tr>}
        </tbody>
      </table>
    </div>
    <div className="cancellation-pagination">
      <span aria-live="polite">{sorted.length ? `${start}–${end} sur ${sorted.length.toLocaleString('fr-FR')} annulation(s)` : '0 annulation'}{search ? ` · recherche active` : ''}</span>
      <div className="pagination-actions">
        <button type="button" className="button-secondary btn-compact" onClick={() => setPage(Math.max(1, safePage - 1))} disabled={safePage <= 1} aria-label="Page précédente"><ChevronLeft size={15}/>Précédent</button>
        <span className="pagination-page">Page {safePage} / {pageCount}</span>
        <button type="button" className="button-secondary btn-compact" onClick={() => setPage(Math.min(pageCount, safePage + 1))} disabled={safePage >= pageCount} aria-label="Page suivante">Suivant<ChevronRight size={15}/></button>
      </div>
    </div>

    {selected && <div className="drawer-backdrop" onClick={() => setSelected(null)}>
      <aside className="detail-drawer" role="dialog" aria-modal="true" aria-labelledby="cancellation-detail-title" onClick={event => event.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span className="eyebrow">Détail de l’annulation</span>
            <h3 id="cancellation-detail-title">{selected.client}</h3>
          </div>
          <button type="button" className="icon-button" onClick={() => setSelected(null)} aria-label="Fermer le détail"><X size={18}/></button>
        </div>
        <div className="drawer-body">
          <dl className="detail-grid">
            <div><dt>Date</dt><dd>{selected.date ? selected.date.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) : 'Non renseignée'}</dd></div>
            <div><dt>Client</dt><dd>{selected.client}</dd></div>
            <div><dt>Collaborateur</dt><dd>{selected.employee}</dd></div>
            <div><dt>Matricule</dt><dd>{selected.employeeId || '—'}</dd></div>
            <div><dt>Source analysée</dt><dd><span className={`source-pill ${sourceClass(selected.source)}`}>{selected.source}</span></dd></div>
            <div><dt>Source d’origine</dt><dd>{selected.rawSource || 'Non renseignée'}</dd></div>
            <div className="detail-wide"><dt>Motif d’annulation</dt><dd>{selected.reason || 'Non renseigné'}</dd></div>
            <div className="detail-wide"><dt>Action corrective</dt><dd>{selected.correctiveAction || 'Non renseignée'}</dd></div>
            <div><dt>N° Contrat annulé</dt><dd>{selected.cancelledContract || '—'}</dd></div>
            <div><dt>N° Nouveau Contrat</dt><dd>{selected.newContract || '—'}</dd></div>
            <div><dt>Contrat remplacé</dt><dd>{selected.hasReplacement ? 'Oui' : 'Non'}</dd></div>
            <div><dt>Feuille source</dt><dd>{selected.sheet || '—'}</dd></div>
            <div className="detail-wide"><dt>Fichier RETOUR</dt><dd>{selected.file}</dd></div>
            <div><dt>Ligne</dt><dd>{selected.row || '—'}</dd></div>
            {selected.reportedEmployeeName && <div><dt>Nom déclaré</dt><dd>{selected.reportedEmployeeName}</dd></div>}
            {selected.reportedEmployeeId && <div><dt>Matricule déclaré</dt><dd>{selected.reportedEmployeeId}</dd></div>}
          </dl>
          <p className="drawer-note">Les valeurs d’origine du motif, de l’action corrective et de la source sont conservées telles quelles. Une ligne d’annulation reste distincte des lignes de conformité OK/KO.</p>
        </div>
      </aside>
    </div>}
  </div>
}
