import { useEffect, useMemo, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import * as Tooltip from '@radix-ui/react-tooltip'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bell,
  ChevronRight,
  Compass,
  Droplets,
  Gauge,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react'
import { bootstrapPravahData } from './lib/api'
import { cn } from './lib/cn'
import { formatSimulationDateRange } from './lib/datetime'
import type { DataMode, DemoBundle } from './types/pravah'
import { usePravahStore, type ZoneScope } from './store/usePravahStore'
import { BrandLogo, DropdownSelect, StatusBadge } from './components/ui/Primitives'
import { LiveSystemClock } from './components/ui/WaterWidgets'
import { GuidedDemoBar } from './components/GuidedDemoBar'
import { CommandSearch } from './components/CommandSearch'
import { OverviewView } from './views/OverviewView'
import { WaterMapView } from './views/WaterMapView'
import { RepairListView } from './views/RepairListView'
import { PressureControlView } from './views/PressureControlView'
import { AccuracyProofView } from './views/AccuracyProofView'
import { SensorTestsView } from './views/SensorTestsView'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  hasBadge?: boolean
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'DAILY MONITORING',
    items: [
      { to: '/', label: 'Home', icon: LayoutDashboard },
      { to: '/map', label: 'Live Map', icon: MapIcon },
    ],
  },
  {
    heading: 'ACTIONS',
    items: [
      { to: '/repairs', label: 'Fix List', icon: Wrench, hasBadge: true },
      { to: '/pressure', label: 'Save Water', icon: Gauge },
    ],
  },
  {
    heading: 'ACCURACY & TESTS',
    items: [
      { to: '/accuracy', label: 'Proof & Results', icon: BarChart3 },
      { to: '/tests', label: 'Sensor Check', icon: Activity },
    ],
  },
]

const PAGE_BREADCRUMBS: Record<string, { section: string; label: string; shortMobile: string }> = {
  '/': { section: 'Monitoring', label: 'City Overview', shortMobile: 'Home' },
  '/map': { section: 'Monitoring', label: 'Live Water Map', shortMobile: 'Live Map' },
  '/repairs': { section: 'Actions', label: 'Crew Fix List', shortMobile: 'Fix List' },
  '/pressure': { section: 'Actions', label: 'Save Water', shortMobile: 'Save Water' },
  '/accuracy': { section: 'Validation', label: 'Proof & Results', shortMobile: 'Proof' },
  '/tests': { section: 'Validation', label: 'Sensor Check', shortMobile: 'Sensors' },
}

export default function App() {
  const [bundle, setBundle] = useState<DemoBundle | null>(null)
  const [mode, setMode] = useState<DataMode>('snapshot')
  const [apiBaseUrl, setApiBaseUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [searchOpen, setSearchOpen] = useState(false)

  const reduced = useReducedMotion()
  const location = useLocation()
  const navigate = useNavigate()
  const {
    zoneScope,
    setZoneScope,
    sidebarCollapsed,
    toggleSidebarCollapsed,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    startDemo,
    demoOpen,
  } = usePravahStore()

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    bootstrapPravahData()
      .then((res) => {
        if (!active) return
        setBundle(res.bundle)
        setMode(res.mode)
        setApiBaseUrl(res.apiBaseUrl)
      })
      .catch((err) => {
        if (!active) return
        setLoadError(err instanceof Error ? err.message : 'Unable to load water grid data.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadTick])

  useEffect(() => {
    setMobileDrawerOpen(false)
  }, [location.pathname, setMobileDrawerOpen])

  const districtOptions = useMemo(() => {
    if (!bundle) return [{ value: 'ALL', label: 'All 3 Neighborhoods' }]
    const list = Object.values(bundle.dma_zones).sort((a, b) => a.dma_id.localeCompare(b.dma_id))
    return [
      { value: 'ALL', label: 'All 3 Neighborhoods' },
      ...list.map((d) => ({ value: d.dma_id, label: `${d.name} (${d.dma_id})` })),
    ]
  }, [bundle])

  if (loading) {
    return (
      <div className="flex min-h-screen w-full bg-[#F2F6FC]">
        <div className="hidden w-[240px] shrink-0 border-r border-[#E3ECF7] bg-white p-5 lg:block">
          <div className="h-10 w-36 animate-pulse rounded-2xl bg-[#EAF3FF]" />
          <div className="mt-8 space-y-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-2xl bg-[#F2F6FC]" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-5 sm:p-7">
          <div className="h-12 w-72 animate-pulse rounded-2xl bg-white" />
          <div className="mt-6 h-48 animate-pulse rounded-3xl bg-white" />
          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="h-72 animate-pulse rounded-3xl bg-white lg:col-span-2" />
            <div className="h-72 animate-pulse rounded-3xl bg-white" />
          </div>
        </div>
      </div>
    )
  }

  if (loadError || !bundle) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F2F6FC] p-6">
        <div className="aqua-card w-full max-w-md p-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFEDF1] text-[#E11D48]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="font-display mt-4 text-lg font-extrabold text-[#0F1B33]">
            Unable to Load Water Grid Data
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#526582]">
            {loadError ?? 'We could not connect to the water network server right now.'}
          </p>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1479FF] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#005CE6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
        </div>
      </div>
    )
  }

  const crumb = PAGE_BREADCRUMBS[location.pathname] ?? PAGE_BREADCRUMBS['/']
  const repairCount = bundle.ranked_inspection_list.length
  const criticalCount = bundle.ranked_inspection_list.filter(
    (r) => r.priority_tier === 'CRITICAL'
  ).length

  const renderSidebarContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col border-r border-[#E3ECF7] bg-white text-[#0F1B33]">
      <div
        className={cn(
          'flex h-[64px] shrink-0 items-center border-b border-[#EDF3FA] px-4',
          collapsed ? 'justify-center' : 'justify-between'
        )}
      >
        <BrandLogo compact={collapsed} />
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="rounded-xl p-1.5 text-[#647896] hover:bg-[#F2F6FC] hover:text-[#0F1B33]"
            aria-label="Close navigation menu"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              className="rounded-xl p-1.5 text-[#788AA4] transition-colors hover:bg-[#EAF3FF] hover:text-[#1479FF]"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            {!collapsed && (
              <div className="mb-2 px-3 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[#8DA0BA]">
                {group.heading}
              </div>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon
                const active =
                  item.to === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(item.to)
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      'group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[14px] font-bold transition-colors',
                      collapsed && 'justify-center px-0',
                      active
                        ? 'text-[#1479FF]'
                        : 'text-[#4B5E7B] hover:bg-[#F4F8FE] hover:text-[#0F1B33]'
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId={reduced || isMobile ? undefined : 'sidebar-active-bg'}
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 rounded-2xl bg-[#EAF3FF]"
                      />
                    )}
                    {active && !collapsed && (
                      <span className="absolute bottom-2 left-0 top-2 z-10 w-[3.5px] rounded-r-full bg-[#1479FF]" />
                    )}
                    <Icon
                      className={cn(
                        'relative z-10 h-[18px] w-[18px] shrink-0 transition-colors',
                        active ? 'text-[#1479FF]' : 'text-[#8DA0BA] group-hover:text-[#1479FF]'
                      )}
                    />
                    {!collapsed && (
                      <>
                        <span className="relative z-10 flex-1 truncate">{item.label}</span>
                        {item.hasBadge && criticalCount > 0 && (
                          <span className="relative z-10 rounded-full bg-[#FFEDF1] px-2 py-0.5 font-mono-num text-[10.5px] font-extrabold text-[#E11D48]">
                            {criticalCount} urgent
                          </span>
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

      {collapsed && !isMobile && (
        <div className="flex justify-center pb-3">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            className="rounded-xl p-2 text-[#788AA4] hover:bg-[#EAF3FF] hover:text-[#1479FF]"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="p-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-[#F4F8FF] py-3">
            <span
              className={cn(
                'h-2.5 w-2.5 rounded-full',
                mode === 'live' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
              )}
              title={mode === 'live' ? 'Connected to server' : 'Offline saved data'}
            />
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E1ECFA] bg-[#F7FAFF] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-bold text-[#0F1B33]">
                <span className="relative flex h-2.5 w-2.5">
                  <span
                    className={cn(
                      'absolute inline-flex h-full w-full animate-ping rounded-full opacity-55',
                      mode === 'live' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                    )}
                  />
                  <span
                    className={cn(
                      'relative inline-flex h-2.5 w-2.5 rounded-full',
                      mode === 'live' ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                    )}
                  />
                </span>
                {mode === 'live' ? 'System Online' : 'Saved Snapshot'}
              </span>
              <Droplets className="h-3.5 w-3.5 text-[#1479FF]" />
            </div>
            <p className="mt-1.5 text-[11.5px] leading-snug text-[#526582]">
              {bundle.dataset_summary.num_dmas}-zone city model ·{' '}
              {formatSimulationDateRange(
                1,
                bundle.dataset_summary.num_days,
                bundle.dataset_summary.split_timestamp_bounds.train[0]
              )}
            </p>
            <button
              type="button"
              onClick={() => navigate('/accuracy')}
              className="group mt-2 inline-flex items-center gap-1 text-[11.5px] font-bold text-[#1479FF] hover:underline"
            >
              How this data works
              <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <Tooltip.Provider delayDuration={200}>
      <div className="flex min-h-screen w-full max-w-full overflow-x-clip bg-[#F2F6FC] text-[#0F1B33]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-full focus:bg-[#1479FF] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
        >
          Skip to main content
        </a>

        <aside
          className={cn(
            'hidden shrink-0 bg-white transition-[width] duration-200 lg:block',
            sidebarCollapsed ? 'w-[76px]' : 'w-[240px]'
          )}
        >
          <div className="sticky top-0 h-screen">{renderSidebarContent(sidebarCollapsed)}</div>
        </aside>

        <Dialog.Root open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
          {mobileDrawerOpen && (
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0F1B33]/35 backdrop-blur-[2px] lg:hidden" />
              <Dialog.Content className="fixed bottom-0 left-0 top-0 z-50 w-[264px] shadow-2xl focus:outline-none lg:hidden">
                <Dialog.Title className="sr-only">PRAVAH Navigation</Dialog.Title>
                <Dialog.Description className="sr-only">
                  Navigate between Home, Live Map, Fix List, Save Water, Proof, and Sensor Check.
                </Dialog.Description>
                {renderSidebarContent(false, true)}
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </Dialog.Root>

        <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} bundle={bundle} />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Clean Breadcrumb Top Bar (Zero Redundant H1s, Zero Mobile Truncation) */}
          <header className="sticky top-0 z-30 border-b border-[#E3ECF7] bg-white/95 backdrop-blur-md">
            <div className="mx-auto flex h-[64px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[#E3ECF7] bg-[#F6F9FE] text-[#0F1B33] hover:bg-[#EAF3FF] hover:text-[#1479FF] lg:hidden"
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-4.5 w-4.5" />
                </button>

                {/* Crisp Linear-Style Breadcrumb (Desktop) / Concise Title (Mobile) */}
                <div className="flex min-w-0 items-center gap-1.5 text-sm">
                  <span className="hidden font-semibold text-[#788AA4] sm:inline">
                    {crumb.section}
                  </span>
                  <ChevronRight className="hidden h-3.5 w-3.5 text-[#B0C2D9] sm:inline" />
                  <span className="font-display hidden font-extrabold text-[#0F1B33] sm:inline">
                    {crumb.label}
                  </span>
                  <span className="font-display font-extrabold text-[#0F1B33] sm:hidden">
                    {crumb.shortMobile}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="ml-3 hidden h-9 max-w-[230px] flex-1 items-center justify-between gap-2 rounded-full border border-[#E3ECF7] bg-[#F6FAFF] px-3.5 text-left text-xs text-[#788AA4] transition-colors hover:border-[#BFD7FA] hover:bg-[#EDF4FE] md:flex"
                  aria-label="Find neighborhood, leak, or tool"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Search className="h-3.5 w-3.5 shrink-0 text-[#1479FF]" />
                    <span className="truncate">Find neighborhood or leak...</span>
                  </span>
                  <kbd className="rounded-md border border-[#DCE7F7] bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#647896]">
                    ⌘K
                  </kbd>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <LiveSystemClock className="hidden xl:inline-flex" />
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E3ECF7] bg-[#F6F9FE] text-[#425470] hover:bg-[#EAF3FF] hover:text-[#1479FF] md:hidden"
                  aria-label="Search"
                >
                  <Search className="h-4 w-4" />
                </button>

                <div className="hidden sm:block">
                  <DropdownSelect
                    ariaLabel="Choose neighborhood"
                    value={zoneScope}
                    onValueChange={(v) => setZoneScope(v as ZoneScope)}
                    options={districtOptions}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/repairs')}
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E3ECF7] bg-[#F6F9FE] text-[#425470] transition-colors hover:bg-[#FFEDF1] hover:text-[#E11D48]"
                  title={`${repairCount} active leak alerts — open Fix List`}
                  aria-label={`${repairCount} active leak alerts`}
                >
                  <Bell className="h-4 w-4" />
                  {repairCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#F43F5E] px-1 font-mono-num text-[10px] font-extrabold text-white ring-2 ring-white">
                      {repairCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => startDemo(0)}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-all sm:px-4',
                    demoOpen
                      ? 'bg-[#EAF3FF] text-[#1479FF] ring-1 ring-[#1479FF]/40'
                      : 'bg-gradient-to-r from-[#1479FF] to-[#009DFF] text-white shadow-sm hover:brightness-105'
                  )}
                  style={
                    demoOpen
                      ? undefined
                      : { boxShadow: '0 8px 18px -6px rgba(20, 121, 255, 0.5)' }
                  }
                >
                  <Compass className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Take a Tour</span>
                  <span className="sm:hidden">Tour</span>
                </button>
              </div>
            </div>

            {/* Compact Mobile Neighborhood Selector */}
            <div className="flex items-center justify-between gap-2 border-t border-[#EDF3FA] bg-[#F9FBFF] px-4 py-2 sm:hidden">
              <DropdownSelect
                ariaLabel="Select neighborhood"
                value={zoneScope}
                onValueChange={(v) => setZoneScope(v as ZoneScope)}
                options={districtOptions}
                className="h-8 bg-white"
              />

              <StatusBadge tone={mode === 'live' ? 'ok' : 'warn'} dot>
                {mode === 'live' ? 'System Online' : 'Saved Snapshot'}
              </StatusBadge>
            </div>
          </header>

          {mode === 'snapshot' && (
            <div
              role="status"
              className="border-b border-[#FDE2B8] bg-[#FFF8EB] px-4 py-2.5 text-xs text-[#9A5200] sm:px-6"
            >
              <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                  <span>
                    Offline mode — viewing the saved city water benchmark snapshot while the server is
                    offline.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setReloadTick((t) => t + 1)}
                  className="rounded-full bg-white px-3 py-0.5 text-xs font-bold text-[#B45309] shadow-xs hover:bg-[#FEF3C7]"
                >
                  Reconnect
                </button>
              </div>
            </div>
          )}

          <main
            id="main-content"
            className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 sm:py-6"
          >
            <Routes>
              <Route path="/" element={<OverviewView bundle={bundle} mode={mode} />} />
              <Route path="/map" element={<WaterMapView bundle={bundle} mode={mode} />} />
              <Route path="/repairs" element={<RepairListView bundle={bundle} />} />
              <Route
                path="/pressure"
                element={<PressureControlView bundle={bundle} apiBaseUrl={apiBaseUrl} />}
              />
              <Route path="/accuracy" element={<AccuracyProofView bundle={bundle} />} />
              <Route path="/tests" element={<SensorTestsView bundle={bundle} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>

        <GuidedDemoBar bundle={bundle} />
      </div>
    </Tooltip.Provider>
  )
}
