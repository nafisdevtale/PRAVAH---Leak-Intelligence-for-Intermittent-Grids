import { useEffect, useState } from 'react'
import {
  Activity,
  BarChart3,
  Database,
  Droplets,
  Gauge,
  ListOrdered,
  Map as MapIcon,
  Radio,
} from 'lucide-react'
import { bootstrapPravahData } from './lib/api'
import type { AppBootstrapData } from './types/pravah'
import { BenchmarkView } from './views/BenchmarkView'
import { InspectionQueueView } from './views/InspectionQueueView'
import { LiveMapReplayView } from './views/LiveMapReplayView'
import { NoiseStressView } from './views/NoiseStressView'
import { PrvAdvisorView } from './views/PrvAdvisorView'

type NavTab = 'map' | 'benchmark' | 'queue' | 'prv' | 'stress'

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: typeof MapIcon }[] = [
  { id: 'map', label: 'Network Map & Live Replay', shortLabel: 'Live Map', icon: MapIcon },
  { id: 'benchmark', label: 'MNF vs. PRAVAH Benchmark', shortLabel: 'Benchmark', icon: BarChart3 },
  { id: 'queue', label: 'Ranked Inspection Queue', shortLabel: 'Dispatch', icon: ListOrdered },
  { id: 'prv', label: 'PRV Pressure Advisor', shortLabel: 'PRV Advisor', icon: Gauge },
  { id: 'stress', label: 'Noise & Dropout Stress', shortLabel: 'Stress Test', icon: Activity },
]

export default function App() {
  const [data, setData] = useState<AppBootstrapData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<NavTab>('map')
  const [selectedDma, setSelectedDma] = useState<string>('DMA-2')
  const [selectedDay, setSelectedDay] = useState<number>(18)

  useEffect(() => {
    let active = true
    bootstrapPravahData()
      .then((res) => {
        if (active) setData(res)
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to initialize PRAVAH dashboard.')
        }
      })
    return () => {
      active = false
    }
  }, [])

  const handleLocateOnMap = (dmaId: string, dayIndex: number) => {
    setSelectedDma(dmaId)
    setSelectedDay(dayIndex)
    setActiveTab('map')
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] p-6 text-slate-200">
        <div className="max-w-md rounded-xl border border-[#D9402B]/60 bg-[#12172B] p-6 text-center">
          <h1 className="text-base font-bold text-white">Unable to Load PRAVAH Telemetry</h1>
          <p className="mt-2 text-xs text-slate-400">{error}</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B1120] text-slate-300">
        <div className="flex items-center gap-3 rounded-xl border border-[#1F2942] bg-[#12172B] px-5 py-4 text-sm">
          <Droplets className="h-5 w-5 animate-pulse text-[#1E9FBF]" />
          Loading PRAVAH Hydraulic Telemetry...
        </div>
      </div>
    )
  }

  const { bundle, mode, apiBaseUrl, dbDialect } = data

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100">
      {/* Top Civic-Tech Operations Header */}
      <header className="sticky top-0 z-50 border-b border-[#1F2942] bg-[#0B1120]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1E9FBF]/50 bg-[#1E9FBF]/15">
              <Droplets className="h-5 w-5 text-[#1E9FBF]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">PRAVAH</h1>
                <span className="rounded border border-[#253354] bg-[#12172B] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-slate-300">
                  SC-3 · INCURSION 2027
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Leak Intelligence for Intermittent Water Supply Grids · Team Xspark
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="hidden rounded-lg border border-[#1F2942] bg-[#12172B] px-3 py-1.5 font-mono-num text-[11px] text-slate-300 md:block">
              WNTR EPANET 2.2 PDD · 3 DMAs ·{' '}
              <span className="text-[#38BDF8]">
                {(bundle.dataset_summary.sparse_sensor_ratio * 100).toFixed(1)}% Sparse Sensors
              </span>
            </div>

            {mode === 'live' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1F8A3F]/60 bg-[#1F8A3F]/15 px-3 py-1 font-mono-num text-[11px] font-semibold text-emerald-300">
                <Radio className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
                LIVE API ({dbDialect ?? 'DB'})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1E9FBF]/50 bg-[#1E9FBF]/15 px-3 py-1 font-mono-num text-[11px] font-semibold text-[#38BDF8]">
                <Database className="h-3.5 w-3.5 text-[#1E9FBF]" />
                VERIFIED WNTR SNAPSHOT
              </span>
            )}
          </div>
        </div>

        {/* 5 Focused Navigation Tabs */}
        <div className="mx-auto max-w-[1440px] border-t border-[#1A243B] px-4 sm:px-6">
          <nav className="flex gap-1 overflow-x-auto py-1.5" aria-label="Dashboard views">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const isActive = activeTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-[#12172B] text-white ring-1 ring-[#1E9FBF]/60'
                      : 'text-slate-400 hover:bg-[#12172B]/60 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-[#1E9FBF]' : 'text-slate-500'}`} />
                  <span className="hidden sm:inline">{item.label}</span>
                  <span className="sm:hidden">{item.shortLabel}</span>
                </button>
              )
            })}
          </nav>
        </div>
      </header>

      {/* Active View Container */}
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {activeTab === 'map' && (
          <LiveMapReplayView
            bundle={bundle}
            selectedDma={selectedDma}
            selectedDay={selectedDay}
            onSelectCycle={(dmaId, dayIdx) => {
              setSelectedDma(dmaId)
              setSelectedDay(dayIdx)
            }}
          />
        )}
        {activeTab === 'benchmark' && <BenchmarkView bundle={bundle} />}
        {activeTab === 'queue' && (
          <InspectionQueueView bundle={bundle} onLocateOnMap={handleLocateOnMap} />
        )}
        {activeTab === 'prv' && <PrvAdvisorView bundle={bundle} apiBaseUrl={apiBaseUrl} />}
        {activeTab === 'stress' && <NoiseStressView bundle={bundle} />}
      </main>
    </div>
  )
}
