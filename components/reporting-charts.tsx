'use client'

import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, Pie, PieChart, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { CANCELLATION_SOURCE_CATEGORIES, cancellationKpis, cancellationReasonLabel } from '@/lib/cancellations'
import { formatMonthLabel, formatMonthShort, monthKeyOfDate } from '@/lib/production-period'
import type { PilotageMonthPoint, TeamMonthlyPoint, TeamPerformance } from '@/lib/decision-support'
import type { Cancellation, CancellationSourceCategory, Control, Production } from '@/lib/reporting-types'

const tones = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)']
const chartPalette = ['#829987', '#c98d98', '#c8b99f', '#738da0', '#9aa6a5', '#8a7aa6', '#c08c62', '#6f9a9c', '#a6b67a', '#b57f9f', '#5f7f9c', '#9b8c7a']
const statusConfig = {
  controls: { label: 'Contrôles', color: tones[0] },
  conformity: { label: 'Conformité', color: tones[1] },
  OK: { label: 'OK', color: tones[1] },
  KO: { label: 'KO', color: tones[2] },
  pending: { label: 'À statuer', color: tones[3] },
} satisfies ChartConfig
const basicConfig = { value: { label: 'Volume', color: tones[0] } } satisfies ChartConfig

function EmptyChart() {
  return <div className="chart-empty">Aucune donnée pour les filtres sélectionnés.</div>
}

export function StatusChart({ controls }: { controls: Control[] }) {
  const data = useMemo(() => {
    const counts = { OK: 0, KO: 0, pending: 0 }
    controls.forEach(item => { if (item.status === 'OK') counts.OK++; else if (item.status === 'KO') counts.KO++; else counts.pending++ })
    return [{ name: 'OK', value: counts.OK, fill: tones[1] }, { name: 'KO', value: counts.KO, fill: tones[2] }, { name: 'pending', value: counts.pending, fill: tones[3] }].filter(item => item.value > 0)
  }, [controls])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={statusConfig} className="chart-plot"><PieChart accessibilityLayer><ChartTooltip content={<ChartTooltipContent nameKey="name"/>}/><Pie data={data} dataKey="value" nameKey="name" innerRadius={54} outerRadius={82} paddingAngle={3} stroke="none"/><ChartLegend content={<ChartLegendContent nameKey="name"/>}/></PieChart></ChartContainer>
}

export function TrendChart({ controls }: { controls: Control[] }) {
  const data = useMemo(() => {
    const groups = new Map<string, { label: string; sort: number; controls: number; conformity: number; ok: number; ko: number; pending: number }>()
    for (const item of controls) {
      const date = item.date
      if (!date) continue
      const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
      const group = groups.get(key) ?? { label: date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }), sort: date.getTime(), controls: 0, conformity: 0, ok: 0, ko: 0, pending: 0 }
      group.controls++
      if (item.status === 'OK') group.ok++
      else if (item.status === 'KO') group.ko++
      else group.pending++
      group.conformity = group.ok + group.ko ? group.ok / (group.ok + group.ko) * 100 : 0
      groups.set(key, group)
    }
    return [...groups.values()].sort((a,b)=>a.sort-b.sort).slice(-31)
  }, [controls])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={statusConfig} className="chart-plot"><ComposedChart accessibilityLayer data={data} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/><YAxis yAxisId="count" allowDecimals={false} tickLine={false} axisLine={false} width={34}/><YAxis yAxisId="rate" orientation="right" domain={[0,100]} tickFormatter={value=>`${value}%`} tickLine={false} axisLine={false} width={44}/><ChartTooltip content={<ChartTooltipContent/>}/><ChartLegend content={<ChartLegendContent/>}/><Bar yAxisId="count" dataKey="controls" fill="var(--color-controls)" radius={[4,4,0,0]}/><Line yAxisId="rate" type="monotone" dataKey="conformity" stroke="var(--color-conformity)" strokeWidth={2.5} dot={false}/></ComposedChart></ChartContainer>
}

const dayKeyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const dayShort = (date: Date) => `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`
const dayFull = (date: Date) => date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export function ProductionTrendChart({ production }: { production: Production[] }) {
  const { data, from, to, rows } = useMemo(() => {
    const dated = production.filter(item => item.date)
    if (!dated.length) return { data: [], from: '', to: '', rows: 0 }
    const byDay = new Map<string, number>()
    let min = Infinity, max = -Infinity
    for (const item of dated) {
      const date = item.date!
      const time = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
      min = Math.min(min, time); max = Math.max(max, time)
      const key = dayKeyOf(date)
      byDay.set(key, (byDay.get(key) || 0) + item.volume)
    }
    const start = new Date(min), end = new Date(max)
    const series: { key: string; label: string; full: string; value: number }[] = []
    for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      const key = dayKeyOf(cursor)
      series.push({ key, label: dayShort(cursor), full: dayFull(cursor), value: byDay.get(key) || 0 })
    }
    return { data: series, from: start.toLocaleDateString('fr-FR'), to: end.toLocaleDateString('fr-FR'), rows: dated.length }
  }, [production])
  if (!data.length) return <EmptyChart />
  const wide = data.length > 35
  return <>
    <div className="chart-caption">Du {from} au {to} · {data.length} jour(s) affiché(s), jours sans production inclus · {rows} ligne(s) datée(s)</div>
    <div className={wide ? 'chart-scroll' : undefined}>
      <div style={wide ? { width: `${data.length * 28}px`, minWidth: '100%' } : undefined}>
        <ChartContainer config={basicConfig} className="chart-plot"><BarChart accessibilityLayer data={data} margin={{ left: 4, right: 4, top: 8 }} barCategoryGap={wide ? '20%' : '12%'}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 10 }} interval={data.length > 24 ? (wide ? 1 : 2) : data.length > 16 ? 1 : 0}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40}/><ChartTooltip content={<ChartTooltipContent labelFormatter={(_value, payload) => (payload?.[0]?.payload as { full?: string } | undefined)?.full || ''}/>}/><Bar dataKey="value" name="Volume" fill="var(--color-value)" radius={[3, 3, 0, 0]} maxBarSize={wide ? 18 : 26}/></BarChart></ChartContainer>
      </div>
    </div>
  </>
}

const productionMonth = (item: Production) => item.monthKey || monthKeyOfDate(item.date)

export function MonthlyVolumeChart({ production }: { production: Production[] }) {
  const data = useMemo(() => {
    const months = new Map<string, number>()
    for (const item of production) { const month = productionMonth(item); if (month) months.set(month, (months.get(month) || 0) + item.volume) }
    return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([key, volume]) => ({ month: formatMonthShort(key), full: formatMonthLabel(key), volume }))
  }, [production])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={basicConfig} className="chart-plot"><BarChart accessibilityLayer data={data} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="volume" fill="var(--color-value)" radius={[4, 4, 0, 0]}/></BarChart></ChartContainer>
}

export function MonthlyEmployeeChart({ production }: { production: Production[] }) {
  const { data, config } = useMemo(() => {
    const months = [...new Set(production.map(productionMonth).filter(Boolean))].sort()
    const series = months.map((month, index) => ({ month, key: `m${index}`, label: formatMonthShort(month), color: chartPalette[index % chartPalette.length] }))
    const employees = new Map<string, { label: string; values: Record<string, number> }>()
    for (const item of production) {
      const month = productionMonth(item)
      if (!month) continue
      const key = item.employeeId || item.employee
      const bucket = employees.get(key) || { label: item.employee, values: {} }
      bucket.values[month] = (bucket.values[month] || 0) + item.volume
      employees.set(key, bucket)
    }
    const rows = [...employees.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr')).map(employee => {
      const row: Record<string, string | number> = { employee: employee.label }
      series.forEach(({ month, key }) => { row[key] = employee.values[month] || 0 })
      return row
    })
    return { data: rows, config: Object.fromEntries(series.map(({ key, label, color }) => [key, { label, color }])) satisfies ChartConfig, series }
  }, [production])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={config} className="chart-plot"><BarChart accessibilityLayer data={data} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="employee" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 10 }}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36}/><ChartTooltip content={<ChartTooltipContent/>}/><ChartLegend content={<ChartLegendContent/>}/>{Object.keys(config).map((key, index, array) => <Bar key={key} dataKey={key} stackId="months" fill={`var(--color-${key})`} radius={index === array.length - 1 ? [4, 4, 0, 0] : 0}/>)}</BarChart></ChartContainer>
}

export function MonthlyClientChart({ production }: { production: Production[] }) {
  const { data, config, series } = useMemo(() => {
    const months = [...new Set(production.map(productionMonth).filter(Boolean))].sort()
    const clients = new Map<string, number>()
    for (const item of production) clients.set(item.client, (clients.get(item.client) || 0) + item.volume)
    const ranked = [...clients].sort((a, b) => b[1] - a[1])
    const top = ranked.slice(0, 8).map(([client]) => client)
    const others = ranked.slice(top.length)
    const hasOthers = others.length > 0
    const shortLabel = (value: string) => value.length > 30 ? `${value.slice(0, 29)}…` : value
    const seriesList = [
      ...top.map((client, index) => ({ client, key: `c${index}`, label: client, short: shortLabel(client), color: chartPalette[index % chartPalette.length] })),
      ...(hasOthers ? [{ client: '__others', key: `c${top.length}`, label: `Autres clients (${others.length})`, short: `Autres (${others.length})`, color: chartPalette[top.length % chartPalette.length] }] : []),
    ]
    const rows = months.map(month => {
      const row: Record<string, string | number> = { month: formatMonthShort(month) }
      seriesList.forEach(({ key }) => { row[key] = 0 })
      for (const item of production) {
        if (productionMonth(item) !== month) continue
        const match = seriesList.find(entry => entry.client === item.client) || seriesList.find(entry => entry.client === '__others')
        if (match) row[match.key] = Number(row[match.key]) + item.volume
      }
      return row
    })
    return { data: rows, series: seriesList, config: Object.fromEntries(seriesList.map(({ key, label, color }) => [key, { label, color }])) satisfies ChartConfig }
  }, [production])
  if (!data.length) return <EmptyChart />
  return <>
    <ChartContainer config={config} className="chart-plot"><BarChart accessibilityLayer data={data} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40}/><ChartTooltip content={<ChartTooltipContent/>}/>{series.map(({ key }, index) => <Bar key={key} dataKey={key} stackId="clients" fill={`var(--color-${key})`} radius={index === series.length - 1 ? [4, 4, 0, 0] : 0}/>)}</BarChart></ChartContainer>
    <div className="chart-legend-grid" aria-label="Légende des clients">{series.map(({ key, short, label, color }) => <span key={key} title={label}><i style={{ background: color }}/><em>{short}</em></span>)}</div>
  </>
}

export function DailyProductionChart({ production }: { production: Production[] }) {
  const data = useMemo(() => {
    const days = new Map<string, { label: string; sort: number; volume: number }>()
    for (const item of production) {
      if (!item.date) continue
      const date = item.date
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      const bucket = days.get(key) || { label: date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }), sort: date.getTime(), volume: 0 }
      bucket.volume += item.volume
      days.set(key, bucket)
    }
    return [...days.values()].sort((a, b) => a.sort - b.sort)
  }, [production])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={basicConfig} className="chart-plot"><BarChart accessibilityLayer data={data} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 10 }}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="volume" fill="var(--color-value)" radius={[3, 3, 0, 0]}/></BarChart></ChartContainer>
}

export function ReasonsChart({ controls }: { controls: Control[] }) {
  const data = useMemo(() => {
    const counts = new Map<string,number>()
    for (const item of controls) if (item.status==='KO') { const reason=item.reason||'Motif non renseigné';counts.set(reason,(counts.get(reason)||0)+1) }
    return [...counts].map(([reason,value])=>({reason,value})).sort((a,b)=>b.value-a.value).slice(0,7)
  },[controls])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={basicConfig} className="chart-plot"><BarChart accessibilityLayer data={data} layout="vertical" margin={{left:12,right:14,top:4,bottom:4}}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false}/><YAxis dataKey="reason" type="category" width={125} tickLine={false} axisLine={false} tick={{fontSize:11}}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="value" fill="var(--color-value)" radius={[0,4,4,0]}/></BarChart></ChartContainer>
}

export function ReasonTrendChart({ controls }: { controls: Control[] }) {
  const { data, keys } = useMemo(() => {
    const counts=new Map<string,Map<string,number>>()
    for(const item of controls) if(item.status==='KO'&&item.date){
      const month=item.date.toLocaleDateString('fr-FR',{month:'short',year:'2-digit'})
      const reason=item.reason||'Motif non renseigné'
      if(!counts.has(reason)) counts.set(reason,new Map())
      const group=counts.get(reason)!;group.set(month,(group.get(month)||0)+1)
    }
    const top=[...counts].sort((a,b)=>[...b[1].values()].reduce((s,v)=>s+v,0)-[...a[1].values()].reduce((s,v)=>s+v,0)).slice(0,4)
    const months=[...new Set(top.flatMap(([,values])=>[...values.keys()]))]
    return {keys:top.map(([reason])=>reason),data:months.map(month=>({month,...Object.fromEntries(top.map(([reason,values])=>[reason,values.get(month)||0]))}))}
  },[controls])
  if(!data.length||!keys.length)return <EmptyChart/>
  const config=Object.fromEntries(keys.map((key,index)=>[key,{label:key,color:tones[index%tones.length]}])) satisfies ChartConfig
  return <ChartContainer config={config} className="chart-plot"><BarChart accessibilityLayer data={data} margin={{left:4,right:4,top:8}}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={34}/><ChartTooltip content={<ChartTooltipContent/>}/><ChartLegend content={<ChartLegendContent/>}/>{keys.map((key,index)=><Bar key={key} dataKey={key} stackId="motifs" fill={tones[index%tones.length]} radius={index===keys.length-1?[4,4,0,0]:0}/>)}</BarChart></ChartContainer>
}

function clientCounts(controls:Control[]) {
  const buckets=new Map<string,{total:number;ko:number;ok:number}>()
  for(const item of controls){const bucket=buckets.get(item.client)??{total:0,ko:0,ok:0};bucket.total++;if(item.status==='KO')bucket.ko++;if(item.status==='OK')bucket.ok++;buckets.set(item.client,bucket)}
  return buckets
}
export function ClientChart({ controls }: { controls: Control[] }) {
  const data=useMemo(()=>[...clientCounts(controls)].map(([client,values])=>({client,...values})).filter(item=>item.ko>0).sort((a,b)=>b.ko-a.ko).slice(0,8),[controls])
  if(!data.length)return <EmptyChart/>
  return <ChartContainer config={basicConfig} className="chart-plot"><BarChart accessibilityLayer data={data} layout="vertical" margin={{left:12,right:14,top:4,bottom:4}}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false}/><YAxis dataKey="client" type="category" width={105} tickLine={false} axisLine={false} tick={{fontSize:11}}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="ko" fill="var(--color-value)" radius={[0,4,4,0]}/></BarChart></ChartContainer>
}
export function ClientComplianceChart({ controls }: { controls: Control[] }) {
  const data=useMemo(()=>[...clientCounts(controls)].map(([client,v])=>({client,conformity:v.ok+v.ko?v.ok/(v.ok+v.ko)*100:0,evaluated:v.ok+v.ko})).filter(item=>item.evaluated>0).sort((a,b)=>b.conformity-a.conformity).slice(0,8),[controls])
  if(!data.length)return <EmptyChart/>
  return <ChartContainer config={{conformity:{label:'Conformité',color:tones[1]}} satisfies ChartConfig} className="chart-plot"><BarChart accessibilityLayer data={data} layout="vertical" margin={{left:12,right:14,top:4,bottom:4}}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" domain={[0,100]} tickFormatter={value=>`${value}%`} tickLine={false} axisLine={false}/><YAxis dataKey="client" type="category" width={105} tickLine={false} axisLine={false} tick={{fontSize:11}}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="conformity" fill="var(--color-conformity)" radius={[0,4,4,0]}/></BarChart></ChartContainer>
}

function employeeCounts(controls:Control[]) {
  const buckets=new Map<string,{label:string;ok:number;ko:number;pending:number}>()
  for(const item of controls){const key=`${item.employeeId}\u0000${item.employee}`;const bucket=buckets.get(key)??{label:item.employee,ok:0,ko:0,pending:0};if(item.status==='OK')bucket.ok++;else if(item.status==='KO')bucket.ko++;else bucket.pending++;buckets.set(key,bucket)}
  return buckets
}
export function EmployeeKoChart({ controls }: { controls: Control[] }) {
  const data=useMemo(()=>[...employeeCounts(controls).values()].filter(item=>item.ko>0).sort((a,b)=>b.ko-a.ko).slice(0,8),[controls])
  if(!data.length)return <EmptyChart/>
  return <ChartContainer config={basicConfig} className="chart-plot"><BarChart accessibilityLayer data={data} layout="vertical" margin={{left:12,right:14,top:4,bottom:4}}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false}/><YAxis dataKey="label" type="category" width={112} tickLine={false} axisLine={false} tick={{fontSize:11}}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="ko" fill="var(--color-value)" radius={[0,4,4,0]}/></BarChart></ChartContainer>
}
export function EmployeeComplianceChart({ controls }: { controls: Control[] }) {
  const data=useMemo(()=>[...employeeCounts(controls).values()].map(item=>({...item,conformity:item.ok+item.ko?item.ok/(item.ok+item.ko)*100:0,evaluated:item.ok+item.ko})).filter(item=>item.evaluated>0).sort((a,b)=>b.conformity-a.conformity).slice(0,8),[controls])
  if(!data.length)return <EmptyChart/>
  return <ChartContainer config={{conformity:{label:'Conformité',color:tones[1]}} satisfies ChartConfig} className="chart-plot"><BarChart accessibilityLayer data={data} layout="vertical" margin={{left:12,right:14,top:4,bottom:4}}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" domain={[0,100]} tickFormatter={value=>`${value}%`} tickLine={false} axisLine={false}/><YAxis dataKey="label" type="category" width={112} tickLine={false} axisLine={false} tick={{fontSize:11}}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="conformity" fill="var(--color-conformity)" radius={[0,4,4,0]}/></BarChart></ChartContainer>
}

const sourceColor: Record<CancellationSourceCategory, string> = {
  INTERNE: chartPalette[0],
  CS: chartPalette[3],
  AGENCE: chartPalette[2],
  CLIENT: chartPalette[1],
  'Non renseignée / À vérifier': chartPalette[4],
}

const sourceKey = (source: CancellationSourceCategory) => source === 'Non renseignée / À vérifier' ? 'INCONNU' : source
const sourceLabel = (source: CancellationSourceCategory) => source === 'CS' || source === 'Non renseignée / À vérifier' ? source : source.charAt(0) + source.slice(1).toLowerCase()
const sourceConfig = Object.fromEntries(CANCELLATION_SOURCE_CATEGORIES.map(source => [sourceKey(source), { label: sourceLabel(source), color: sourceColor[source] }])) satisfies ChartConfig

export function CancellationSourceChart({ cancellations }: { cancellations: Cancellation[] }) {
  const { data, total, bySource } = useMemo(() => {
    const kpis = cancellationKpis(cancellations)
    const rows = CANCELLATION_SOURCE_CATEGORIES.map(source => {
      const key = sourceKey(source)
      return { key, value: kpis.bySource[source], fill: sourceColor[source] }
    }).filter(item => item.value > 0)
    return { data: rows, total: kpis.total, bySource: kpis.bySource }
  }, [cancellations])
  if (!data.length) return <EmptyChart />
  return <>
    <ChartContainer config={sourceConfig} className="chart-plot"><PieChart accessibilityLayer><ChartTooltip content={<ChartTooltipContent nameKey="key"/>}/><Pie data={data} dataKey="value" nameKey="key" innerRadius={54} outerRadius={82} paddingAngle={3} stroke="none"/></PieChart></ChartContainer>
    <div className="chart-legend-grid" aria-label="Légende des sources d’annulation">
      {CANCELLATION_SOURCE_CATEGORIES.map(source => {
        const count = bySource[source]
        const share = total ? Math.round((count / total) * 100) : 0
        return <span key={source} title={`${source} : ${count}`}><i style={{ background: sourceColor[source] }}/><em>{sourceLabel(source)} · {count} ({share} %)</em></span>
      })}
    </div>
  </>
}

export function CancellationTopClientsChart({ cancellations }: { cancellations: Cancellation[] }) {
  const data = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of cancellations) counts.set(item.client, (counts.get(item.client) || 0) + 1)
    const shortLabel = (value: string) => value.length > 30 ? `${value.slice(0, 29)}…` : value
    return [...counts].map(([client, value]) => ({ client: shortLabel(client), full: client, value })).sort((a, b) => b.value - a.value || a.full.localeCompare(b.full, 'fr')).slice(0, 8)
  }, [cancellations])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={{ value: { label: 'Annulations', color: chartPalette[3] } } satisfies ChartConfig} className="chart-plot"><BarChart accessibilityLayer data={data} layout="vertical" margin={{ left: 12, right: 16, top: 4, bottom: 4 }}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false}/><YAxis dataKey="client" type="category" width={150} tickLine={false} axisLine={false} tick={{ fontSize: 11 }}/><ChartTooltip content={<ChartTooltipContent labelFormatter={(_value, payload) => (payload?.[0]?.payload as { full?: string } | undefined)?.full || ''}/>}/><Bar dataKey="value" fill="var(--color-value)" radius={[0, 4, 4, 0]} maxBarSize={26}/></BarChart></ChartContainer>
}

export function CancellationTopReasonsChart({ cancellations }: { cancellations: Cancellation[] }) {
  const data = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of cancellations) {
      const reason = cancellationReasonLabel(item)
      counts.set(reason, (counts.get(reason) || 0) + 1)
    }
    const shortLabel = (value: string) => value.length > 38 ? `${value.slice(0, 37)}…` : value
    return [...counts].map(([reason, value]) => ({ reason: shortLabel(reason), full: reason, value })).sort((a, b) => b.value - a.value || a.full.localeCompare(b.full, 'fr')).slice(0, 10)
  }, [cancellations])
  if (!data.length) return <EmptyChart />
  return <ChartContainer config={{ value: { label: 'Annulations', color: chartPalette[2] } } satisfies ChartConfig} className="chart-plot"><BarChart accessibilityLayer data={data} layout="vertical" margin={{ left: 12, right: 16, top: 4, bottom: 4 }}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false}/><YAxis dataKey="reason" type="category" width={170} tickLine={false} axisLine={false} tick={{ fontSize: 10 }}/><ChartTooltip content={<ChartTooltipContent labelFormatter={(_value, payload) => (payload?.[0]?.payload as { full?: string } | undefined)?.full || ''}/>}/><Bar dataKey="value" fill="var(--color-value)" radius={[0, 4, 4, 0]} maxBarSize={22}/></BarChart></ChartContainer>
}

const pilotageConfig = {
  production: { label: 'Production', color: chartPalette[3] },
  conformity: { label: 'Conformité', color: chartPalette[0] },
} satisfies ChartConfig

export function PilotageMonthlyChart({ data }: { data: PilotageMonthPoint[] }) {
  const rows = useMemo(() => data.map(item => ({
    label: item.partial ? `${formatMonthShort(item.month)}*` : formatMonthShort(item.month),
    fullLabel: item.partial ? `${formatMonthLabel(item.month)} (partiel au ${item.maxDay})` : formatMonthLabel(item.month),
    production: item.production,
    conformity: item.conformity,
  })), [data])
  if (!rows.length || !rows.some(item => item.production > 0 || item.conformity !== null)) return <EmptyChart />
  return <ChartContainer config={pilotageConfig} className="chart-plot"><ComposedChart accessibilityLayer data={rows} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/><YAxis yAxisId="count" tickLine={false} axisLine={false} width={46}/><YAxis yAxisId="rate" orientation="right" domain={[0, 100]} tickFormatter={value => `${value}%`} tickLine={false} axisLine={false} width={44}/><ChartTooltip content={<ChartTooltipContent labelFormatter={(_value, payload) => (payload?.[0]?.payload as { fullLabel?: string } | undefined)?.fullLabel || ''}/>}/><ChartLegend content={<ChartLegendContent/>}/><Bar yAxisId="count" dataKey="production" fill="var(--color-production)" radius={[4, 4, 0, 0]} maxBarSize={34}/><Line yAxisId="rate" type="monotone" dataKey="conformity" stroke="var(--color-conformity)" strokeWidth={2.5} dot={false} connectNulls={false}/></ComposedChart></ChartContainer>
}

const cancellationsPilotageConfig = {
  internal: { label: 'Internes', color: chartPalette[1] },
  external: { label: 'Autres sources', color: chartPalette[2] },
} satisfies ChartConfig

export function PilotageCancellationsChart({ data }: { data: PilotageMonthPoint[] }) {
  const rows = useMemo(() => data.map(item => ({
    label: item.partial ? `${formatMonthShort(item.month)}*` : formatMonthShort(item.month),
    fullLabel: item.partial ? `${formatMonthLabel(item.month)} (partiel au ${item.maxDay})` : formatMonthLabel(item.month),
    internal: item.internalCancellations,
    external: Math.max(0, item.cancellations - item.internalCancellations),
  })), [data])
  if (!rows.length || !rows.some(item => item.internal + item.external > 0)) return <EmptyChart />
  return <ChartContainer config={cancellationsPilotageConfig} className="chart-plot"><BarChart accessibilityLayer data={rows} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={34}/><ChartTooltip content={<ChartTooltipContent labelFormatter={(_value, payload) => (payload?.[0]?.payload as { fullLabel?: string } | undefined)?.fullLabel || ''}/>}/><ChartLegend content={<ChartLegendContent/>}/><Bar stackId="cancellations" dataKey="internal" fill="var(--color-internal)" maxBarSize={30}/><Bar stackId="cancellations" dataKey="external" fill="var(--color-external)" radius={[4, 4, 0, 0]} maxBarSize={30}/></BarChart></ChartContainer>
}

const teamTargetConfig = {
  volume: { label: 'Production réalisée', color: chartPalette[3] },
  target: { label: 'Objectif mensuel', color: chartPalette[2] },
} satisfies ChartConfig

export function TeamMonthlyProductionChart({ monthly, target }: { monthly: TeamMonthlyPoint[]; target: number }) {
  const rows = useMemo(() => monthly.map(item => ({
    label: item.partial ? `${formatMonthShort(item.month)}*` : formatMonthShort(item.month),
    fullLabel: item.partial ? `${formatMonthLabel(item.month)} (partiel au ${item.maxDay})` : formatMonthLabel(item.month),
    volume: item.volume,
    target: target > 0 ? Math.round(target) : null,
  })), [monthly, target])
  if (!rows.length) return <EmptyChart />
  return <ChartContainer config={teamTargetConfig} className="chart-plot"><ComposedChart accessibilityLayer data={rows} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/><YAxis tickLine={false} axisLine={false} width={48}/><ChartTooltip content={<ChartTooltipContent labelFormatter={(_value, payload) => (payload?.[0]?.payload as { fullLabel?: string } | undefined)?.fullLabel || ''}/>}/><ChartLegend content={<ChartLegendContent/>}/><Bar dataKey="volume" fill="var(--color-volume)" radius={[4, 4, 0, 0]} maxBarSize={34}/>{target > 0 && <Line type="monotone" dataKey="target" stroke="var(--color-target)" strokeWidth={2.5} strokeDasharray="6 4" dot={false}/>}</ComposedChart></ChartContainer>
}

export function TeamComparisonChart({ teams }: { teams: TeamPerformance[] }) {
  const rows = useMemo(() => teams.map(team => ({ label: team.team.label, value: Number(team.targetPerCollaborator.toFixed(1)), effectif: team.size, total: team.monthlyTarget })), [teams])
  if (!rows.some(item => item.value > 0)) return <EmptyChart />
  return <ChartContainer config={{ value: { label: 'Moyenne mensuelle / collaborateur', color: chartPalette[3] } } satisfies ChartConfig} className="chart-plot"><BarChart accessibilityLayer data={rows} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/><YAxis tickLine={false} axisLine={false} width={48}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} maxBarSize={54}/></BarChart></ChartContainer>
}

export function TeamConformityChart({ teams }: { teams: TeamPerformance[] }) {
  const rows = useMemo(() => teams.filter(team => team.conformity !== null).map(team => ({ label: team.team.label, conformity: Number((team.conformity || 0).toFixed(1)), evaluated: team.ok + team.ko })), [teams])
  if (!rows.length) return <EmptyChart />
  return <ChartContainer config={{ conformity: { label: 'Taux de conformité', color: chartPalette[0] } } satisfies ChartConfig} className="chart-plot"><BarChart accessibilityLayer data={rows} margin={{ left: 4, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8}/><YAxis domain={[0, 100]} tickFormatter={value => `${value}%`} tickLine={false} axisLine={false} width={44}/><ChartTooltip content={<ChartTooltipContent/>}/><Bar dataKey="conformity" fill="var(--color-conformity)" radius={[4, 4, 0, 0]} maxBarSize={54}/></BarChart></ChartContainer>
}
