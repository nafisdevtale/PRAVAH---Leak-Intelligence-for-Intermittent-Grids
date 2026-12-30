import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Droplets,
  Gauge,
  MapPin,
  ShieldCheck,
} from 'lucide-react'
import type { DataMode, DemoBundle } from '../types/pravah'
import { cn } from '../lib/cn'
import {
  getMidSteadySupplyStep,
  usePravahStore,
  type ConcreteZone,
} from '../store/usePravahStore'
import {
  AnimatedMetric,
  MotionCard,
  StatusBadge,
  formatAreaLabel,
} from '../components/ui/Primitives'
import {
  CobaltHeroArcCard,
  DayStripBar,
  LiquidTankCylinder,
  MiniSparkline,
  type DayStripItem,
} from '../components/ui/WaterWidgets'
import {
  formatClock12h,
  formatSimulationDateRange,
  formatSupplyWindow12h,
  getSimulationDate,
} from '../lib/datetime'
import { WaterGridMap, type InspectableAsset } from '../components/WaterGridMap'
import { ItemInspectorCard } from '../components/ItemInspectorCard'

export function OverviewView({
  bundle,
  mode,
}: {
  bundle: DemoBundle
  mode: DataMode
}) {
  const navigate = useNavigate()
  const { zoneScope, activeZone, selectedDay, setZoneScope, setSelectedDay, focusZoneDay, startDemo } =
    usePravahStore()
  const [inspected, setInspected] = useState<InspectableAsset | null>(null)

  const prv = bundle.benchmark_comparison.pravah_engine
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const loc = prv.localization
  const ds = bundle.dataset_summary

  const dmaList = useMemo(
    () => Object.values(bundle.dma_zones).sort((a, b) => a.dma_id.localeCompare(b.dma_id)),
    [bundle.dma_zones]
  )

  const activeWaveform = useMemo(() => {
    return (
      bundle.test_cycle_waveforms.find(
        (w) => w.dma_id === activeZone && w.day_index === selectedDay
      ) ??
      bundle.test_cycle_waveforms.find((w) => w.dma_id === activeZone) ??
      bundle.test_cycle_waveforms[0]
    )
  }, [bundle.test_cycle_waveforms, activeZone, selectedDay])

  const activeRecord = useMemo(
    () =>
      bundle.mnf_vs_pravah_test_cycles.find(
        (c) => c.dma_id === activeWaveform.dma_id && c.day_index === activeWaveform.day_index
      ),
    [bundle.mnf_vs_pravah_test_cycles, activeWaveform]
  )

  const midIdx = useMemo(() => getMidSteadySupplyStep(activeWaveform), [activeWaveform])

  const dayStripItems = useMemo<DayStripItem[]>(() => {
    const days = Array.from(new Set(bundle.test_cycle_waveforms.map((w) => w.day_index))).sort(
      (a, b) => a - b
    )
    return days.map((day) => {
      const rows = bundle.mnf_vs_pravah_test_cycles.filter((c) => c.day_index === day)
      const leakRows = rows.filter((c) => c.pravah_pred_leak)
      const scoped =
        zoneScope === 'ALL'
          ? leakRows.length > 0
          : rows.some((c) => c.dma_id === zoneScope && c.pravah_pred_leak)
      return {
        day,
        leakCount: leakRows.length,
        totalLossLDay: leakRows.reduce((s, r) => s + r.pravah_est_leak_volume_l_day, 0),
        activeLeak: scoped,
      }
    })
  }, [bundle, zoneScope])

  const dailyLossSpark = useMemo(
    () => dayStripItems.map((d) => Math.round(d.totalLossLDay / 1000)),
    [dayStripItems]
  )
  const noiseRecallSpark = useMemo(
    () => bundle.noise_dropout_sensitivity.gaussian_noise_sweep.map((r) => r.detection_recall * 100),
    [bundle]
  )
  const confSpark = useMemo(
    () => bundle.ranked_inspection_list.slice(0, 6).map((r) => r.leak_confidence * 100),
    [bundle]
  )

  const totalPrvSavingsLDay = useMemo(
    () => bundle.prv_recommendations.reduce((s, r) => s + r.estimated_water_saved_l_day, 0),
    [bundle.prv_recommendations]
  )
  const totalPrvMonthlyM3 = Math.round((totalPrvSavingsLDay * 30) / 1000)
  const prvSavingsSpark = useMemo(
    () => bundle.prv_recommendations.map((r) => Math.round(r.estimated_water_saved_l_day)),
    [bundle.prv_recommendations]
  )

  const totalQueueLossLDay = useMemo(
    () => bundle.ranked_inspection_list.reduce((s, i) => s + i.est_leak_volume_l_day, 0),
    [bundle.ranked_inspection_list]
  )

  const openOnMap = (zone: ConcreteZone, day: number) => {
    focusZoneDay(zone, day)
    navigate('/map')
  }

  const topIncidents = bundle.ranked_inspection_list.slice(0, 3)

  const isSelectedLeak = activeWaveform.pravah_pred_leak
  const heroArcPercent = isSelectedLeak
    ? (activeRecord?.pravah_confidence ?? 0.89) * 100
    : prv.detection_precision * 100

  const selectedDateInfo = getSimulationDate(
    selectedDay,
    ds.split_timestamp_bounds.train[0]
  )
  const testDateRange = formatSimulationDateRange(
    ds.split_days.test[0],
    ds.split_days.test[1],
    ds.split_timestamp_bounds.train[0]
  )

  return (
    <div className="space-y-5">
      {/* 1. Simple Day Selector Strip */}
      <DayStripBar
        items={dayStripItems}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
        trainStartIso={ds.split_timestamp_bounds.train[0]}
        contextLabel={
          zoneScope === 'ALL'
            ? `Unseen Test · ${testDateRange}`
            : `${bundle.dma_zones[zoneScope]?.name ?? zoneScope} · ${testDateRange}`
        }
      />

      {/* 2. Friendly Aquatic Wave Welcome Banner */}
      <MotionCard className="aquatic-hero-banner p-5 sm:p-7">
        <svg
          viewBox="0 0 1200 320"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="heroRibbonA" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1479FF" stopOpacity="0.22" />
              <stop offset="50%" stopColor="#00C2FF" stopOpacity="0.30" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id="heroRibbonB" x1="1" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#4F5BFF" stopOpacity="0.14" />
            </linearGradient>
          </defs>
          <circle cx="960" cy="48" r="170" fill="url(#heroRibbonB)" />
          <path
            d="M 480 320 C 620 120, 740 240, 890 95 C 1020 -15, 1120 140, 1220 55 L 1220 320 Z"
            fill="url(#heroRibbonA)"
          />
          <path
            d="M 580 320 C 710 185, 845 270, 995 140 C 1090 58, 1155 150, 1230 110 L 1230 320 Z"
            fill="url(#heroRibbonB)"
          />
        </svg>

        <div className="relative z-10">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={mode === 'live' ? 'ok' : 'warn'} dot pulse={mode === 'live'}>
              {mode === 'live' ? 'Live System Ready' : 'Saved Simulation View'}
            </StatusBadge>
            <StatusBadge tone="water">
              {ds.num_dmas} Neighborhoods · Simulated City Grid
            </StatusBadge>
          </div>

          <h1 className="font-display mt-3 max-w-3xl text-2xl font-extrabold leading-tight text-[#0F1B33] sm:text-[32px]">
            Find Hidden Pipe Leaks — Without False Morning Alarms
          </h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-[#384D6B]">
            When morning supply turns on, rooftop water tanks create sudden surges that fool
            traditional monitors. PRAVAH tells normal refills apart from real leaks and shows
            crews which street to check first.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => startDemo(0)}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-r from-[#1479FF] to-[#009DFF] px-5 text-xs font-extrabold text-white shadow-md transition-transform hover:-translate-y-0.5"
              style={{ boxShadow: '0 10px 22px -6px rgba(20, 121, 255, 0.55)' }}
            >
              <Compass className="h-4 w-4" />
              Start 1-Minute Tour
            </button>
            <button
              type="button"
              onClick={() => openOnMap('DMA-1', 20)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/90 bg-white/90 px-4 text-xs font-bold text-[#0F1B33] shadow-xs backdrop-blur-sm transition-colors hover:bg-white"
            >
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              Watch Normal Morning
            </button>
            <button
              type="button"
              onClick={() => openOnMap('DMA-2', 18)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/90 bg-white/90 px-4 text-xs font-bold text-[#E11D48] shadow-xs backdrop-blur-sm transition-colors hover:bg-white"
            >
              <AlertTriangle className="h-4 w-4" />
              See Biggest Leak
            </button>
          </div>

          {/* 4 Clear Human KPI Cards (Zero Acronym Jargon) */}
          <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-white/90 bg-white/90 p-4 shadow-sm backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#526582]">False Alarms Avoided</span>
                <span className="rounded-full bg-[#E8FBF3] px-2 py-0.5 text-[11px] font-extrabold text-[#059669]">
                  0 false alerts
                </span>
              </div>
              <div className="mt-2.5 flex items-end justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[28px] font-extrabold leading-none tracking-tight text-[#0F1B33]">
                    <AnimatedMetric value={prv.detection_precision * 100} decimals={0} suffix="%" />
                  </div>
                  <div className="mt-1.5 text-[12px] font-medium text-[#647896]">
                    Old check was {(mnf.detection_precision * 100).toFixed(0)}% · 5-day test
                  </div>
                </div>
                <MiniSparkline values={confSpark} kind="line" color="#10B981" />
              </div>
            </div>

            <div className="rounded-2xl border border-white/90 bg-white/90 p-4 shadow-sm backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#526582]">Real Leaks Found</span>
                <span className="rounded-full bg-[#EAF3FF] px-2 py-0.5 text-[11px] font-extrabold text-[#1479FF]">
                  All caught
                </span>
              </div>
              <div className="mt-2.5 flex items-end justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[28px] font-extrabold leading-none tracking-tight text-[#0F1B33]">
                    {prv.confusion_matrix.tp}{' '}
                    <span className="text-sm font-semibold text-[#647896]">
                      of {loc.num_true_leaks}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[12px] font-medium text-[#647896]">
                    100% caught across unseen days
                  </div>
                </div>
                <MiniSparkline values={dailyLossSpark} kind="bars" color="#1479FF" />
              </div>
            </div>

            <div className="rounded-2xl border border-white/90 bg-white/90 p-4 shadow-sm backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#526582]">Right Street Pinpointed</span>
                <span className="rounded-full bg-[#EAF3FF] px-2 py-0.5 text-[11px] font-extrabold text-[#005CE6]">
                  Fast dispatch
                </span>
              </div>
              <div className="mt-2.5 flex items-end justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[28px] font-extrabold leading-none tracking-tight text-[#0F1B33]">
                    <AnimatedMetric value={loc.area_top2_accuracy * 100} decimals={0} suffix="%" />
                  </div>
                  <div className="mt-1.5 text-[12px] font-medium text-[#647896]">
                    Sensors on 31% of junctions
                  </div>
                </div>
                <MiniSparkline values={noiseRecallSpark} kind="line" color="#00B8F4" />
              </div>
            </div>

            <div className="rounded-2xl border border-white/90 bg-white/90 p-4 shadow-sm backdrop-blur-md">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#526582]">Daily Water Recoverable</span>
                <span className="rounded-full bg-[#E8FBF3] px-2 py-0.5 text-[11px] font-extrabold text-[#059669]">
                  Taps stay safe
                </span>
              </div>
              <div className="mt-2.5 flex items-end justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[28px] font-extrabold leading-none tracking-tight text-[#0F1B33]">
                    <AnimatedMetric value={totalPrvSavingsLDay} locale />
                    <span className="ml-1 text-xs font-semibold text-[#647896]">L/day</span>
                  </div>
                  <div className="mt-1.5 text-[12px] font-medium text-[#647896]">
                    {totalPrvMonthlyM3.toLocaleString()} m³/mo safe pressure recovery
                  </div>
                </div>
                <MiniSparkline values={prvSavingsSpark} kind="bars" color="#4F5BFF" />
              </div>
            </div>
          </div>
        </div>
      </MotionCard>

      {/* 3. Main Bento Grid (Equal-Height Columns on Desktop) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-stretch">
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-8">
          <MotionCard delay={0.05}>
            <WaterGridMap
              bundle={bundle}
              zoneScope={zoneScope}
              activeZone={activeZone}
              onSelectZone={setZoneScope}
              onInspect={setInspected}
              selectedAssetId={inspected?.id ?? null}
              currentPhase={activeWaveform.phases[midIdx] ?? 'PRESSURIZED'}
              leakActive={isSelectedLeak}
              top1AreaId={activeWaveform.top1_area_id}
              top2AreaId={activeWaveform.top2_area_id}
              top1PipeId={activeRecord?.pravah_top1_pipe_id ?? ''}
              top2PipeId={activeRecord?.pravah_top2_pipe_id ?? ''}
              sensorDrops={activeWaveform.sensor_pressure_drops_m}
              currentInletP={activeWaveform.inlet_pressure_m[midIdx] ?? 0}
              currentTailP={activeWaveform.tail_pressure_m[midIdx] ?? 0}
              currentFlowLps={activeWaveform.flow_inlet_lps[midIdx] ?? 0}
              currentDate={selectedDateInfo.monthDay}
              currentTime={formatClock12h(activeWaveform.timestamps[midIdx] ?? '')}
              heightClassName="h-[390px] sm:h-[465px]"
            />
          </MotionCard>

          {/* 3 Animated Neighborhood Tanks (Spotlight Target for Tour Step 1) */}
          <div data-tour-target="district-tanks" className="flex flex-1 flex-col">
            <MotionCard delay={0.1} className="aqua-card flex flex-1 flex-col justify-between p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-[16px] font-extrabold text-[#0F1B33]">
                    Neighborhood Water Health · {selectedDateInfo.fullDate}
                  </h2>
                  <p className="text-xs text-[#647896]">
                    Tap any neighborhood tank to focus the map above and check its morning status.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openOnMap(activeZone, selectedDay)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#1479FF] px-3 py-1 text-xs font-bold text-white shadow-xs hover:bg-[#005CE6]"
                  >
                    Open Live Map
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/pressure')}
                    className="inline-flex items-center gap-1 rounded-full bg-[#EAF3FF] px-3 py-1 text-xs font-bold text-[#1479FF] hover:bg-[#DCEBFF]"
                  >
                    <Gauge className="h-3.5 w-3.5" />
                    Save Water Now
                  </button>
                </div>
              </div>

              <div className="mt-4 grid flex-1 grid-cols-1 gap-4 sm:grid-cols-3">
                {dmaList.map((dma) => {
                  const cycle = bundle.mnf_vs_pravah_test_cycles.find(
                    (c) => c.dma_id === dma.dma_id && c.day_index === selectedDay
                  )
                  const rec = bundle.prv_recommendations.find((r) => r.dma_id === dma.dma_id)
                  const hasLeak = Boolean(cycle?.pravah_pred_leak)
                  const active = zoneScope === dma.dma_id
                  const fillPct = hasLeak
                    ? Math.max(
                        32,
                        Math.round(
                          100 -
                            Math.min(58, (cycle?.pravah_est_leak_volume_l_day ?? 30000) / 1100)
                        )
                      )
                    : rec
                      ? Math.round((rec.recommended_prv_setpoint_m / rec.current_prv_setpoint_m) * 100)
                      : 78
                  const supplyWindow = formatSupplyWindow12h(
                    dma.nominal_start_min,
                    dma.nominal_duration_min
                  )

                  return (
                    <div
                      key={dma.dma_id}
                      className={cn(
                        'flex flex-col items-center rounded-2xl border p-4 transition-all',
                        active
                          ? 'border-[#1479FF] bg-[#F3F8FF] shadow-sm'
                          : 'border-[#E6EEF8] bg-[#FAFDFE] hover:border-[#BFD7FA]'
                      )}
                    >
                      <div className="mb-2 flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#0F1B33]">{dma.name}</span>
                        <StatusBadge tone={hasLeak ? 'crit' : 'ok'} dot>
                          {hasLeak ? 'Leak' : 'Healthy'}
                        </StatusBadge>
                      </div>

                      <LiquidTankCylinder
                        percent={fillPct}
                        tone={hasLeak ? 'crit' : dma.dma_id === 'DMA-1' ? 'water' : 'ok'}
                        label={`${dma.num_households} homes`}
                        sublabel={
                          hasLeak && cycle
                            ? `${Math.round(cycle.pravah_est_leak_volume_l_day).toLocaleString()} L/day lost`
                            : rec
                              ? `Save ${Math.round(rec.estimated_water_saved_l_day).toLocaleString()} L/day`
                              : 'All clear'
                        }
                        height={132}
                        onClick={() => setZoneScope(dma.dma_id as ConcreteZone)}
                        active={active}
                      />

                      <div className="mt-2.5 flex w-full items-center justify-between border-t border-[#E6EEF8] pt-2 text-[11px] text-[#647896]">
                        <span className="font-mono-num whitespace-nowrap">
                          {supplyWindow}
                        </span>
                        <button
                          type="button"
                          onClick={() => openOnMap(dma.dma_id as ConcreteZone, selectedDay)}
                          className="group inline-flex items-center gap-1 font-bold text-[#1479FF] hover:underline"
                        >
                          Inspect
                          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </MotionCard>
          </div>
        </div>

        {/* Right 4 Columns */}
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-4">
          <MotionCard delay={0.08}>
            <CobaltHeroArcCard
              title={isSelectedLeak ? 'Leak Detected' : 'All Clear'}
              pillText={isSelectedLeak ? `${heroArcPercent.toFixed(0)}% sure` : 'Healthy'}
              subtitle={
                isSelectedLeak
                  ? `${activeWaveform.dma_name} (${selectedDateInfo.compactLabel}) has a confirmed leak in ${formatAreaLabel(activeWaveform.top1_area_id).replace(' Sector', '')}.`
                  : `${activeWaveform.dma_name} (${selectedDateInfo.compactLabel}) is refilling normally with zero broken-pipe signals.`
              }
              valueText={
                isSelectedLeak && activeRecord
                  ? `${(activeRecord.pravah_est_leak_volume_l_day / 1000).toFixed(1)}k`
                  : '0'
              }
              unitText={isSelectedLeak ? 'Liters / day lost' : 'False alarms'}
              percent={heroArcPercent}
              tone={isSelectedLeak ? 'coral' : 'cobalt'}
              footer={
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs">
                  <span>
                    {activeWaveform.dma_name} · {selectedDateInfo.monthDay}, 2027
                  </span>
                  <button
                    type="button"
                    onClick={() => openOnMap(activeZone, selectedDay)}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-[#0F1B33] hover:bg-[#EAF3FF]"
                  >
                    Watch Cycle
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              }
            />
          </MotionCard>

          <MotionCard delay={0.12} className="aqua-card flex flex-1 flex-col justify-between p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-[16px] font-extrabold text-[#0F1B33]">
                  Fix These First
                </h2>
                <p className="text-xs text-[#647896]">
                  Biggest leaks across {Math.round(totalQueueLossLDay).toLocaleString()} L/day at risk
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/repairs')}
                className="group inline-flex items-center gap-1 text-xs font-bold text-[#1479FF] hover:underline"
              >
                See all {bundle.ranked_inspection_list.length}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </button>
            </div>

            <div className="mt-4 flex flex-1 flex-col justify-between gap-2.5">
              {topIncidents.map((item) => {
                const critical = item.priority_tier === 'CRITICAL'
                const confPct = Math.round(item.leak_confidence * 100)
                return (
                  <div
                    key={`${item.dma_id}-${item.day_index}`}
                    className="group rounded-2xl border border-[#EDF3FA] bg-[#FAFDFE] p-3 transition-colors hover:border-[#BFD7FA] hover:bg-[#F3F8FF]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono-num text-xs font-extrabold',
                            critical
                              ? 'bg-[#FFEDF1] text-[#E11D48]'
                              : 'bg-[#FFF6E6] text-[#C26A00]'
                          )}
                        >
                          #{item.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-bold text-[#0F1B33]">
                            {formatAreaLabel(item.top1_suspect_area).replace(' Sector', '')} ·{' '}
                            {item.dma_name}
                          </div>
                          <div className="whitespace-nowrap font-mono-num text-[11.5px] text-[#647896]">
                            {getSimulationDate(item.day_index, ds.split_timestamp_bounds.train[0]).compactLabel} ·{' '}
                            <strong className="font-bold text-[#0F1B33]">
                              {Math.round(item.est_leak_volume_l_day).toLocaleString()} L/day
                            </strong>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openOnMap(item.dma_id as ConcreteZone, item.day_index)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EAF3FF] px-2.5 py-1 text-[11px] font-bold text-[#1479FF] transition-colors group-hover:bg-[#1479FF] group-hover:text-white"
                      >
                        <MapPin className="h-3 w-3" />
                        Locate
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E5EFFB]">
                        <div
                          className={cn(
                            'h-full rounded-full',
                            critical
                              ? 'bg-gradient-to-r from-[#FF4D6D] to-[#E11D48]'
                              : 'bg-gradient-to-r from-[#FBBF24] to-[#D97706]'
                          )}
                          style={{ width: `${confPct}%` }}
                        />
                      </div>
                      <span className="font-mono-num text-[10.5px] font-bold text-[#526582]">
                        {confPct}% sure
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </MotionCard>

          <MotionCard
            delay={0.16}
            className="rounded-3xl border border-[#C6DFFB] bg-gradient-to-br from-[#E4F1FF] via-[#EEF6FF] to-[#DFECFF] p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-white text-[#1479FF] shadow-xs">
                  <Droplets className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="font-display text-[14px] font-extrabold text-[#0F1B33]">
                    Quick Water Savings
                  </div>
                  <div className="font-mono-num text-[11px] font-bold text-[#059669]">
                    {totalPrvMonthlyM3.toLocaleString()} m³/mo safe recovery
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono-num text-xl font-extrabold leading-none text-[#005CE6]">
                  {Math.round(totalPrvSavingsLDay).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[10.5px] font-bold text-[#425470]">L/day saved</div>
              </div>
            </div>
            <p className="mt-2.5 text-xs font-medium leading-relaxed text-[#526582]">
              Lower valve pressure gently while keeping upstairs taps ≥ 12 m.
            </p>
            <button
              type="button"
              onClick={() => navigate('/pressure')}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-white py-2 text-xs font-extrabold text-[#1479FF] shadow-xs transition-all hover:bg-[#1479FF] hover:text-white"
            >
              Adjust Pressure Valves
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </MotionCard>
        </div>
      </div>

      <ItemInspectorCard asset={inspected} onClose={() => setInspected(null)} />
    </div>
  )
}
