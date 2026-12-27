import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  BarChart3,
  Database,
  Droplets,
  ExternalLink,
  Gauge,
  LayoutDashboard,
  ListOrdered,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
} from 'lucide-react'
import { bootstrapPravahData } from './lib/api'
import { usePravahStore, type DmaScope } from './store/usePravahStore'
import type { AppBootstrapData } from './types/pravah'
import { BenchmarksView } from './views/BenchmarksView'
import { DispatchQueueView } from './views/DispatchQueueView'
import { LiveNetworkView } from './views/LiveNetworkView'
import { OverviewView } from './views/OverviewView'
import { PressureAdvisorView } from './views/PressureAdvisorView'
import { SensorStressView } from './views/SensorStressView'

interface RouteMeta {
  path: string
  label: string
  title: string
  subtitle: string
  group: 'Monitor' | 'Operations'
  icon: typeof LayoutDashboard
}

const ROUTES: RouteMeta[] = [
  {
    path: '/',
    label: 'Overview',
    title: 'Executive Overview',
    subtitle: 'Verified intermittent water leak performance on unseen test days 17–21',
    group: 'Monitor',
    icon: LayoutDashboard,
  },
  {
    path: '/map',
    label: 'Live Network',
    title: 'Live Network & Cycle Replay',
    subtitle: 'Interactive hydraulic digital twin with 4-phase supply replay and Top-2 sector overlays',
    group: 'Monitor',
    icon: MapIcon,
  },
  {
    path: '/benchmarks',
    label: 'Benchmarks',
    title: 'MNF vs. PRAVAH Benchmarks',
    subtitle: 'Head-to-head proof on strict chronological splits with zero future data leakage',
    group: 'Monitor',
    icon: BarChart3,
  },
  {
    path: '/dispatch',
    label: 'Dispatch Queue',
    title: 'Ranked Field Dispatch Queue',
    subtitle: 'Prioritized acoustic-crew repair schedule ranked by daily water loss and confidence',
    group: 'Operations',
    icon: ListOrdered,
  },
  {
    path: '/pressure',
    label: 'Pressure Advisor',
    title: 'FAVAD Pressure Advisor',
    subtitle: 'Safe zone PRV optimization reducing leak outflow while protecting ≥ 12 m tail pressure',
    group: 'Operations',
    icon: Gauge,
  },
  {
    path: '/stress',
    label: 'Sensor Stress Lab',
    title: 'Sensor Noise & Dropout Lab',
    subtitle: 'Frozen-model resilience under noisy field gauges and up to 30% missing readings',
    group: 'Operations',
    icon: Activity,
  },
]

export default function App() {
  const [data, setData] = useState<AppBootstrapData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const location = useLocation()

  const {
    dmaScope,
    activeDma,
    selectedDay,
    sidebarCollapsed,
    setDmaScope,
    setSelectedDay,
    toggleSidebar,
  } = usePravahStore()

  useEffect(() => {
    let alive = true
    bootstrapPravahData()
      .then((res) => {
        if (alive) setData(res)
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'Failed to load PRAVAH data.')
        }
      })
    return () => {
      alive = false
    }
  }, [])

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090C12] p-6">
        <div className="max-w-md rounded-2xl border border-[#F43F5E]/50 bg-[#101522] p-6 text-center">
          <h1 className="text-base font-semibold text-[#F8FAFC]">Unable to Load PRAVAH</h1>
          <p className="mt-2 text-[13px] text-[#A3B1C6]">{error}</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090C12]">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#101522] px-5 py-4 text-sm text-[#A3B1C6]">
          <Droplets className="h-5 w-5 animate-pulse text-[#22D3EE]" />
          Initializing PRAVAH Hydraulic Workspace...
        </div>
      </div>
    )
  }

  const { bundle, mode, apiBaseUrl, dbDialect } = data
  const activeRoute = ROUTES.find((r) => r.path === location.pathname) ?? ROUTES[0]
  const activeAlertCount = bundle.ranked_inspection_list.length
  const showDmaFilter = location.pathname === '/map' || location.pathname === '/dispatch'
  const showDayFilter = location.pathname === '/map'

  const availableDays = Array.from(
    new Set(bundle.test_cycle_waveforms.map((w) => w.day_index))
  ).sort((a, b) => a - b)

  const docsHref = apiBaseUrl ? `${apiBaseUrl}/docs` : '/docs'

  return (
    <div className="flex min-h-screen w-full bg-[#090C12] text-[#F8FAFC]">
      {/* Left Collapsible Navigation Sidebar */}
      <aside
        className={`sticky top-0 flex h-screen shrink-0 flex-col border-r border-white/8 bg-[#101522] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[72px] lg:w-[240px]'
        }`}
      >
        {/* Brand Block */}
        <div className="flex h-14 items-center justify-between border-b border-white/8 px-3.5">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/12">
              <Droplets className="h-5 w-5 text-[#22D3EE]" />
            </div>
            {!sidebarCollapsed && (
              <div className="hidden min-w-0 lg:block">
                <div className="truncate text-sm font-bold tracking-tight text-[#F8FAFC]">
                  PRAVAH
                </div>
                <div className="truncate text-xs text-[#A3B1C6]">Water Leak Intelligence</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toggleSidebar}
            className="hidden rounded-lg p-1.5 text-[#A3B1C6] transition hover:bg-white/6 hover:text-white lg:inline-flex"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Grouped Navigation Items */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Primary navigation">
          {(['Monitor', 'Operations'] as const).map((group) => (
            <div key={group}>
              {!sidebarCollapsed && (
                <div className="mb-1.5 hidden px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] lg:block">
                  {group}
                </div>
              )}
              <div className="space-y-1">
                {ROUTES.filter((r) => r.group === group).map((item) => {
                  const Icon = item.icon
                  const showBadge = item.path === '/dispatch' && activeAlertCount > 0
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      title={item.label}
                      className={({ isActive }) =>
                        `group relative flex items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition lg:justify-start ${
                          isActive
                            ? 'bg-[#171E30] text-[#F8FAFC] ring-1 ring-white/10'
                            : 'text-[#A3B1C6] hover:bg-white/[0.04] hover:text-[#F8FAFC]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={`h-4.5 w-4.5 shrink-0 ${
                              isActive ? 'text-[#22D3EE]' : 'text-[#A3B1C6] group-hover:text-white'
                            }`}
                          />
                          {!sidebarCollapsed && (
                            <span className="hidden flex-1 truncate lg:inline">{item.label}</span>
                          )}
                          {showBadge && !sidebarCollapsed && (
                            <span className="hidden rounded-full bg-[#F43F5E]/20 px-2 py-0.5 font-mono-num text-xs font-semibold text-[#F43F5E] lg:inline">
                              {activeAlertCount}
                            </span>
                          )}
                          {showBadge && sidebarCollapsed && (
                            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#F43F5E]" />
                          )}
                        </>
                      )}
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Live Connection Status & Swagger Link */}
        <div className="border-t border-white/8 p-3">
          {!sidebarCollapsed ? (
            <div className="hidden space-y-2.5 rounded-xl border border-white/8 bg-[#090C12] p-3 lg:block">
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 font-mono-num text-xs font-semibold ${
                    mode === 'live' ? 'text-[#34D399]' : 'text-[#22D3EE]'
                  }`}
                >
                  {mode === 'live' ? (
                    <Radio className="h-3.5 w-3.5 animate-pulse" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  {mode === 'live' ? 'LIVE API' : 'SNAPSHOT'}
                </span>
                <span className="font-mono-num text-[11px] uppercase text-[#64748B]">
                  {mode === 'live' ? (dbDialect ?? 'DB') : 'WNTR'}
                </span>
              </div>
              <a
                href={docsHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-full items-center justify-between rounded-lg border border-white/8 bg-[#101522] px-2.5 py-1.5 text-xs font-medium text-[#A3B1C6] transition hover:border-[#22D3EE]/50 hover:text-white"
              >
                <span>Swagger /docs</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ) : null}

          {/* Compact icon indicator when collapsed or on tablet/mobile */}
          <div
            className={`flex flex-col items-center gap-2 ${
              sidebarCollapsed ? 'flex' : 'flex lg:hidden'
            }`}
          >
            <span
              title={mode === 'live' ? `LIVE API (${dbDialect ?? 'DB'})` : 'VERIFIED WNTR SNAPSHOT'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#090C12] ${
                mode === 'live' ? 'text-[#34D399]' : 'text-[#22D3EE]'
              }`}
            >
              {mode === 'live' ? <Radio className="h-4 w-4" /> : <Database className="h-4 w-4" />}
            </span>
            <a
              href={docsHref}
              target="_blank"
              rel="noreferrer"
              title="Open FastAPI Swagger /docs"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#090C12] text-[#A3B1C6] hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </aside>

      {/* Main Fluid Full-Bleed Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Slim 56px Top Header */}
        <header className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-white/8 bg-[#090C12]/90 px-5 py-2 backdrop-blur-md">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-[#F8FAFC]">
              {activeRoute.title}
            </h1>
            <p className="hidden truncate text-[13px] text-[#A3B1C6] md:block">
              {activeRoute.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {showDmaFilter && (
              <div className="flex rounded-xl border border-white/10 bg-[#101522] p-0.5 text-xs font-semibold">
                {(['ALL', 'DMA-1', 'DMA-2', 'DMA-3'] as DmaScope[]).map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => setDmaScope(scope)}
                    className={`rounded-lg px-2.5 py-1.5 font-mono-num transition ${
                      dmaScope === scope
                        ? 'bg-[#22D3EE] text-[#090C12]'
                        : 'text-[#A3B1C6] hover:text-white'
                    }`}
                  >
                    {scope === 'ALL' ? 'All DMAs' : scope}
                  </button>
                ))}
              </div>
            )}

            {showDayFilter && (
              <div className="flex rounded-xl border border-white/10 bg-[#101522] p-0.5 font-mono-num text-xs">
                {availableDays.map((day) => {
                  const rec = bundle.mnf_vs_pravah_test_cycles.find(
                    (c) => c.dma_id === activeDma && c.day_index === day
                  )
                  const dot = rec?.has_leak
                    ? 'bg-[#F43F5E]'
                    : rec?.mnf_pred_leak
                      ? 'bg-[#FBBF24]'
                      : 'bg-[#34D399]'
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => setSelectedDay(day)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition ${
                        selectedDay === day
                          ? 'bg-[#171E30] text-[#F8FAFC]'
                          : 'text-[#A3B1C6] hover:text-white'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                      D{day}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </header>

        {/* Fluid View Content with Subtle Framer Motion Transition */}
        <main className="flex-1 px-5 py-6 lg:px-7">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              <Routes location={location}>
                <Route path="/" element={<OverviewView bundle={bundle} />} />
                <Route path="/map" element={<LiveNetworkView bundle={bundle} />} />
                <Route path="/benchmarks" element={<BenchmarksView bundle={bundle} />} />
                <Route path="/dispatch" element={<DispatchQueueView bundle={bundle} />} />
                <Route
                  path="/pressure"
                  element={<PressureAdvisorView bundle={bundle} apiBaseUrl={apiBaseUrl} />}
                />
                <Route path="/stress" element={<SensorStressView bundle={bundle} />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
