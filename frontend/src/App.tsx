import { useCallback, useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import {
  Activity,
  AlertCircle,
  BarChart3,
  Compass,
  ExternalLink,
  Gauge,
  LayoutDashboard,
  ListChecks,
  Map as MapIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  WifiOff,
  X,
} from 'lucide-react'
import { GuidedDemoBar } from './components/GuidedDemoBar'
import { BrandLogo, StatusBadge } from './components/ui/Primitives'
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
  icon: typeof LayoutDashboard
}

const NAV_ITEMS: NavConfig[] = [
  { path: '/', label: 'Overview', title: 'Overview', icon: LayoutDashboard },
  { path: '/map', label: 'Water Map', title: 'Water Map', icon: MapIcon },
  { path: '/repairs', label: 'Repairs', title: 'Repairs', icon: ListChecks },
  { path: '/pressure', label: 'Pressure', title: 'Pressure', icon: Gauge },
  { path: '/accuracy', label: 'Accuracy', title: 'Accuracy', icon: BarChart3 },
  { path: '/tests', label: 'Sensor Tests', title: 'Sensor Tests', icon: Activity },
]

export default function App() {
  const [data, setData] = useState<AppBootstrapData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const location = useLocation()

  const {
    zoneScope,
    activeZone,
    selectedDay,
    sidebarCollapsed,
    mobileDrawerOpen,
    demoOpen,
    setZoneScope,
    setSelectedDay,
    toggleSidebarCollapsed,
    setMobileDrawerOpen,
    startDemo,
  } = usePravahStore()

  const loadData = useCallback(() => {
    let alive = true
    setLoading(true)
    setError(null)
    bootstrapPravahData()
      .then((res) => {
        if (alive) {
          setData(res)
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'Unable to load PRAVAH data.')
          setLoading(false)
        }
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => loadData(), [loadData])

  useEffect(() => {
    setMobileDrawerOpen(false)
  }, [location.pathname, setMobileDrawerOpen])

  if (error && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9] p-6">
        <div className="panel max-w-md p-6 text-center" role="alert">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h1 className="mt-3 text-base font-bold text-[#0B1F3A]">Telemetry Failed to Load</h1>
          <p className="mt-1.5 text-sm text-[#475569]">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#075985]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (loading || !data) {
    return (
      <div className="flex min-h-screen bg-[#F4F6F9]" aria-busy="true" aria-label="Loading PRAVAH">
        <div className="hidden w-[224px] shrink-0 border-r border-[#E2E8F0] bg-white p-4 lg:block">
          <div className="h-8 w-32 animate-pulse rounded-md bg-[#EEF2F6]" />
          <div className="mt-6 space-y-2">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-9 rounded-lg bg-[#F1F5F9]" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6">
          <div className="h-10 w-64 animate-pulse rounded-lg bg-[#E2E8F0]" />
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-white border border-[#E2E8F0]" />
            ))}
          </div>
          <div className="mt-6 h-[420px] animate-pulse rounded-xl bg-white border border-[#E2E8F0]" />
        </div>
      </div>
    )
  }

  const { bundle, mode, apiBaseUrl } = data
  const activeNav = NAV_ITEMS.find((n) => n.path === location.pathname) ?? NAV_ITEMS[0]
  const repairCount = bundle.ranked_inspection_list.length

  const availableDays = Array.from(
    new Set(bundle.test_cycle_waveforms.map((w) => w.day_index))
  ).sort((a, b) => a - b)

  const docsHref = apiBaseUrl ? `${apiBaseUrl}/docs` : '/docs'

  const renderSidebarBody = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col bg-white text-[#0B1F3A]">
      {/* Brand Row */}
      <div
        className={cn(
          'flex h-14 items-center border-b border-[#E2E8F0]',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <div className="flex items-center gap-2.5 overflow-hidden">
          <BrandLogo className="h-8 w-8 shrink-0" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight text-[#0B1F3A]">
                PRAVAH
              </div>
              <div className="truncate text-[11px] font-medium text-[#64748B]">
                Water Intelligence
              </div>
            </div>
          )}
        </div>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="rounded-md p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0B1F3A]"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              className="rounded-md p-1.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0B1F3A]"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Primary Route Navigation */}
      <nav className="flex-1 space-y-1 px-2.5 py-3" aria-label="Primary navigation">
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
                  'relative flex items-center rounded-lg py-2 text-[13.5px] transition-colors',
                  collapsed ? 'justify-center px-2' : 'justify-between px-3',
                  isActive
                    ? 'bg-[#F0F9FF] font-semibold text-[#0369A1]'
                    : 'font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0B1F3A]'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r bg-[#0369A1]"
                    />
                  )}
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive ? 'text-[#0369A1]' : 'text-[#64748B]'
                      )}
                    />
                    {!collapsed && <span>{item.label}</span>}
                  </span>
                  {!collapsed && showCount && (
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 font-mono-num text-[11px] font-semibold',
                        isActive
                          ? 'bg-[#0369A1]/12 text-[#0369A1]'
                          : 'bg-[#F1F5F9] text-[#475569]'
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

      {/* Expand Toggle when Collapsed */}
      {collapsed && !isMobile && (
        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            className="rounded-md p-2 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0B1F3A]"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Footer Status & API Docs */}
      <div className="border-t border-[#E2E8F0] px-3 py-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                mode === 'live' ? 'bg-[#059669]' : 'bg-[#D97706]'
              )}
              title={mode === 'live' ? 'Live FastAPI Connected' : 'Offline Snapshot Mode'}
            />
            <a
              href={docsHref}
              target="_blank"
              rel="noreferrer"
              className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0369A1]"
              title="OpenAPI Swagger Docs"
              aria-label="OpenAPI Swagger Docs"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#475569]">
              <span className="flex items-center gap-1.5 font-medium">
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    mode === 'live' ? 'bg-[#059669]' : 'bg-[#D97706]'
                  )}
                />
                {mode === 'live' ? 'Live API' : 'Offline Snapshot'}
              </span>
              <a
                href={docsHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono-num text-[#64748B] hover:text-[#0369A1]"
              >
                /docs
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div className="text-[11px] text-[#64748B]">
              Synthetic WNTR · Seed {bundle.dataset_summary.seed ?? 42}
            </div>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip bg-[#F4F6F9] text-[#0B1F3A]">
        {/* Skip to Main Content for Keyboard Navigation */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-[#0B1F3A] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>

        {/* Collapsible Desktop Sidebar */}
        <aside
          className={cn(
            'sticky top-0 hidden h-screen shrink-0 border-r border-[#E2E8F0] bg-white transition-[width] duration-200 lg:block',
            sidebarCollapsed ? 'w-[64px]' : 'w-[224px]'
          )}
        >
          {renderSidebarBody(sidebarCollapsed)}
        </aside>

        {/* Accessible Mobile Navigation Drawer */}
        <Dialog.Root open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
          {mobileDrawerOpen && (
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0B1F3A]/30 lg:hidden" />
              <Dialog.Content className="fixed bottom-0 left-0 top-0 z-50 w-[248px] border-r border-[#E2E8F0] bg-white shadow-xl focus:outline-none lg:hidden">
                <Dialog.Title className="sr-only">PRAVAH Navigation</Dialog.Title>
                <Dialog.Description className="sr-only">
                  Navigate across PRAVAH network monitoring views.
                </Dialog.Description>
                {renderSidebarBody(false, true)}
              </Dialog.Content>
            </Dialog.Portal>
          )}
        </Dialog.Root>

        {/* Main Workspace Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Compact Operational Top Bar: Page + Selected DMA + Day/Scenario + Simulation Status + Guided Tour */}
          <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white">
            <div className="flex h-14 items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  className="rounded-md p-1.5 text-[#475569] hover:bg-[#F1F5F9] lg:hidden"
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <h1 className="truncate text-base font-bold tracking-tight text-[#0B1F3A]">
                  {activeNav.title}
                </h1>
              </div>

              {/* Operational Context Controls */}
              <div className="flex shrink-0 items-center gap-2">
                {/* Selected DMA (Desktop/Tablet inline; mobile shown in compact bar below) */}
                <label className="hidden items-center gap-1.5 text-xs text-[#64748B] sm:inline-flex">
                  <span className="font-medium">DMA</span>
                  <select
                    value={zoneScope}
                    onChange={(e) => setZoneScope(e.target.value as ZoneScope)}
                    aria-label="Selected DMA zone"
                    className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 text-xs font-semibold text-[#0B1F3A] hover:border-[#0369A1]"
                  >
                    <option value="ALL">All Zones ({activeZone})</option>
                    <option value="DMA-1">DMA-1 · North Old Town</option>
                    <option value="DMA-2">DMA-2 · Central Market</option>
                    <option value="DMA-3">DMA-3 · South Residential</option>
                  </select>
                </label>

                {/* Scenario / Day */}
                <label className="hidden items-center gap-1.5 text-xs text-[#64748B] md:inline-flex">
                  <span className="font-medium">Cycle</span>
                  <select
                    value={selectedDay}
                    onChange={(e) => setSelectedDay(Number(e.target.value))}
                    aria-label="Selected scenario day"
                    className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2 py-1 font-mono-num text-xs font-semibold text-[#0B1F3A] hover:border-[#0369A1]"
                  >
                    {availableDays.map((day) => {
                      const rec = bundle.mnf_vs_pravah_test_cycles.find(
                        (c) => c.dma_id === activeZone && c.day_index === day
                      )
                      const tag = rec?.has_leak
                        ? 'Leak'
                        : rec?.mnf_pred_leak
                          ? 'MNF FP'
                          : 'Normal'
                      return (
                        <option key={day} value={day}>
                          Day {day} · {tag}
                        </option>
                      )
                    })}
                  </select>
                </label>

                {/* Simulation & Connection Status */}
                <StatusBadge
                  tone={mode === 'live' ? 'ok' : 'warn'}
                  dot
                  className="hidden xl:inline-flex"
                >
                  {mode === 'live' ? 'Live API · WNTR Sim' : 'Offline Snapshot'}
                </StatusBadge>

                {/* Guided Demo Entry Point */}
                <button
                  type="button"
                  onClick={() => startDemo(0)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors',
                    demoOpen
                      ? 'border-[#0369A1] bg-[#F0F9FF] text-[#0369A1]'
                      : 'border-[#CBD5E1] bg-white text-[#0B1F3A] hover:border-[#0369A1] hover:text-[#0369A1]'
                  )}
                >
                  <Compass className="h-3.5 w-3.5 text-[#0369A1]" />
                  <span>Guided Tour</span>
                </button>
              </div>
            </div>

            {/* Compact Mobile Context Strip (DMA + Day + Status without horizontal clipping) */}
            <div className="flex items-center justify-between gap-2 border-t border-[#F1F5F9] bg-[#F8FAFC] px-4 py-1.5 sm:hidden">
              <div className="flex min-w-0 items-center gap-1.5">
                <select
                  value={zoneScope}
                  onChange={(e) => setZoneScope(e.target.value as ZoneScope)}
                  aria-label="Selected DMA zone"
                  className="max-w-[120px] truncate rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-semibold text-[#0B1F3A]"
                >
                  <option value="ALL">All DMAs</option>
                  <option value="DMA-1">DMA-1</option>
                  <option value="DMA-2">DMA-2</option>
                  <option value="DMA-3">DMA-3</option>
                </select>
                <select
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(Number(e.target.value))}
                  aria-label="Selected scenario day"
                  className="max-w-[130px] truncate rounded border border-[#CBD5E1] bg-white px-2 py-1 font-mono-num text-xs font-semibold text-[#0B1F3A]"
                >
                  {availableDays.map((day) => {
                    const rec = bundle.mnf_vs_pravah_test_cycles.find(
                      (c) => c.dma_id === activeZone && c.day_index === day
                    )
                    const tag = rec?.has_leak ? 'Leak' : rec?.mnf_pred_leak ? 'Surge' : 'Normal'
                    return (
                      <option key={day} value={day}>
                        D{day} · {tag}
                      </option>
                    )
                  })}
                </select>
              </div>
              <StatusBadge tone={mode === 'live' ? 'ok' : 'warn'} dot>
                {mode === 'live' ? 'Live' : 'Snapshot'}
              </StatusBadge>
            </div>
          </header>

          {/* Offline Snapshot Advisory Bar (shown only when backend is unreachable) */}
          {mode === 'snapshot' && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-2 text-xs text-[#92400E] sm:px-6 lg:px-8"
            >
              <span className="inline-flex items-center gap-1.5 font-medium">
                <WifiOff className="h-3.5 w-3.5 shrink-0" />
                Offline Snapshot Mode — Live FastAPI backend unreachable; viewing bundled synthetic WNTR benchmark snapshot.
              </span>
              <button
                type="button"
                onClick={loadData}
                className="font-semibold text-[#B45309] underline hover:text-[#78350F]"
              >
                Reconnect
              </button>
            </div>
          )}

          {/* Main Content Area */}
          <main
            id="main-content"
            className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6"
          >
            <Routes>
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
          </main>
        </div>

        {/* Skippable, Replayable 6-Step Guided Walkthrough */}
        <GuidedDemoBar bundle={bundle} />
      </div>
  )
}
