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
import {
  AlertOctagon,
  ArrowUpDown,
  Download,
  Droplets,
  MapPin,
  Search,
  Wrench,
} from 'lucide-react'
import { TermHint } from '../components/ui/Primitives'
import { usePravahStore } from '../store/usePravahStore'
import type { DemoBundle, InspectionQueueItem } from '../types/pravah'

interface DispatchQueueViewProps {
  bundle: DemoBundle
}

const columnHelper = createColumnHelper<InspectionQueueItem>()

export function DispatchQueueView({ bundle }: DispatchQueueViewProps) {
  const navigate = useNavigate()
  const { dmaScope, focusCycle } = usePravahStore()

  const [search, setSearch] = useState('')
  const [tierFilter, setTierFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH'>('ALL')
  const [sorting, setSorting] = useState<SortingState>([{ id: 'rank', desc: false }])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return bundle.ranked_inspection_list.filter((item) => {
      if (dmaScope !== 'ALL' && item.dma_id !== dmaScope) return false
      if (tierFilter !== 'ALL' && item.priority_tier !== tierFilter) return false
      if (!q) return true
      return (
        item.dma_id.toLowerCase().includes(q) ||
        item.dma_name.toLowerCase().includes(q) ||
        item.top1_suspect_area.toLowerCase().includes(q) ||
        item.top2_suspect_area.toLowerCase().includes(q) ||
        item.top1_suspect_pipe.toLowerCase().includes(q)
      )
    })
  }, [bundle.ranked_inspection_list, dmaScope, tierFilter, search])

  const totalLossLDay = filteredItems.reduce((s, i) => s + i.est_leak_volume_l_day, 0)
  const totalMonthlyM3 = (totalLossLDay * 30) / 1000
  const criticalCount = filteredItems.filter((i) => i.priority_tier === 'CRITICAL').length

  const columns = useMemo(
    () => [
      columnHelper.accessor('rank', {
        header: 'Rank',
        cell: (info) => (
          <span className="font-mono-num text-sm font-bold text-[#F8FAFC]">#{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('priority_tier', {
        header: 'Severity',
        cell: (info) => {
          const item = info.row.original
          const isCritical = item.priority_tier === 'CRITICAL'
          return (
            <div>
              <span
                className={`inline-flex rounded-md border px-2.5 py-0.5 font-mono-num text-xs font-semibold ${
                  isCritical
                    ? 'border-[#F43F5E]/50 bg-[#F43F5E]/15 text-[#F43F5E]'
                    : 'border-[#FBBF24]/45 bg-[#FBBF24]/15 text-[#FBBF24]'
                }`}
              >
                {item.priority_tier}
              </span>
              <div className="mt-1 font-mono-num text-xs text-[#A3B1C6]">
                Score {item.severity_score.toFixed(1)}
              </div>
            </div>
          )
        },
      }),
      columnHelper.accessor('dma_id', {
        header: 'Zone & Day',
        cell: (info) => {
          const item = info.row.original
          return (
            <div>
              <div className="font-semibold text-[#F8FAFC]">
                {item.dma_id} · Day {item.day_index}
              </div>
              <div className="text-xs text-[#A3B1C6]">{item.dma_name}</div>
            </div>
          )
        },
      }),
      columnHelper.accessor('top1_suspect_area', {
        header: 'Top-1 Suspect Sector',
        cell: (info) => {
          const item = info.row.original
          return (
            <div>
              <div className="font-mono-num font-semibold text-[#F43F5E]">
                {item.top1_suspect_area}
              </div>
              <div className="font-mono-num text-xs text-[#A3B1C6]">
                {item.top1_suspect_pipe} · cos {item.top1_area_cosine.toFixed(3)}
              </div>
            </div>
          )
        },
      }),
      columnHelper.accessor('top2_suspect_area', {
        header: 'Top-2 Backup Sector',
        cell: (info) => {
          const item = info.row.original
          return (
            <div>
              <div className="font-mono-num font-medium text-[#FBBF24]">
                {item.top2_suspect_area}
              </div>
              <div className="font-mono-num text-xs text-[#A3B1C6]">
                cos {item.top2_area_cosine.toFixed(3)}
              </div>
            </div>
          )
        },
      }),
      columnHelper.accessor('est_leak_volume_l_day', {
        header: 'Est. Water Loss',
        cell: (info) => {
          const item = info.row.original
          return (
            <div className="text-right">
              <div className="font-mono-num text-sm font-bold text-[#F8FAFC]">
                {Math.round(item.est_leak_volume_l_day).toLocaleString()} L/d
              </div>
              <div className="font-mono-num text-xs text-[#A3B1C6]">
                {Math.round(item.est_leak_rate_lph).toLocaleString()} L/hr ·{' '}
                {item.est_nrw_percent.toFixed(1)}% NRW
              </div>
            </div>
          )
        },
      }),
      columnHelper.accessor('leak_confidence', {
        header: 'Confidence',
        cell: (info) => {
          const val = info.getValue()
          return (
            <div className="flex items-center gap-2.5">
              <div className="h-2 w-20 overflow-hidden rounded-full bg-[#090C12]">
                <div
                  className={`h-full rounded-full ${
                    val >= 0.86 ? 'bg-[#F43F5E]' : 'bg-[#22D3EE]'
                  }`}
                  style={{ width: `${Math.round(val * 100)}%` }}
                />
              </div>
              <span className="font-mono-num text-[13px] font-semibold text-[#F8FAFC]">
                {(val * 100).toFixed(1)}%
              </span>
            </div>
          )
        },
      }),
      columnHelper.display({
        id: 'actions',
        header: '',
        cell: (info) => {
          const item = info.row.original
          return (
            <div className="text-right">
              <button
                type="button"
                onClick={() => {
                  focusCycle(item.dma_id as 'DMA-1' | 'DMA-2' | 'DMA-3', item.day_index)
                  navigate('/map')
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#22D3EE]/40 bg-[#22D3EE]/12 px-3 py-1.5 text-xs font-semibold text-[#22D3EE] transition hover:bg-[#22D3EE] hover:text-[#090C12]"
              >
                <MapPin className="h-3.5 w-3.5" />
                Locate on Map
              </button>
            </div>
          )
        },
      }),
    ],
    [focusCycle, navigate]
  )

  const table = useReactTable({
    data: filteredItems,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  const handleExportCsv = () => {
    const headers = [
      'rank',
      'priority_tier',
      'severity_score',
      'dma_id',
      'dma_name',
      'day_index',
      'top1_suspect_area',
      'top1_suspect_pipe',
      'top1_area_cosine',
      'top2_suspect_area',
      'est_leak_volume_l_day',
      'est_leak_rate_lph',
      'est_nrw_percent',
      'leak_confidence',
      'recommended_action',
    ]
    const csvRows = [
      headers.join(','),
      ...filteredItems.map((i) =>
        [
          i.rank,
          i.priority_tier,
          i.severity_score,
          i.dma_id,
          `"${i.dma_name}"`,
          i.day_index,
          i.top1_suspect_area,
          i.top1_suspect_pipe,
          i.top1_area_cosine,
          i.top2_suspect_area,
          i.est_leak_volume_l_day,
          i.est_leak_rate_lph,
          i.est_nrw_percent,
          i.leak_confidence,
          `"${i.recommended_action.replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ]
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pravah-dispatch-queue-${dmaScope.toLowerCase()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="flex items-center justify-between text-[13px] text-[#A3B1C6]">
            <span>Active Leak Alerts</span>
            <Wrench className="h-4 w-4 text-[#22D3EE]" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#F8FAFC]">
            {filteredItems.length}
          </div>
          <p className="mt-1 text-xs text-[#A3B1C6]">Filtered across unseen Test Days 17–21</p>
        </div>

        <div className="rounded-2xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 p-5">
          <div className="flex items-center justify-between text-[13px] text-rose-200">
            <span>Critical Priority</span>
            <AlertOctagon className="h-4 w-4 text-[#F43F5E]" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#F8FAFC]">
            {criticalCount}
          </div>
          <p className="mt-1 text-xs text-rose-200/80">Immediate acoustic crew dispatch</p>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="flex items-center justify-between text-[13px] text-[#A3B1C6]">
            <span>Estimated Daily Loss</span>
            <Droplets className="h-4 w-4 text-[#22D3EE]" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#22D3EE]">
            {Math.round(totalLossLDay).toLocaleString()}{' '}
            <span className="text-sm font-normal text-[#A3B1C6]">L/day</span>
          </div>
          <p className="mt-1 text-xs text-[#A3B1C6]">Integrated across active supply windows</p>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="text-[13px] text-[#A3B1C6]">
            Projected 30-Day <TermHint term="NRW" /> Exposure
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#FBBF24]">
            {Math.round(totalMonthlyM3).toLocaleString()}{' '}
            <span className="text-sm font-normal text-[#A3B1C6]">m³/mo</span>
          </div>
          <p className="mt-1 text-xs text-[#A3B1C6]">If leaks remain unrepaired for 30 days</p>
        </div>
      </div>

      {/* Filter Bar + Sortable TanStack Table */}
      <div className="overflow-hidden rounded-2xl border border-white/8 bg-[#101522]">
        <div className="flex flex-col gap-3 border-b border-white/8 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3B1C6]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search zone, sector, or pipe..."
                className="w-full rounded-xl border border-white/10 bg-[#090C12] py-2 pl-9 pr-3 text-[13px] text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#22D3EE] focus:outline-none"
              />
            </div>

            <div className="flex rounded-xl border border-white/10 bg-[#090C12] p-0.5 text-xs font-semibold">
              {(['ALL', 'CRITICAL', 'HIGH'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    tierFilter === tier
                      ? 'bg-[#171E30] text-[#F8FAFC]'
                      : 'text-[#A3B1C6] hover:text-white'
                  }`}
                >
                  {tier === 'ALL' ? 'All Tiers' : tier}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-white/12 bg-[#171E30] px-3.5 py-2 text-[13px] font-medium text-[#F8FAFC] transition hover:border-[#22D3EE]/60 hover:text-[#22D3EE]"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#090C12]/75 text-xs uppercase tracking-wider text-[#A3B1C6]">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => {
                    const canSort = header.column.getCanSort()
                    return (
                      <th
                        key={header.id}
                        onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                        className={`px-5 py-3.5 ${canSort ? 'cursor-pointer select-none hover:text-white' : ''}`}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {canSort && <ArrowUpDown className="h-3.5 w-3.5 opacity-60" />}
                        </div>
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-white/8">
              {table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-5 py-10 text-center text-[#A3B1C6]">
                    No leak incidents match the current filter.
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="transition hover:bg-[#171E30]/75">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-5 py-3.5 align-middle">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
