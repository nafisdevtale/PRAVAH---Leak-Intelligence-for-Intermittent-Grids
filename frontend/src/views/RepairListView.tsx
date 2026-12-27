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
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowUpDown,
  Bell,
  CalendarClock,
  Download,
  Droplets,
  Search,
} from 'lucide-react'
import {
  AnimatedNumber,
  SegmentedPills,
  StatusBadge,
  formatAreaLabel,
} from '../components/ui/Primitives'
import { usePravahStore, type ConcreteZone } from '../store/usePravahStore'
import type { DemoBundle, InspectionQueueItem } from '../types/pravah'

interface RepairListViewProps {
  bundle: DemoBundle
}

const columnHelper = createColumnHelper<InspectionQueueItem>()

const PRIORITY_OPTIONS: { value: 'ALL' | 'CRITICAL' | 'HIGH'; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'CRITICAL', label: 'Urgent' },
  { value: 'HIGH', label: 'High' },
]

function rankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-rose-500/12 text-rose-700 ring-1 ring-rose-500/25'
  if (rank <= 4) return 'bg-amber-500/12 text-amber-800 ring-1 ring-amber-500/25'
  return 'bg-sky-500/12 text-[#0369A1] ring-1 ring-sky-500/25'
}

export function RepairListView({ bundle }: RepairListViewProps) {
  const navigate = useNavigate()
  const focusZoneDay = usePravahStore((s) => s.focusZoneDay)

  const [search, setSearch] = useState('')
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH'>('ALL')
  const [zoneFilter, setZoneFilter] = useState<string>('ALL')
  const [sorting, setSorting] = useState<SortingState>([{ id: 'rank', desc: false }])

  const zoneIds = useMemo(
    () => Array.from(new Set(bundle.ranked_inspection_list.map((i) => i.dma_id))).sort(),
    [bundle.ranked_inspection_list]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return bundle.ranked_inspection_list.filter((item) => {
      if (priorityFilter !== 'ALL' && item.priority_tier !== priorityFilter) return false
      if (zoneFilter !== 'ALL' && item.dma_id !== zoneFilter) return false
      if (!q) return true
      return (
        item.dma_id.toLowerCase().includes(q) ||
        item.dma_name.toLowerCase().includes(q) ||
        formatAreaLabel(item.top1_suspect_area).toLowerCase().includes(q) ||
        item.top1_suspect_pipe.toLowerCase().includes(q)
      )
    })
  }, [bundle.ranked_inspection_list, priorityFilter, zoneFilter, search])

  const totalLossLDay = filtered.reduce((s, i) => s + i.est_leak_volume_l_day, 0)
  const totalMonthlyM3 = (totalLossLDay * 30) / 1000
  const urgentCount = filtered.filter((i) => i.priority_tier === 'CRITICAL').length

  const columns = useMemo(
    () => [
      columnHelper.accessor('rank', {
        header: 'Rank',
        cell: (info) => {
          const r = info.getValue()
          return (
            <span
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-mono-num text-xs font-bold ${rankBadgeClass(r)}`}
            >
              #{r}
            </span>
          )
        },
      }),
      columnHelper.accessor('dma_id', {
        header: 'Zone & Day',
        cell: (info) => {
          const item = info.row.original
          return (
            <span className="font-semibold text-slate-900">
              {item.dma_id} · {item.dma_name}{' '}
              <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono-num text-xs font-semibold text-slate-600">
                D{item.day_index}
              </span>
            </span>
          )
        },
      }),
      columnHelper.accessor('priority_tier', {
        header: 'Priority',
        cell: (info) => {
          const urgent = info.getValue() === 'CRITICAL'
          return (
            <StatusBadge tone={urgent ? 'alert' : 'caution'} dot>
              {urgent ? 'Urgent' : 'High'}
            </StatusBadge>
          )
        },
      }),
      columnHelper.accessor('top1_suspect_area', {
        header: 'Check First',
        cell: (info) => (
          <span className="font-semibold text-slate-900">{formatAreaLabel(info.getValue())}</span>
        ),
      }),
      columnHelper.accessor('leak_confidence', {
        header: 'Confidence',
        cell: (info) => {
          const pct = info.getValue() * 100
          return (
            <div className="flex items-center gap-2.5">
              <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0369A1] to-[#0EA5E9]"
                  style={{ width: `${Math.max(10, Math.min(100, pct))}%` }}
                />
              </div>
              <span className="font-mono-num text-xs font-semibold text-slate-600">
                {pct.toFixed(1)}%
              </span>
            </div>
          )
        },
      }),
      columnHelper.accessor('est_leak_volume_l_day', {
        header: 'Est. Loss / Day',
        cell: (info) => (
          <span className="font-mono-num font-bold text-[#0C2340]">
            {Math.round(info.getValue()).toLocaleString()}{' '}
            <span className="text-xs font-normal text-slate-500">L/d</span>
          </span>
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
                className="inline-flex items-center rounded-full bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-[#0369A1] transition hover:bg-[#0C2340] hover:text-white"
              >
                Show on Map →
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
      'priority',
      'check_first_area',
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
          i.priority_tier === 'CRITICAL' ? 'Urgent' : 'High',
          `"${formatAreaLabel(i.top1_suspect_area)}"`,
          i.est_leak_volume_l_day,
          (i.leak_confidence * 100).toFixed(1),
        ].join(',')
      ),
    ]
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'pravah-repairs.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      {/* 4 Crisp KPI Summary Tiles with Tinted Icon Chips */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Active Alerts',
            value: filtered.length,
            suffix: '',
            icon: Bell,
            chipCls: 'bg-sky-500/10 text-[#0369A1]',
            valCls: 'text-[#0C2340]',
          },
          {
            label: 'Urgent Priority',
            value: urgentCount,
            suffix: '',
            icon: AlertTriangle,
            chipCls: 'bg-rose-500/10 text-rose-600',
            valCls: 'text-rose-700',
          },
          {
            label: 'Daily Water Loss',
            value: totalLossLDay,
            suffix: ' L/d',
            icon: Droplets,
            chipCls: 'bg-amber-500/10 text-amber-700',
            valCls: 'text-[#0C2340]',
          },
          {
            label: '30-Day Exposure',
            value: totalMonthlyM3,
            suffix: ' m³/mo',
            icon: CalendarClock,
            chipCls: 'bg-emerald-500/10 text-emerald-700',
            valCls: 'text-[#0C2340]',
          },
        ].map((tile, i) => {
          const Icon = tile.icon
          return (
            <motion.div
              key={tile.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, duration: 0.28 }}
              className="bento-card bento-card-interactive flex items-center gap-4 p-5"
            >
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tile.chipCls}`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <div className="text-xs font-medium text-slate-500">{tile.label}</div>
                <div className={`mt-0.5 text-2xl font-bold ${tile.valCls}`}>
                  <AnimatedNumber value={tile.value} locale suffix={tile.suffix} />
                </div>
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* Field Dispatch Table Card */}
      <div className="bento-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-60">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search zone or sector…"
                className="w-full rounded-full border border-slate-200 bg-slate-50/70 py-1.5 pl-10 pr-4 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-[#0369A1] focus:bg-white focus:outline-none"
              />
            </div>

            <SegmentedPills
              options={PRIORITY_OPTIONS}
              value={priorityFilter}
              onChange={setPriorityFilter}
              layoutId="repairs-priority-pill"
            />

            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              aria-label="Filter by zone"
              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-sky-400 focus:border-[#0369A1] focus:outline-none"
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
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-sky-400 hover:text-[#0369A1]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => {
                    const sortable = header.column.getCanSort()
                    return (
                      <th
                        key={header.id}
                        onClick={sortable ? header.column.getToggleSortingHandler() : undefined}
                        className={`px-6 py-3.5 ${
                          sortable ? 'cursor-pointer select-none hover:text-[#0C2340]' : ''
                        }`}
                      >
                        <div className="inline-flex items-center gap-1">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sortable && <ArrowUpDown className="h-3 w-3 opacity-50" />}
                        </div>
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-6 py-10 text-center text-slate-400">
                    No repairs match this filter.
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="transition hover:bg-slate-50/80">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-6 py-3.5">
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
