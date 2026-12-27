import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Compass, MapPin } from 'lucide-react'
import { ItemInspectorCard } from '../components/ItemInspectorCard'
import { WaterGridMap } from '../components/WaterGridMap'
import { KpiTile, StatusBadge, formatAreaLabel } from '../components/ui/Primitives'
import {
  getMidSteadySupplyStep,
  usePravahStore,
  type ConcreteZone,
} from '../store/usePravahStore'
import type { DemoBundle } from '../types/pravah'

interface OverviewViewProps {
  bundle: DemoBundle
}

function fmtWindow(startMin: number, durationMin: number): string {
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return `${fmt(startMin)}–${fmt(startMin + durationMin)}`
}

export function OverviewView({ bundle }: OverviewViewProps) {
  const navigate = useNavigate()
  const {
    zoneScope,
    activeZone,
    selectedDay,
    inspectedItem,
    setActiveZone,
    setInspectedItem,
    focusZoneDay,
    startDemo,
  } = usePravahStore()

  const ds = bundle.dataset_summary
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const prv = bundle.benchmark_comparison.pravah_engine
  const loc = prv.localization

  const totalPrvSavedLDay = bundle.prv_recommendations.reduce(
    (s, r) => s + r.estimated_water_saved_l_day,
    0
  )
  const totalPrvSavedM3Mo = bundle.prv_recommendations.reduce(
    (s, r) => s + r.estimated_water_saved_m3_month,
    0
  )

  const activeWaveform = useMemo(
    () =>
      bundle.test_cycle_waveforms.find(
        (w) => w.dma_id === activeZone && w.day_index === selectedDay
      ) ?? bundle.test_cycle_waveforms[0],
    [bundle.test_cycle_waveforms, activeZone, selectedDay]
  )

  const midIdx = useMemo(() => getMidSteadySupplyStep(activeWaveform), [activeWaveform])

  const activeRecord = useMemo(
    () =>
      bundle.mnf_vs_pravah_test_cycles.find(
        (c) => c.dma_id === activeWaveform.dma_id && c.day_index === activeWaveform.day_index
      ),
    [bundle.mnf_vs_pravah_test_cycles, activeWaveform.dma_id, activeWaveform.day_index]
  )

  const localizedEvent = useMemo(
    () =>
      bundle.localized_events.find(
        (e) => e.dma_id === activeWaveform.dma_id && e.day_index === activeWaveform.day_index
      ),
    [bundle.localized_events, activeWaveform.dma_id, activeWaveform.day_index]
  )

  const topIncidents = bundle.ranked_inspection_list.slice(0, 5)
  const totalQueueLossLDay = bundle.ranked_inspection_list.reduce(
    (s, i) => s + i.est_leak_volume_l_day,
    0
  )

  const zones = Object.values(bundle.dma_zones).map((zone) => {
    const rec = bundle.mnf_vs_pravah_test_cycles.find(
      (c) => c.dma_id === zone.dma_id && c.day_index === selectedDay
    )
    const prvRec = bundle.prv_recommendations.find((r) => r.dma_id === zone.dma_id)
    return {
      id: zone.dma_id as ConcreteZone,
      name: zone.name,
      households: zone.num_households,
      window: fmtWindow(zone.nominal_start_min, zone.nominal_duration_min),
      sensors: zone.sensor_node_ids.length,
      hasLeak: Boolean(rec?.pravah_pred_leak),
      mnfFalsePositive: Boolean(rec && !rec.has_leak && rec.mnf_pred_leak),
      estLossLDay: rec?.pravah_est_leak_volume_l_day ?? 0,
      prvSavingsLDay: prvRec?.estimated_water_saved_l_day ?? 0,
    }
  })

  const openOnMap = (zone: ConcreteZone, day: number) => {
    focusZoneDay(zone, day)
    navigate('/map')
  }

  const inspectedZoneName = inspectedItem
    ? (bundle.dma_zones[inspectedItem.dmaId]?.name ?? inspectedItem.dmaId)
    : ''

  return (
    <div className="space-y-5">
      {/* Compact Evaluation Context + Guided Demo Entry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-[#334155]">
            Intermittent water network leak detection & sparse-sensor localization across{' '}
            <span className="font-semibold text-[#0B1F3A]">{ds.num_dmas} municipal DMAs</span>.
          </p>
          <p className="mt-0.5 font-mono-num text-xs text-[#64748B]">
            Synthetic WNTR PDD · Unseen Test Days {ds.split_days.test[0]}–{ds.split_days.test[1]} (
            {bundle.mnf_vs_pravah_test_cycles.length} cycles: {loc.num_true_leaks} leaks,{' '}
            {bundle.mnf_vs_pravah_test_cycles.length - loc.num_true_leaks} clean)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => startDemo(0)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0369A1] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#075985]"
          >
            <Compass className="h-3.5 w-3.5" />
            Start 6-Step Guided Tour
          </button>
          <button
            type="button"
            onClick={() => openOnMap('DMA-1', 20)}
            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#334155] transition-colors hover:border-[#0369A1] hover:text-[#0369A1]"
          >
            False Alarm Avoided (D20)
          </button>
        </div>
      </div>

      {/* Compact Non-Duplicated 4-KPI Summary Strip (explicit units + context) */}
      <section
        aria-label="Key evaluation indicators"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiTile
          label="Detection Precision (Test)"
          value={(prv.detection_precision * 100).toFixed(1)}
          unit="%"
          context={`vs ${(mnf.detection_precision * 100).toFixed(1)}% MNF · ${prv.confusion_matrix.fp} FP / ${prv.confusion_matrix.tp} TP`}
          tone="ok"
        />
        <KpiTile
          label="Sector Top-2 Pinpoint"
          value={(loc.area_top2_accuracy * 100).toFixed(1)}
          unit="%"
          context={`Pipe Top-2: ${(loc.pipe_top2_accuracy * 100).toFixed(1)}% · ${ds.num_pressure_sensors}/${ds.num_demand_junctions} sensors`}
          tone="info"
        />
        <KpiTile
          label="Water-Loss Error (MAPE)"
          value={prv.water_loss_error.leak_events_mape_pct.toFixed(1)}
          unit="%"
          context={`vs ${mnf.water_loss_error.leak_events_mape_pct.toFixed(1)}% MNF · ${Math.round(prv.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/d MAE`}
        />
        <KpiTile
          label="Safe PRV Recovery"
          value={Math.round(totalPrvSavedLDay).toLocaleString()}
          unit="L/day"
          context={`${Math.round(totalPrvSavedM3Mo).toLocaleString()} m³/mo · tail head ≥ 12.0 m`}
          tone="ok"
        />
      </section>

      {/* Primary Hero Workspace: Interactive Network Map + Prioritized Incident Panel */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_376px]">
        <div className="min-w-0">
          <WaterGridMap
            bundle={bundle}
            zoneScope={zoneScope}
            activeZone={activeZone}
            onSelectZone={(z) => setActiveZone(z)}
            onInspect={(item) => setInspectedItem(item)}
            selectedAssetId={inspectedItem?.id}
            currentPhase={activeWaveform.phases[midIdx] ?? 'PRESSURIZED'}
            leakActive={activeWaveform.pravah_pred_leak}
            top1AreaId={activeWaveform.top1_area_id}
            top2AreaId={activeWaveform.top2_area_id}
            top1PipeId={activeRecord?.pravah_top1_pipe_id ?? ''}
            top2PipeId={activeRecord?.pravah_top2_pipe_id ?? ''}
            sensorDrops={activeWaveform.sensor_pressure_drops_m}
            currentInletP={activeWaveform.inlet_pressure_m[midIdx] ?? 0}
            currentTailP={activeWaveform.tail_pressure_m[midIdx] ?? 0}
            heightClassName="h-[380px] sm:h-[450px]"
            headerExtra={
              <button
                type="button"
                onClick={() => openOnMap(activeZone, selectedDay)}
                className="ml-1 inline-flex items-center gap-1 rounded-md bg-[#0B1F3A] px-2.5 py-0.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#0369A1]"
              >
                Full Replay
                <ArrowRight className="h-3 w-3" />
              </button>
            }
          />
        </div>

        {/* Prioritized Incident Panel */}
        <aside className="panel flex min-w-0 flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#0B1F3A]">Prioritized Incidents</h2>
              <p className="font-mono-num text-xs text-[#64748B]">
                {bundle.ranked_inspection_list.length} alerts ·{' '}
                {Math.round(totalQueueLossLDay).toLocaleString()} L/d total
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/repairs')}
              className="shrink-0 text-xs font-semibold text-[#0369A1] hover:underline"
            >
              All {bundle.ranked_inspection_list.length} →
            </button>
          </div>

          <div className="flex-1 divide-y divide-[#F1F5F9]">
            {topIncidents.map((item) => {
              const critical = item.priority_tier === 'CRITICAL'
              const isSelected =
                item.dma_id === activeZone && item.day_index === selectedDay
              return (
                <div
                  key={`${item.dma_id}-${item.day_index}`}
                  className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                    isSelected ? 'bg-[#F0F9FF]' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xs font-bold text-[#64748B]">
                        #{item.rank}
                      </span>
                      <span className="truncate text-[13px] font-semibold text-[#0B1F3A]">
                        {formatAreaLabel(item.top1_suspect_area)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
                      <StatusBadge tone={critical ? 'crit' : 'warn'}>
                        {critical ? 'Critical' : 'High'}
                      </StatusBadge>
                      <span className="font-mono-num">
                        {item.dma_id} · D{item.day_index}
                      </span>
                      <span className="font-mono-num">
                        · {(item.leak_confidence * 100).toFixed(0)}% conf
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="font-mono-num text-xs font-bold text-[#0B1F3A]">
                      {Math.round(item.est_leak_volume_l_day).toLocaleString()} L/d
                    </div>
                    <button
                      type="button"
                      onClick={() => openOnMap(item.dma_id as ConcreteZone, item.day_index)}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#0369A1] hover:underline"
                    >
                      <MapPin className="h-3 w-3" />
                      Inspect
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </aside>
      </section>

      {/* District Summary Strip for Selected Day */}
      <section aria-label="District status for selected day">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            District Status · Day {selectedDay}
          </h2>
          <button
            type="button"
            onClick={() => navigate('/pressure')}
            className="text-xs font-semibold text-[#0369A1] hover:underline"
          >
            Pressure Advisor →
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {zones.map((z) => {
            const focused = z.id === activeZone
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => setActiveZone(z.id)}
                className={`panel min-w-0 p-4 text-left transition-colors ${
                  focused
                    ? 'border-[#0369A1] ring-1 ring-[#0369A1]/25'
                    : 'hover:border-[#94A3B8]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[#0B1F3A]">
                      {z.id} · {z.name}
                    </div>
                    <div className="mt-0.5 font-mono-num text-xs text-[#64748B]">
                      {z.households} homes · {z.window} · {z.sensors} loggers
                    </div>
                  </div>
                  <StatusBadge
                    tone={z.hasLeak ? 'crit' : z.mnfFalsePositive ? 'info' : 'ok'}
                    dot
                  >
                    {z.hasLeak ? 'Leak' : z.mnfFalsePositive ? 'MNF FP Avoided' : 'Nominal'}
                  </StatusBadge>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#F1F5F9] pt-2.5 text-xs">
                  <span className="text-[#64748B]">
                    {z.hasLeak ? 'Est. Daily Loss' : 'Optimal PRV Cut'}
                  </span>
                  <span
                    className={`font-mono-num font-bold ${
                      z.hasLeak ? 'text-[#B91C1C]' : 'text-[#047857]'
                    }`}
                  >
                    {z.hasLeak
                      ? `${Math.round(z.estLossLDay).toLocaleString()} L/d`
                      : `${Math.round(z.prvSavingsLDay).toLocaleString()} L/d saved`}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <ItemInspectorCard
        item={inspectedItem}
        zoneName={inspectedZoneName}
        onClose={() => setInspectedItem(null)}
        activeRecord={activeRecord}
        localizedEvent={localizedEvent}
        leakActive={activeWaveform.pravah_pred_leak}
      />
    </div>
  )
}
