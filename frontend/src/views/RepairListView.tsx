import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowUpDown, Download, MapPin, Search } from 'lucide-react'
import {
  EmptyState,
  KpiTile,
  SegmentedControl,
  StatusBadge,
  formatAreaLabel,
} from '../components/ui/Primitives'
import { usePravahStore, type ConcreteZone } from '../store/usePravahStore'
import type { DemoBundle, InspectionQueueItem } from '../types/pravah'

interface RepairListViewProps {
  bundle: DemoBundle
}

const columnHelper = createColumnHelper<InspectionQueueItem>()

const SEVERITY_OPTIONS: { value: 'ALL' | 'CRITICAL' | 'HIGH'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
]

export function RepairListView({ bundle }: RepairListViewProps) {
  const navigate = useNavigate()
  const focusZoneDay = usePravahStore((s) => s.focusZoneDay)

  const [search, setSearch] = useState('')
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH'>('ALL')
  const [zoneFilter, setZoneFilter] = useState<string>('ALL')
  const [sorting, setSorting] = useState<SortingState>([{ id: 'rank', desc: false }])

  const zoneIds = useMemo(
    () => Array.from(new Set(bundle.ranked_inspection_list.map((i) => i.dma_id))).sort(),
    [bundle.ranked_inspection_list]
  )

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

  const columns = useMemo(
    () => [
      columnHelper.accessor('rank', {
        header: 'Rank',
        cell: (info) => (
          <span className="font-mono-num text-xs font-bold text-[#475569]">
            #{info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('dma_id', {
        header: 'Zone & Cycle',
        cell: (info) => {
          const item = info.row.original
          return (
            <div className="min-w-[140px]">
              <span className="font-semibold text-[#0B1F3A]">{item.dma_id}</span>{' '}
              <span className="text-[#475569]">· {item.dma_name}</span>
              <span className="ml-1.5 font-mono-num text-xs text-[#64748B]">D{item.day_index}</span>
            </div>
          )
        },
      }),
      columnHelper.accessor('priority_tier', {
        header: 'Severity',
        cell: (info) => {
          const critical = info.getValue() === 'CRITICAL'
          return (
            <StatusBadge tone={critical ? 'crit' : 'warn'} dot>
              {critical ? 'Critical' : 'High'}
            </StatusBadge>
          )
        },
      }),
      columnHelper.accessor('top1_suspect_area', {
        header: 'Primary Suspect',
        cell: (info) => {
          const item = info.row.original
          return (
            <div className="min-w-[150px]">
              <div className="font-semibold text-[#0B1F3A]">{formatAreaLabel(info.getValue())}</div>
              <div className="font-mono-num text-xs text-[#64748B]">
                Pipe {item.top1_suspect_pipe} · Next: {formatAreaLabel(item.top2_suspect_area).replace(' Sector', '')}
              </div>
            </div>
          )
        },
      }),
      columnHelper.accessor('leak_confidence', {
        header: 'Confidence',
        cell: (info) => {
          const pct = info.getValue() * 100
          return (
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#E2E8F0]">
                <div
                  className="h-full rounded-full bg-[#0369A1]"
                  style={{ width: `${Math.max(10, Math.min(100, pct))}%` }}
                />
              </div>
              <span className="font-mono-num text-xs font-semibold text-[#334155]">
                {pct.toFixed(1)}%
              </span>
            </div>
          )
        },
      }),
      columnHelper.accessor('est_leak_volume_l_day', {
        header: 'Est. Loss',
        cell: (info) => (
          <div className="whitespace-nowrap font-mono-num font-bold text-[#0B1F3A]">
            {Math.round(info.getValue()).toLocaleString()}{' '}
            <span className="text-xs font-normal text-[#64748B]">L/d</span>
          </div>
        ),
      }),
      columnHelper.display({
        id: 'action',
        header: '',
        cell: (info) => {
          const item = info.row.original
          return (
            <div className="text-right">
              <button
                type="button"
                onClick={() => {
                  focusZoneDay(item.dma_id as ConcreteZone, item.day_index)
                  navigate('/map')
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#0369A1] transition-colors hover:border-[#0369A1] hover:bg-[#F0F9FF]"
              >
                <MapPin className="h-3 w-3" />
                Map
              </button>
            </div>
          )
        },
      }),
    ],
    [focusZoneDay, navigate]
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
    const headers = [
      'rank',
      'dma_id',
      'zone_name',
      'day_index',
      'severity',
      'top1_suspect_area',
      'top1_suspect_pipe',
      'est_leak_volume_l_day',
      'confidence_pct',
    ]
    const rows = [
      headers.join(','),
      ...filtered.map((i) =>
        [
          i.rank,
          i.dma_id,
          `"${i.dma_name}"`,
          i.day_index,
          i.priority_tier,
          `"${formatAreaLabel(i.top1_suspect_area)}"`,
          i.top1_suspect_pipe,
          i.est_leak_volume_l_day,
          (i.leak_confidence * 100).toFixed(1),
        ].join(',')
      ),
    ]
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'pravah-inspection-queue.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const resetFilters = () => {
    setSearch('')
    setSeverityFilter('ALL')
    setZoneFilter('ALL')
  }

  return (
    <div className="space-y-5">
      {/* Compact KPI Summary */}
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <KpiTile
          label="Filtered Alerts"
          value={String(filtered.length)}
          unit={`/ ${bundle.ranked_inspection_list.length}`}
          context="Unseen test days 17–21"
        />
        <KpiTile
          label="Critical Severity"
          value={String(criticalCount)}
          context="Immediate acoustic dispatch"
          tone="crit"
        />
        <KpiTile
          label="Combined Daily Loss"
          value={Math.round(totalLossLDay).toLocaleString()}
          unit="L/d"
          context="Integrated over active cycles"
        />
        <KpiTile
          label="30-Day Exposure"
          value={Math.round(totalMonthlyM3).toLocaleString()}
          unit="m³/mo"
          context="If leaks remain unrepaired"
          tone="warn"
        />
      </div>

      {/* Searchable, Sortable Inspection Queue Table */}
      <div className="panel min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search zone, sector, pipe…"
                aria-label="Search inspection queue"
                className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-8.5 pr-3 text-xs text-[#0B1F3A] placeholder:text-[#94A3B8] focus:border-[#0369A1]"
              />
            </div>

            <SegmentedControl
              options={SEVERITY_OPTIONS}
              value={severityFilter}
              onChange={setSeverityFilter}
              ariaLabel="Filter by severity"
            />

            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              aria-label="Filter by DMA zone"
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A]"
            >
              <option value="ALL">All Zones</option>
              {zoneIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] transition-colors hover:border-[#0369A1] hover:text-[#0369A1] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>

        {table.getRowModel().rows.length === 0 ? (
          <EmptyState
            title="No matching inspection incidents"
            description="Adjust your zone, severity, or search filters to view queued leak incidents."
            actionLabel="Clear filters"
            onAction={resetFilters}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((header) => {
                      const sortable = header.column.getCanSort()
                      return (
                        <th
                          key={header.id}
                          scope="col"
                          className="whitespace-nowrap px-4 py-3 sm:px-5"
                        >
                          {sortable ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 font-semibold text-[#64748B] hover:text-[#0B1F3A]"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <ArrowUpDown className="h-3 w-3 opacity-60" />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      )
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-[#F8FAFC]">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3 sm:px-5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
