import { AlertTriangle, CheckCircle2, Cpu, Droplets, Gauge, GitBranch } from 'lucide-react'
import { SlideOverDrawer } from './ui/Primitives'
import type { InspectedEntity } from '../store/usePravahStore'
import type { LocalizedEvent, TestCycleRecord } from '../types/pravah'

interface EntityInspectorDrawerProps {
  entity: InspectedEntity | null
  onClose: () => void
  activeRecord: TestCycleRecord | undefined
  localizedEvent: LocalizedEvent | undefined
  leakActive: boolean
}

export function EntityInspectorDrawer({
  entity,
  onClose,
  activeRecord,
  localizedEvent,
  leakActive,
}: EntityInspectorDrawerProps) {
  if (!entity) return null

  const p = entity.properties
  const isPipe = entity.kind === 'pipe'
  const isSameDma = activeRecord?.dma_id === entity.dmaId

  const rankedPipe =
    isPipe && leakActive && isSameDma
      ? localizedEvent?.ranked_pipes.find((rp) => rp.pipe_id === entity.id)
      : undefined
  const rankedArea =
    isPipe && leakActive && isSameDma
      ? localizedEvent?.ranked_areas.find((ra) => ra.area_id === entity.areaId)
      : undefined

  const isTop1Area = Boolean(leakActive && isSameDma && rankedArea?.rank === 1)
  const isTop2Area = Boolean(leakActive && isSameDma && rankedArea?.rank === 2)

  return (
    <SlideOverDrawer
      open={Boolean(entity)}
      onClose={onClose}
      title={entity.id}
      subtitle={`${entity.dmaId} · ${isPipe ? `Pipe Segment (${entity.areaId ?? 'Feeder'})` : 'Hydraulic Network Node'}`}
    >
      <div className="space-y-4 text-[13px]">
        {/* Status Banner */}
        {isPipe ? (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 ${
              isTop1Area
                ? 'border-[#F43F5E]/50 bg-[#F43F5E]/12 text-rose-100'
                : isTop2Area
                  ? 'border-[#FBBF24]/50 bg-[#FBBF24]/12 text-amber-100'
                  : 'border-[#34D399]/35 bg-[#34D399]/10 text-emerald-100'
            }`}
          >
            {isTop1Area || isTop2Area ? (
              <AlertTriangle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isTop1Area ? 'text-[#F43F5E]' : 'text-[#FBBF24]'
                }`}
              />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#34D399]" />
            )}
            <div>
              <div className="font-semibold">
                {isTop1Area
                  ? 'Top-1 Localized Suspect Branch'
                  : isTop2Area
                    ? 'Top-2 Secondary Suspect Branch'
                    : 'Nominal Operating Segment'}
              </div>
              <p className="mt-0.5 text-xs text-white/75">
                {isTop1Area && activeRecord
                  ? `Highest pressure-sensitivity cosine match (${rankedArea?.cosine_similarity.toFixed(3)}). Dispatch field acoustic crew here first.`
                  : isTop2Area
                    ? `Secondary candidate sector (cos = ${rankedArea?.cosine_similarity.toFixed(3)}). Inspect if Top-1 is clear.`
                    : 'No localized headloss anomaly linked to this pipe on the selected supply cycle.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 p-3.5 text-cyan-100">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" />
            <div>
              <div className="font-semibold">
                {p.is_inlet
                  ? 'DMA Inlet Flow & PRV Meter'
                  : p.is_critical_tail
                    ? 'Sparse Pressure Logger · Critical Tail Point'
                    : p.is_pressure_sensor
                      ? 'Sparse Pressure Logger'
                      : 'Unmonitored Demand Junction'}
              </div>
              <p className="mt-0.5 text-xs text-white/75">
                {p.is_pressure_sensor
                  ? 'Continuously feeds 5-min pressure residuals into PRAVAH’s cosine-similarity localizer.'
                  : 'Uninstrumented node — hydraulic behavior inferred via WNTR sensitivity physics.'}
              </p>
            </div>
          </div>
        )}

        {/* Pipe Specific Telemetry & Specs */}
        {isPipe ? (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">Diameter</div>
                <div className="mt-1 font-mono-num text-base font-semibold text-white">
                  {p.diameter_mm ? `${String(p.diameter_mm)} mm` : '200 mm'}
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">Length</div>
                <div className="mt-1 font-mono-num text-base font-semibold text-white">
                  {p.length_m ? `${String(p.length_m)} m` : 'Inlet Feeder'}
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">Material / Hazen-Williams C</div>
                <div className="mt-1 font-mono-num text-sm font-semibold text-white">
                  {String(p.material ?? 'DI')} · C = {String(p.roughness ?? 120)}
                </div>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">FAVAD Exponent N₁</div>
                <div className="mt-1 font-mono-num text-base font-semibold text-[#22D3EE]">
                  {p.favad_n1 ? Number(p.favad_n1).toFixed(2) : '1.05'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/8 bg-[#090C12] p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#A3B1C6]">
                <GitBranch className="h-3.5 w-3.5 text-[#22D3EE]" />
                Connectivity
              </div>
              <div className="mt-2 font-mono-num text-sm text-white">
                {String(p.start_node ?? '—')} → {String(p.end_node ?? '—')}
              </div>
            </div>

            {(isTop1Area || isTop2Area) && activeRecord && (
              <div className="rounded-xl border border-[#F43F5E]/35 bg-[#090C12] p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F43F5E]">
                  <Droplets className="h-3.5 w-3.5" />
                  Estimated Zone Water Loss
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-xs text-[#A3B1C6]">Hourly Rate</div>
                    <div className="font-mono-num text-lg font-bold text-white">
                      {Math.round(activeRecord.pravah_est_leak_rate_lph).toLocaleString()} L/hr
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#A3B1C6]">Daily Loss</div>
                    <div className="font-mono-num text-lg font-bold text-[#F43F5E]">
                      {Math.round(activeRecord.pravah_est_leak_volume_l_day).toLocaleString()} L/day
                    </div>
                  </div>
                </div>
                {rankedPipe && (
                  <div className="mt-2.5 border-t border-white/8 pt-2.5 font-mono-num text-xs text-[#A3B1C6]">
                    Pipe-level similarity rank: <span className="text-white">#{rankedPipe.rank}</span>{' '}
                    (cos = {rankedPipe.cosine_similarity.toFixed(4)})
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* Node Specific Telemetry & Specs */
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
              <div className="text-xs text-[#A3B1C6]">Elevation</div>
              <div className="mt-1 font-mono-num text-base font-semibold text-white">
                {Number(p.elevation_m ?? 10).toFixed(1)} m
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
              <div className="text-xs text-[#A3B1C6]">Instrumentation</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#22D3EE]">
                {p.is_pressure_sensor ? 'Active Logger' : 'Unmonitored'}
              </div>
            </div>
            {typeof p.live_pressure_m === 'number' && (
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="flex items-center gap-1 text-xs text-[#A3B1C6]">
                  <Gauge className="h-3.5 w-3.5 text-[#22D3EE]" /> Replay Pressure
                </div>
                <div className="mt-1 font-mono-num text-base font-semibold text-white">
                  {Number(p.live_pressure_m).toFixed(1)} m
                </div>
              </div>
            )}
            {typeof p.pressure_drop_m === 'number' && (
              <div className="rounded-xl border border-white/8 bg-[#090C12] p-3">
                <div className="text-xs text-[#A3B1C6]">Residual ΔP Drop</div>
                <div
                  className={`mt-1 font-mono-num text-base font-semibold ${
                    Number(p.pressure_drop_m) >= 0.75
                      ? 'text-[#F43F5E]'
                      : Number(p.pressure_drop_m) >= 0.35
                        ? 'text-[#FBBF24]'
                        : 'text-[#34D399]'
                  }`}
                >
                  {Number(p.pressure_drop_m) >= 0 ? '+' : ''}
                  {Number(p.pressure_drop_m).toFixed(2)} m
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </SlideOverDrawer>
  )
}
