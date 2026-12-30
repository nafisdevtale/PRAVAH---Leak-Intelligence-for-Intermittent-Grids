import { useEffect, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Compass,
  Gauge,
  LayoutDashboard,
  Map as MapIcon,
  Search,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react'
import type { DemoBundle } from '../types/pravah'
import { usePravahStore, type ConcreteZone } from '../store/usePravahStore'
import { formatSupplyWindow12h, getSimulationDate } from '../lib/datetime'
import { formatAreaLabel } from './ui/Primitives'

interface SearchAction {
  id: string
  group: 'Quick Demos' | 'Urgent Leaks' | 'Neighborhoods' | 'Pages'
  title: string
  subtitle: string
  keywords: string
  icon: typeof Search
  tone: 'water' | 'crit' | 'ok' | 'neutral'
  run: () => void
}

export function CommandSearch({
  open,
  onOpenChange,
  bundle,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  bundle: DemoBundle
}) {
  const navigate = useNavigate()
  const { focusZoneDay, setActiveZone, startDemo } = usePravahStore()
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const actions = useMemo<SearchAction[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      fn()
      onOpenChange(false)
    }

    const list: SearchAction[] = [
      {
        id: 'guided-tour',
        group: 'Quick Demos',
        title: 'Take the 1-Minute Interactive Tour',
        subtitle: 'Guided spotlight walkthrough showing how PRAVAH catches real leaks',
        keywords: 'demo tour walkthrough guide help start',
        icon: Compass,
        tone: 'water',
        run: closeAnd(() => startDemo(0)),
      },
      {
        id: 'false-alarm',
        group: 'Quick Demos',
        title: 'Watch a Normal Morning Refill (False Alarm Avoided)',
        subtitle: 'North Old Town · Day 20 · Jan 20 — tanks refill normally, no crew needed',
        keywords: 'false alarm mnf clean normal surge tank fill day 20 jan 20 north old town',
        icon: ShieldCheck,
        tone: 'ok',
        run: closeAnd(() => {
          focusZoneDay('DMA-1', 20)
          navigate('/map')
        }),
      },
      {
        id: 'active-leak',
        group: 'Quick Demos',
        title: 'See Biggest Confirmed Leak (Central Market · Day 18 · Jan 18)',
        subtitle: '60,847 liters lost per day pinpointed to East Sector',
        keywords: 'active leak confirmed east sector central market day 18 jan 18 pinpoint',
        icon: AlertTriangle,
        tone: 'crit',
        run: closeAnd(() => {
          focusZoneDay('DMA-2', 18)
          navigate('/map')
        }),
      },
      {
        id: 'pg-overview',
        group: 'Pages',
        title: 'Home — City Water Overview',
        subtitle: 'Health summary across all neighborhoods',
        keywords: 'home overview summary dashboard',
        icon: LayoutDashboard,
        tone: 'neutral',
        run: closeAnd(() => navigate('/')),
      },
      {
        id: 'pg-map',
        group: 'Pages',
        title: 'Live Water Map',
        subtitle: 'Replay morning supply and inspect pipes',
        keywords: 'map network pipes sensors replay flow',
        icon: MapIcon,
        tone: 'neutral',
        run: closeAnd(() => navigate('/map')),
      },
      {
        id: 'pg-repairs',
        group: 'Pages',
        title: 'Crew Fix List',
        subtitle: 'Ranked leak alerts sorted by water lost',
        keywords: 'repairs fix queue dispatch crew csv leaks',
        icon: Wrench,
        tone: 'neutral',
        run: closeAnd(() => navigate('/repairs')),
      },
      {
        id: 'pg-pressure',
        group: 'Pages',
        title: 'Save Water with Pressure',
        subtitle: 'Lower valve pressure gently while keeping taps safe',
        keywords: 'pressure prv valve save water slider',
        icon: Gauge,
        tone: 'neutral',
        run: closeAnd(() => navigate('/pressure')),
      },
      {
        id: 'pg-accuracy',
        group: 'Pages',
        title: 'Proof & Results',
        subtitle: 'See how accurate PRAVAH is on unseen test days',
        keywords: 'accuracy benchmark proof results',
        icon: BarChart3,
        tone: 'neutral',
        run: closeAnd(() => navigate('/accuracy')),
      },
      {
        id: 'pg-tests',
        group: 'Pages',
        title: 'Sensor Check',
        subtitle: 'Reliability under noisy or offline sensors',
        keywords: 'sensor noise dropout stress tests',
        icon: Activity,
        tone: 'neutral',
        run: closeAnd(() => navigate('/tests')),
      },
    ]

    const trainStartIso = bundle.dataset_summary.split_timestamp_bounds.train[0]
    const dmas = Object.values(bundle.dma_zones).sort((a, b) => a.dma_id.localeCompare(b.dma_id))
    for (const dma of dmas) {
      const supplyWindow = formatSupplyWindow12h(dma.nominal_start_min, dma.nominal_duration_min)
      list.push({
        id: `dma-${dma.dma_id}`,
        group: 'Neighborhoods',
        title: `${dma.name} (${dma.dma_id})`,
        subtitle: `${dma.num_households} homes · Morning supply ${supplyWindow}`,
        keywords: `${dma.dma_id} ${dma.name} neighborhood district`,
        icon: MapIcon,
        tone: 'water',
        run: closeAnd(() => {
          setActiveZone(dma.dma_id as ConcreteZone)
          navigate('/map')
        }),
      })
    }

    for (const item of bundle.ranked_inspection_list.slice(0, 5)) {
      const area = formatAreaLabel(item.top1_suspect_area)
      const simDate = getSimulationDate(item.day_index, trainStartIso)
      list.push({
        id: `leak-${item.dma_id}-${item.day_index}`,
        group: 'Urgent Leaks',
        title: `#${item.rank} ${area} — ${item.dma_name}`,
        subtitle: `${Math.round(item.est_leak_volume_l_day).toLocaleString()} L/day · ${simDate.compactLabel}`,
        keywords: `${item.dma_id} ${item.dma_name} ${area} day ${item.day_index}`,
        icon: AlertTriangle,
        tone: item.priority_tier === 'CRITICAL' ? 'crit' : 'neutral',
        run: closeAnd(() => {
          focusZoneDay(item.dma_id as ConcreteZone, item.day_index)
          navigate('/map')
        }),
      })
    }

    return list
  }, [bundle, focusZoneDay, navigate, onOpenChange, setActiveZone, startDemo])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return actions
    return actions.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q)
    )
  }, [actions, query])

  const groups: SearchAction['group'][] = ['Quick Demos', 'Urgent Leaks', 'Neighborhoods', 'Pages']

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0F1B33]/35 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-[12%] z-50 w-[min(92vw,540px)] -translate-x-1/2 overflow-hidden rounded-3xl border border-[#DCE7F7] bg-white shadow-2xl focus:outline-none">
          <Dialog.Title className="sr-only">Quick Search</Dialog.Title>
          <Dialog.Description className="sr-only">
            Jump to a neighborhood, leak alert, or tool.
          </Dialog.Description>

          <div className="flex items-center gap-3 border-b border-[#E6EEF8] px-4 py-3.5">
            <Search className="h-4.5 w-4.5 shrink-0 text-[#1479FF]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search neighborhood, leak, or page..."
              className="w-full bg-transparent text-sm font-medium text-[#0F1B33] placeholder:text-[#788AA4] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-full p-1 text-[#788AA4] hover:bg-[#EEF4FC] hover:text-[#0F1B33]"
              aria-label="Close search"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto p-3">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#647896]">
                Nothing matched “{query}”. Try “Central Market”, “East”, or “Pressure”.
              </div>
            ) : (
              <div className="space-y-4">
                {groups.map((grp) => {
                  const items = filtered.filter((a) => a.group === grp)
                  if (items.length === 0) return null
                  return (
                    <div key={grp}>
                      <div className="px-2.5 pb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#788AA4]">
                        {grp}
                      </div>
                      <div className="space-y-1">
                        {items.map((item) => {
                          const Icon = item.icon
                          const iconClass =
                            item.tone === 'crit'
                              ? 'bg-[#FFEDF1] text-[#E11D48]'
                              : item.tone === 'ok'
                                ? 'bg-[#E8FBF3] text-[#059669]'
                                : item.tone === 'water'
                                  ? 'bg-[#EAF3FF] text-[#1479FF]'
                                  : 'bg-[#F2F6FC] text-[#425470]'
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={item.run}
                              className="group flex w-full items-center justify-between gap-3 rounded-2xl px-2.5 py-2.5 text-left transition-colors hover:bg-[#F2F7FF]"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconClass}`}
                                >
                                  <Icon className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-[13px] font-bold text-[#0F1B33]">
                                    {item.title}
                                  </div>
                                  <div className="truncate text-[11.5px] text-[#647896]">
                                    {item.subtitle}
                                  </div>
                                </div>
                              </div>
                              <ArrowRight className="h-4 w-4 shrink-0 text-[#9AB0CC] transition-transform group-hover:translate-x-0.5 group-hover:text-[#1479FF]" />
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
