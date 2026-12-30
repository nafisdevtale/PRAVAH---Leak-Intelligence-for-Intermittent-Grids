import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as echarts from 'echarts'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import {
  AlertTriangle,
  ArrowUpDown,
  Download,
  Droplets,
  Flame,
  MapPin,
  Search,
  Waves,
  Wrench,
} from 'lucide-react'
import type { DemoBundle, InspectionQueueItem } from '../types/pravah'
import { usePravahStore, type ConcreteZone } from '../store/usePravahStore'
import { cn } from '../lib/cn'
import { formatSupplyWindow12h, getSimulationDate } from '../lib/datetime'
import { EChartBox } from '../components/charts/EChartBox'
import {
  AnimatedMetric,
  DropdownSelect,
  EmptyState,
  MotionCard,
  SectionHeader,
  SegmentedControl,
  StatusBadge,
  formatAreaLabel,
} from '../components/ui/Primitives'

const columnHelper = createColumnHelper<InspectionQueueItem>()

const SEVERITY_OPTIONS = [
  { value: 'ALL', label: 'All' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
]

export function RepairListView({ bundle }: { bundle: DemoBundle }) {
  const navigate = useNavigate()
  const { focusZoneDay } = usePravahStore()
  const trainStartIso = bundle.dataset_summary.split_timestamp_bounds.train[0]
  const [search, setSearch] = useState('')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [zoneFilter, setZoneFilter] = useState('ALL')
  const [sorting, setSorting] = useState<SortingState>([{ id: 'rank', desc: false }])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return bundle.ranked_inspection_list.filter((item) => {
      if (severityFilter !== 'ALL' && item.priority_tier !== severityFilter) return false
      if (zoneFilter !== 'ALL' && item.dma_id !== zoneFilter) return false
      if (!q) return true
      return (
        item.dma_id.toLowerCase().includes(q) ||
        item.dma_name.toLowerCase().includes(q) ||
        formatAreaLabel(item.top1_suspect_area).toLowerCase().includes(q) ||
        item.top1_suspect_pipe.toLowerCase().includes(q)
      )
    })
  }, [bundle.ranked_inspection_list, severityFilter, zoneFilter, search])

  const totalLossLDay = filtered.reduce((s, i) => s + i.est_leak_volume_l_day, 0)
  const totalMonthlyM3 = (totalLossLDay * 30) / 1000
  const criticalCount = filtered.filter((i) => i.priority_tier === 'CRITICAL').length

  const lossBarOption: echarts.EChartsOption = useMemo(() => {
    const ordered = [...filtered].reverse()
    return {
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#DCE7F7',
        borderWidth: 1,
        textStyle: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 12 },
        extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
        formatter: (params: unknown) => {
          const arr = params as { dataIndex: number }[]
          const item = ordered[arr[0]?.dataIndex ?? 0]
          if (!item) return ''
          return `<strong>#${item.rank} ${item.dma_id} D${item.day_index} · ${formatAreaLabel(item.top1_suspect_area)}</strong><br/>Loss: ${Math.round(item.est_leak_volume_l_day).toLocaleString()} L/day · ${(item.leak_confidence * 100).toFixed(1)}% conf`
        },
      },
      grid: { top: 8, left: 12, right: 64, bottom: 24, containLabel: true },
      xAxis: {
        type: 'value',
        axisLabel: {
          color: '#788AA4',
          formatter: (v: number) => `${Math.round(v / 1000)}k`,
          fontFamily: 'Inter, sans-serif',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#EEF3FA' } },
      },
      yAxis: {
        type: 'category',
        axisLabel: { color: '#0F1B33', fontSize: 11.5, fontWeight: 600 },
        axisLine: { lineStyle: { color: '#DCE7F7' } },
        axisTick: { show: false },
        data: ordered.map(
          (i) =>
            `#${i.rank} · ${formatAreaLabel(i.top1_suspect_area).replace(' Sector', '')} (${i.dma_name} · D${i.day_index})`
        ),
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          data: ordered.map((i) => ({
            value: Math.round(i.est_leak_volume_l_day),
            itemStyle: {
              color:
                i.priority_tier === 'CRITICAL'
                  ? new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                      { offset: 0, color: '#FF4D6D' },
                      { offset: 1, color: '#E11D48' },
                    ])
                  : new echarts.graphic.LinearGradient(0, 0, 1, 0, [
                      { offset: 0, color: '#FBBF24' },
                      { offset: 1, color: '#F59E0B' },
                    ]),
              borderRadius: [99, 99, 99, 99],
            },
          })),
            label: {
            show: true,
            position: 'right',
            formatter: (p: unknown) => {
              const v = Number((p as { value: number }).value)
              return `${Math.round(v / 1000)} kL/day`
            },
            color: '#425470',
            fontFamily: 'Inter, sans-serif',
            fontSize: 11,
            fontWeight: 700,
          },
        },
      ],
    }
  }, [filtered])

  const openOnMap = (item: InspectionQueueItem) => {
    focusZoneDay(item.dma_id as ConcreteZone, item.day_index)
    navigate('/map')
  }

  const columns = useMemo(
    () => [
      columnHelper.accessor('rank', {
        header: 'Rank',
        cell: (info) => {
          const crit = info.row.original.priority_tier === 'CRITICAL'
          return (
            <span
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-xl font-mono-num text-xs font-extrabold',
                crit ? 'bg-[#FFEDF1] text-[#E11D48]' : 'bg-[#FFF6E6] text-[#C26A00]'
              )}
            >
              #{info.getValue()}
            </span>
          )
        },
      }),
      columnHelper.accessor('dma_id', {
        header: 'District & Date',
        cell: (info) => {
          const r = info.row.original
          const simDate = getSimulationDate(r.day_index, trainStartIso)
          return (
            <div className="whitespace-nowrap">
              <span className="font-mono-num font-extrabold text-[#0F1B33]">{r.dma_id}</span>
              <span className="ml-1.5 text-xs font-medium text-[#647896]">· {r.dma_name}</span>
              <span className="ml-2 rounded-full bg-[#EAF3FF] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#1479FF]">
                Day {r.day_index} · {simDate.monthDay}
              </span>
            </div>
          )
        },
      }),
      columnHelper.accessor('priority_tier', {
        header: 'Priority',
        cell: (info) => {
          const crit = info.getValue() === 'CRITICAL'
          return (
            <StatusBadge tone={crit ? 'crit' : 'warn'} dot>
              {crit ? 'Critical' : 'High'}
            </StatusBadge>
          )
        },
      }),
      columnHelper.accessor('top1_suspect_area', {
        header: 'Pinpointed Street Sector',
        cell: (info) => {
          const r = info.row.original
          return (
            <div>
              <div className="font-bold text-[#0F1B33]">{formatAreaLabel(r.top1_suspect_area)}</div>
              <div className="font-mono-num text-[11px] text-[#788AA4]">
                Pipe {r.top1_suspect_pipe} · #2 {formatAreaLabel(r.top2_suspect_area)}
              </div>
            </div>
          )
        },
      }),
      columnHelper.accessor('leak_confidence', {
        header: 'Confidence',
        cell: (info) => {
          const pct = info.getValue() * 100
          const crit = info.row.original.priority_tier === 'CRITICAL'
          return (
            <div className="flex items-center gap-2.5">
              <div className="h-2 w-16 overflow-hidden rounded-full bg-[#E5EFFB]">
                <div
                  className={cn(
                    'h-full rounded-full',
                    crit
                      ? 'bg-gradient-to-r from-[#FF4D6D] to-[#E11D48]'
                      : 'bg-gradient-to-r from-[#00B8F4] to-[#1479FF]'
                  )}
                  style={{ width: `${Math.min(100, Math.round(pct))}%` }}
                />
              </div>
              <span className="font-mono-num text-xs font-bold text-[#0F1B33]">
                {pct.toFixed(1)}%
              </span>
            </div>
          )
        },
      }),
      columnHelper.accessor('est_leak_volume_l_day', {
        header: 'Est. Daily Loss',
        cell: (info) => (
          <div className="whitespace-nowrap font-mono-num text-sm font-bold text-[#0F1B33]">
            {Math.round(info.getValue()).toLocaleString()}{' '}
            <span className="text-[11px] font-medium text-[#788AA4]">L/day</span>
          </div>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: '',
        cell: (info) => (
          <button
            type="button"
            onClick={() => openOnMap(info.row.original)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF3FF] px-3 py-1.5 text-xs font-bold text-[#1479FF] transition-colors hover:bg-[#1479FF] hover:text-white"
          >
            <MapPin className="h-3.5 w-3.5" />
            Locate
          </button>
        ),
      }),
    ],
    []
  )

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  const handleExportCsv = () => {
    const header = [
      'Rank',
      'DMA',
      'Zone',
      'Day',
      'Date',
      'SupplyWindow',
      'Priority',
      'Top1Area',
      'Top1Pipe',
      'Top2Area',
      'ConfidencePct',
      'EstLossLDay',
      'EstLossLHr',
    ]
    const rows = filtered.map((r) => {
      const dmaMeta = bundle.dma_zones[r.dma_id]
      const simDate = getSimulationDate(r.day_index, trainStartIso)
      const windowStr = dmaMeta
        ? formatSupplyWindow12h(dmaMeta.nominal_start_min, dmaMeta.nominal_duration_min)
        : ''
      return [
        r.rank,
        r.dma_id,
        r.dma_name,
        r.day_index,
        simDate.fullDate,
        windowStr,
        r.priority_tier,
        formatAreaLabel(r.top1_suspect_area),
        r.top1_suspect_pipe,
        formatAreaLabel(r.top2_suspect_area),
        (r.leak_confidence * 100).toFixed(1),
        Math.round(r.est_leak_volume_l_day),
        Math.round(r.est_leak_rate_lph),
      ]
    })
    const csv = [header, ...rows]
      .map((line) => line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'pravah-repair-queue.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Crew Dispatch"
        title="Where to Send Repair Crews First"
        description="Every confirmed leak is ranked from biggest daily water loss downward so crews know where to check first."
      />

      {/* 4 Vibrant Icon-Badged KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MotionCard delay={0.02} className="aqua-card-hover flex items-center gap-3.5 p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FF] text-[#1479FF]">
            <Wrench className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#647896]">Total Leaks Found</div>
            <div className="font-mono-num text-2xl font-extrabold text-[#0F1B33]">
              <AnimatedMetric value={filtered.length} />
              <span className="ml-1 text-xs font-semibold text-[#788AA4]">
                / {bundle.ranked_inspection_list.length}
              </span>
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.05} className="aqua-card-hover flex items-center gap-3.5 p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFEDF1] text-[#E11D48]">
            <Flame className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#647896]">Critical Priority</div>
            <div className="font-mono-num text-2xl font-extrabold text-[#E11D48]">
              <AnimatedMetric value={criticalCount} />
              <span className="ml-1 text-xs font-semibold text-[#788AA4]">immediate</span>
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.08} className="aqua-card-hover flex items-center gap-3.5 p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E8FBF3] text-[#059669]">
            <Droplets className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#647896]">Combined Daily Loss</div>
            <div className="font-mono-num text-2xl font-extrabold tracking-tight text-[#0F1B33]">
              <AnimatedMetric value={totalLossLDay} locale />
              <span className="ml-1 text-xs font-semibold text-[#788AA4]">L/day</span>
            </div>
          </div>
        </MotionCard>

        <MotionCard delay={0.11} className="aqua-card-hover flex items-center gap-3.5 p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF6E6] text-[#D97706]">
            <Waves className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#647896]">30-Day Exposure</div>
            <div className="font-mono-num text-2xl font-extrabold text-[#D97706]">
              <AnimatedMetric value={totalMonthlyM3} locale />
              <span className="ml-1 text-xs font-semibold text-[#788AA4]">m³/mo</span>
            </div>
          </div>
        </MotionCard>
      </div>

      {/* Capsule Water-Loss Bar Chart (Desktop / Tablet) */}
      {filtered.length > 0 && (
        <div className="aqua-card hidden p-5 md:block">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
                Daily Water Lost per Leak (Liters / Day)
              </h2>
              <p className="text-xs text-[#647896]">
                Red = Send crew immediately · Amber = Check within 24 hours
              </p>
            </div>
          </div>
          <EChartBox option={lossBarOption} height={Math.max(185, filtered.length * 30 + 38)} />
        </div>
      )}

      {/* Main Queue Container */}
      <div data-tour-target="repair-top-list" className="aqua-card overflow-hidden">
        {/* Embedded Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EEF8] bg-[#FAFDFE] px-4 py-3.5 sm:px-5">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1 sm:max-w-[260px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#1479FF]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search district, sector, pipe..."
                aria-label="Search inspection queue"
                className="w-full rounded-full border border-[#DCE7F7] bg-white py-2 pl-9 pr-3.5 text-xs font-medium text-[#0F1B33] placeholder:text-[#788AA4] focus:border-[#1479FF] focus:outline-none"
              />
            </div>

            <SegmentedControl
              options={SEVERITY_OPTIONS}
              value={severityFilter}
              onChange={setSeverityFilter}
              ariaLabel="Filter by severity tier"
              layoutGroup="repairs-severity-pill"
              size="sm"
            />

            <DropdownSelect
              ariaLabel="Filter by neighborhood"
              value={zoneFilter}
              onValueChange={setZoneFilter}
              options={[
                { value: 'ALL', label: 'All Neighborhoods' },
                ...Object.values(bundle.dma_zones)
                  .sort((a, b) => a.dma_id.localeCompare(b.dma_id))
                  .map((d) => ({ value: d.dma_id, label: `${d.name} (${d.dma_id})` })),
              ]}
              className="h-8 bg-white"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1479FF] px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#005CE6] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>

        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<AlertTriangle className="h-5 w-5" />}
              title="No matching leak alerts"
              description="Adjust your search query, district filter, or severity tier to see incidents."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSearch('')
                    setSeverityFilter('ALL')
                    setZoneFilter('ALL')
                  }}
                  className="rounded-full bg-[#1479FF] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#005CE6]"
                >
                  Clear Filters
                </button>
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile Purpose-Built Dispatch Cards (<md) */}
            <div className="divide-y divide-[#EDF3FA] md:hidden">
              {filtered.map((item) => {
                const crit = item.priority_tier === 'CRITICAL'
                const pct = item.leak_confidence * 100
                return (
                  <div key={`${item.dma_id}-${item.day_index}`} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'inline-flex h-7 w-7 items-center justify-center rounded-xl font-mono-num text-xs font-extrabold',
                              crit ? 'bg-[#FFEDF1] text-[#E11D48]' : 'bg-[#FFF6E6] text-[#C26A00]'
                            )}
                          >
                            #{item.rank}
                          </span>
                          <StatusBadge tone={crit ? 'crit' : 'warn'} dot>
                            {crit ? 'Critical' : 'High'}
                          </StatusBadge>
                          <span className="font-mono-num text-xs font-bold text-[#425470]">
                            {item.dma_id} · {getSimulationDate(item.day_index, trainStartIso).compactLabel}
                          </span>
                        </div>
                        <div className="mt-2 text-sm font-extrabold text-[#0F1B33]">
                          {formatAreaLabel(item.top1_suspect_area)}
                        </div>
                        <div className="font-mono-num text-xs text-[#647896]">
                          Pipe {item.top1_suspect_pipe} · {item.dma_name}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono-num text-base font-extrabold text-[#0F1B33]">
                          {Math.round(item.est_leak_volume_l_day).toLocaleString()}
                        </div>
                        <div className="text-[11px] font-semibold text-[#788AA4]">L / day</div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-[#647896]">Confidence</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#E5EFFB]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#00B8F4] to-[#1479FF]"
                          style={{ width: `${Math.round(pct)}%` }}
                        />
                      </div>
                      <span className="font-mono-num text-xs font-bold text-[#0F1B33]">
                        {pct.toFixed(1)}%
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openOnMap(item)}
                      className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#1479FF] to-[#009DFF] py-2 text-xs font-extrabold text-white shadow-xs"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Locate on Water Map
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Desktop & Tablet Sortable Table (md+) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr
                      key={hg.id}
                      className="border-b border-[#E6EEF8] bg-[#F6FAFF] text-[11px] font-extrabold uppercase tracking-wider text-[#647896]"
                    >
                      {hg.headers.map((header) => (
                        <th key={header.id} className="whitespace-nowrap px-4 py-3.5">
                          {header.isPlaceholder ? null : header.column.getCanSort() ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-[#1479FF]"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <ArrowUpDown className="h-3 w-3 opacity-60" />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-[#EDF3FA]">
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="transition-colors hover:bg-[#F5F9FF]">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3.5 align-middle">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
