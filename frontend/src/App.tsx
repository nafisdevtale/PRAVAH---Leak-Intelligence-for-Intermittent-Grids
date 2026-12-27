import { useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  BarChart3,
  ExternalLink,
  Gauge,
  LayoutDashboard,
  ListChecks,
  Map as MapIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react'
import { BrandLogo, SegmentedPills, StatusBadge } from './components/ui/Primitives'
import { bootstrapPravahData } from './lib/api'
import { cn } from './lib/cn'
import { usePravahStore, type ZoneScope } from './store/usePravahStore'
import type { AppBootstrapData } from './types/pravah'
import { AccuracyProofView } from './views/AccuracyProofView'
import { OverviewView } from './views/OverviewView'
import { PressureControlView } from './views/PressureControlView'
import { RepairListView } from './views/RepairListView'
import { SensorTestsView } from './views/SensorTestsView'
import { WaterMapView } from './views/WaterMapView'

interface NavConfig {
  path: string
  label: string
  title: string
  subtitle: string
  icon: typeof LayoutDashboard
}

const NAV_ITEMS: NavConfig[] = [
  {
    path: '/',
    label: 'Overview',
    title: 'Overview',
    subtitle: 'Executive summary across unseen intermittent test cycles.',
    icon: LayoutDashboard,
  },
  {
    path: '/map',
    label: 'Water Map',
    title: 'Water Map',
    subtitle: 'Interactive schematic replay and Top-2 branch localization.',
    icon: MapIcon,
  },
  {
    path: '/repairs',
    label: 'Repairs',
    title: 'Repairs',
    subtitle: 'Ranked dispatch queue prioritized by daily water loss.',
    icon: ListChecks,
  },
  {
    path: '/pressure',
    label: 'Pressure',
    title: 'Pressure',
    subtitle: 'FAVAD inlet valve tuning keeping tail taps ≥ 12.0 m.',
    icon: Gauge,
  },
  {
    path: '/accuracy',
    label: 'Accuracy',
    title: 'Accuracy',
    subtitle: 'Chronological Days 17–21 benchmark vs. single-day MNF.',
    icon: BarChart3,
  },
  {
    path: '/tests',
    label: 'Sensor Tests',
    title: 'Sensor Tests',
    subtitle: 'Resilience under sensor noise and up to 30% dropouts.',
    icon: Activity,
  },
]

const ZONE_OPTIONS: { value: ZoneScope; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'DMA-1', label: 'DMA-1' },
  { value: 'DMA-2', label: 'DMA-2' },
  { value: 'DMA-3', label: 'DMA-3' },
]

export default function App() {
  const [data, setData] = useState<AppBootstrapData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const location = useLocation()

  const {
    zoneScope,
    activeZone,
    selectedDay,
    sidebarCollapsed,
    mobileDrawerOpen,
    setZoneScope,
    setSelectedDay,
    toggleSidebarCollapsed,
    setMobileDrawerOpen,
  } = usePravahStore()

  useEffect(() => {
    let alive = true
    bootstrapPravahData()
      .then((res) => {
        if (alive) setData(res)
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : 'Unable to load PRAVAH data.')
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    setMobileDrawerOpen(false)
  }, [location.pathname, setMobileDrawerOpen])

  if (error) {
    return (
      <div className="aquatic-canvas flex min-h-screen items-center justify-center p-6">
        <div className="bento-card max-w-sm p-6 text-center">
          <h1 className="text-base font-bold text-slate-900">Unable to load PRAVAH</h1>
          <p className="mt-1.5 text-sm text-slate-600">{error}</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="aquatic-canvas flex min-h-screen items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-semibold text-[#0C2340]">
          <BrandLogo className="h-8 w-8 animate-pulse" variant="light" />
          Initializing hydraulic telemetry…
        </div>
      </div>
    )
  }

  const { bundle, mode, apiBaseUrl } = data
  const activeNav = NAV_ITEMS.find((n) => n.path === location.pathname) ?? NAV_ITEMS[0]
  const repairCount = bundle.ranked_inspection_list.length
  const isMapView = location.pathname === '/map'

  const availableDays = Array.from(
    new Set(bundle.test_cycle_waveforms.map((w) => w.day_index))
  ).sort((a, b) => a - b)

  const docsHref = apiBaseUrl ? `${apiBaseUrl}/docs` : '/docs'

  const renderSidebarBody = (collapsed: boolean, isMobile = false) => (
    <div className="sidebar-navy-surface flex h-full flex-col text-white">
      {/* Brand Header */}
      <div
        className={cn(
          'flex h-[58px] items-center border-b border-white/[0.08]',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <div className="flex items-center gap-2.5 overflow-hidden">
          <BrandLogo className="h-8 w-8 shrink-0" variant="navy" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-[15px] font-extrabold tracking-tight text-white">
                PRAVAH
              </div>
              <div className="truncate text-[11px] font-medium text-sky-200/70">
                Water Intelligence
              </div>
            </div>
          )}
        </div>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              className="rounded-lg p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Navigation Rail with Framer Motion layoutId sliding pill */}
      <nav className="flex-1 space-y-1 px-2.5 py-4" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const showCount = item.path === '/repairs' && repairCount > 0
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center rounded-xl py-2.5 text-[13.5px] transition-colors',
                  collapsed ? 'justify-center px-2' : 'justify-between px-3',
                  isActive
                    ? 'font-semibold text-white'
                    : 'font-medium text-slate-300/80 hover:bg-white/[0.06] hover:text-white'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={isMobile ? 'mobile-nav-pill' : 'desktop-nav-pill'}
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-white/[0.12] ring-1 ring-white/[0.12]"
                    />
                  )}
                  {isActive && (
                    <span className="absolute bottom-2 left-0 top-2 z-10 w-[3px] rounded-r-full bg-[#38BDF8]" />
                  )}
                  <span className="relative z-10 flex items-center gap-3">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-colors',
                        isActive ? 'text-[#38BDF8]' : 'text-slate-400 group-hover:text-white'
                      )}
                    />
                    {!collapsed && <span>{item.label}</span>}
                  </span>
                  {!collapsed && showCount && (
                    <span
                      className={cn(
                        'relative z-10 rounded-full px-2 py-0.5 font-mono-num text-[11px] font-semibold',
                        isActive ? 'bg-sky-400/25 text-sky-100' : 'bg-white/10 text-slate-300'
                      )}
                    >
                      {repairCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Expand button when collapsed */}
      {collapsed && !isMobile && (
        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            className="rounded-lg p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Compact Footer Status + /docs */}
      <div className="border-t border-white/[0.08] px-3 py-3.5">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                mode === 'live' ? 'bg-emerald-400' : 'bg-amber-400'
              )}
              title={mode === 'live' ? 'Live API Connected' : 'Verified Snapshot'}
            />
            <a
              href={docsHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
              title="OpenAPI Docs (/docs)"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        ) : (
          <div className="flex items-center justify-between px-1 text-xs text-slate-300">
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  mode === 'live'
                    ? 'bg-emerald-400 shadow-[0_0_8px_#34D399]'
                    : 'bg-amber-400'
                )}
              />
              {mode === 'live' ? 'Live API' : 'Snapshot'}
            </span>
            <a
              href={docsHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              title="Swagger OpenAPI Docs"
            >
              /docs
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="aquatic-canvas flex min-h-screen w-full text-slate-900">
      {/* Collapsible Deep Municipal Navy Sidebar (236px ↔ 72px) */}
      <motion.aside
        animate={{ width: sidebarCollapsed ? 72 : 236 }}
        transition={{ type: 'spring', stiffness: 340, damping: 32 }}
        className="sticky top-0 hidden h-screen shrink-0 overflow-hidden shadow-[6px_0_24px_rgba(12,35,64,0.12)] lg:block"
      >
        {renderSidebarBody(sidebarCollapsed)}
      </motion.aside>

      {/* Accessible Radix Mobile Slide-Out Drawer */}
      <Dialog.Root open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <AnimatePresence>
          {mobileDrawerOpen && (
            <Dialog.Portal forceMount>
              <Dialog.Overlay asChild forceMount>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 bg-[#0C2340]/45 backdrop-blur-[2px] lg:hidden"
                />
              </Dialog.Overlay>
              <Dialog.Content asChild forceMount>
                <motion.aside
                  initial={{ x: -260 }}
                  animate={{ x: 0 }}
                  exit={{ x: -260 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                  className="fixed bottom-0 left-0 top-0 z-50 w-[250px] shadow-2xl focus:outline-none lg:hidden"
                >
                  <Dialog.Title className="sr-only">PRAVAH Navigation</Dialog.Title>
                  <Dialog.Description className="sr-only">
                    Switch between PRAVAH leak intelligence views.
                  </Dialog.Description>
                  {renderSidebarBody(false, true)}
                </motion.aside>
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </AnimatePresence>
      </Dialog.Root>

      {/* Fluid Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Crisp Frosted 58px Top Header */}
        <header className="sticky top-0 z-30 flex h-[58px] items-center justify-between gap-4 border-b border-slate-900/[0.06] bg-[#F3F6FA]/85 px-6 backdrop-blur-xl lg:px-8">
          <div className="flex min-w-0 items-baseline gap-3">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200/70 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="truncate text-[17px] font-bold tracking-tight text-[#0C2340]">
              {activeNav.title}
            </h1>
            <span className="hidden truncate text-[13px] text-slate-500 xl:inline">
              {activeNav.subtitle}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {isMapView && (
              <>
                <SegmentedPills
                  options={ZONE_OPTIONS}
                  value={zoneScope}
                  onChange={setZoneScope}
                  layoutId="header-zone-pill"
                  className="hidden sm:inline-flex"
                />

                <select
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(Number(e.target.value))}
                  aria-label="Select test day"
                  className="rounded-full border border-slate-200/90 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-sky-400 focus:border-[#0369A1] focus:outline-none"
                >
                  {availableDays.map((day) => {
                    const rec = bundle.mnf_vs_pravah_test_cycles.find(
                      (c) => c.dma_id === activeZone && c.day_index === day
                    )
                    const tag = rec?.has_leak
                      ? 'Leak'
                      : rec?.mnf_pred_leak
                        ? 'Tank Surge'
                        : 'Normal'
                    return (
                      <option key={day} value={day}>
                        Day {day} · {tag}
                      </option>
                    )
                  })}
                </select>
              </>
            )}

            <StatusBadge
              tone={mode === 'live' ? 'healthy' : 'caution'}
              dot
              pulse={mode === 'live'}
              className="hidden md:inline-flex"
            >
              {mode === 'live' ? 'Live API' : 'Snapshot'}
            </StatusBadge>
          </div>
        </header>

        {/* Animated Page Container */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-7 lg:px-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <Routes location={location}>
                <Route path="/" element={<OverviewView bundle={bundle} />} />
                <Route path="/map" element={<WaterMapView bundle={bundle} />} />
                <Route path="/repairs" element={<RepairListView bundle={bundle} />} />
                <Route
                  path="/pressure"
                  element={<PressureControlView bundle={bundle} apiBaseUrl={apiBaseUrl} />}
                />
                <Route path="/accuracy" element={<AccuracyProofView bundle={bundle} />} />
                <Route path="/tests" element={<SensorTestsView bundle={bundle} />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}
