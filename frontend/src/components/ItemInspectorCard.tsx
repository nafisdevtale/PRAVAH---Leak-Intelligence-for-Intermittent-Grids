import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { StatusBadge, formatAreaLabel } from './ui/Primitives'
import type { InspectedItem } from '../store/usePravahStore'
import type { LocalizedEvent, TestCycleRecord } from '../types/pravah'

interface ItemInspectorCardProps {
  item: InspectedItem | null
  zoneName: string
  onClose: () => void
  activeRecord: TestCycleRecord | undefined
  localizedEvent: LocalizedEvent | undefined
  leakActive: boolean
}

export function ItemInspectorCard({
  item,
  zoneName,
  onClose,
  activeRecord,
  localizedEvent,
  leakActive,
}: ItemInspectorCardProps) {
  const p = item?.properties ?? {}
  const isPipe = item?.kind === 'pipe'
  const isSameZone = activeRecord?.dma_id === item?.dmaId
  const rankedArea =
    item && isPipe && leakActive && isSameZone
      ? localizedEvent?.ranked_areas.find((a) => a.area_id === item.areaId)
      : undefined
  const isTop1 = Boolean(rankedArea?.rank === 1)
  const isTop2 = Boolean(rankedArea?.rank === 2)

  return (
    <Dialog.Root open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      {item && (
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0B1F3A]/20" />
          <Dialog.Content className="fixed bottom-3 right-3 top-3 z-50 flex w-[min(372px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-xl focus:outline-none">
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-4">
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-[#64748B]">
                  {item.dmaId} · {zoneName}
                </div>
                <Dialog.Title className="mt-0.5 truncate text-base font-bold text-[#0B1F3A]">
                  {isPipe ? formatAreaLabel(item.areaId ?? 'Main Feeder') : 'Network Junction'}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 font-mono-num text-xs text-[#64748B]">
                  Asset ID: {item.id}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-md p-1.5 text-[#64748B] transition-colors hover:bg-[#E2E8F0] hover:text-[#0B1F3A]"
                  aria-label="Close asset inspector"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <div className="flex-1 divide-y divide-[#E2E8F0] overflow-y-auto px-5 text-sm">
              {isPipe ? (
                <>
                  <div className="flex items-center justify-between py-4">
                    <span className="text-xs font-semibold text-[#64748B]">Inspection Status</span>
                    <StatusBadge tone={isTop1 ? 'crit' : isTop2 ? 'warn' : 'ok'} dot>
                      {isTop1 ? '#1 Primary Suspect' : isTop2 ? '#2 Secondary Suspect' : 'Nominal'}
                    </StatusBadge>
                  </div>

                  <dl className="divide-y divide-[#F1F5F9] py-1 text-[13px]">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">Pipe Identifier</dt>
                      <dd className="font-mono-num font-semibold text-[#0B1F3A]">{item.id}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">Diameter</dt>
                      <dd className="font-mono-num font-semibold text-[#0B1F3A]">
                        {p.diameter_mm ? `${String(p.diameter_mm)} mm` : '200 mm'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">Segment Length</dt>
                      <dd className="font-mono-num font-semibold text-[#0B1F3A]">
                        {p.length_m ? `${String(p.length_m)} m` : 'Inlet Feeder'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">Material</dt>
                      <dd className="font-semibold text-[#0B1F3A]">
                        {String(p.material ?? 'Ductile Iron')}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">District Sector</dt>
                      <dd className="font-semibold text-[#0B1F3A]">
                        {formatAreaLabel(item.areaId ?? '')}
                      </dd>
                    </div>
                  </dl>

                  {(isTop1 || isTop2) && activeRecord && (
                    <div className="py-4">
                      <div className="text-xs font-semibold text-[#64748B]">
                        Estimated Zone Loss (Day {activeRecord.day_index})
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 gap-3">
                        <div className="panel-subtle px-3 py-2.5">
                          <div className="text-xs text-[#64748B]">Hourly Rate</div>
                          <div className="mt-0.5 font-mono-num text-base font-bold text-[#0B1F3A]">
                            {Math.round(activeRecord.pravah_est_leak_rate_lph).toLocaleString()} L/hr
                          </div>
                        </div>
                        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5">
                          <div className="text-xs text-[#B91C1C]">Daily Loss</div>
                          <div className="mt-0.5 font-mono-num text-base font-bold text-[#B91C1C]">
                            {Math.round(activeRecord.pravah_est_leak_volume_l_day).toLocaleString()}{' '}
                            L/d
                          </div>
                        </div>
                      </div>
                      {rankedArea && (
                        <div className="mt-2.5 font-mono-num text-xs text-[#64748B]">
                          Sensitivity match rank #{rankedArea.rank} · cosine{' '}
                          {rankedArea.cosine_similarity.toFixed(3)}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between py-4">
                    <span className="text-xs font-semibold text-[#64748B]">Asset Role</span>
                    <StatusBadge tone={p.is_pressure_sensor ? 'info' : 'neutral'}>
                      {p.is_inlet
                        ? 'PRV Inlet Valve'
                        : p.is_critical_tail
                          ? 'Critical Tail Logger'
                          : p.is_pressure_sensor
                            ? 'Pressure Logger'
                            : 'Unmonitored Junction'}
                    </StatusBadge>
                  </div>

                  <dl className="divide-y divide-[#F1F5F9] py-1 text-[13px]">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">Node Identifier</dt>
                      <dd className="font-mono-num font-semibold text-[#0B1F3A]">{item.id}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">Instrumentation</dt>
                      <dd className="font-semibold text-[#0B1F3A]">
                        {p.is_pressure_sensor ? '5-min Pressure Logger' : 'None (sparse grid)'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-[#64748B]">Elevation</dt>
                      <dd className="font-mono-num font-semibold text-[#0B1F3A]">
                        {Number(p.elevation_m ?? 10).toFixed(1)} m
                      </dd>
                    </div>
                    {typeof p.live_pressure_m === 'number' && (
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#64748B]">Cycle Head</dt>
                        <dd className="font-mono-num font-bold text-[#0369A1]">
                          {Number(p.live_pressure_m).toFixed(1)} m
                        </dd>
                      </div>
                    )}
                    {typeof p.pressure_drop_m === 'number' && (
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#64748B]">Residual ΔP</dt>
                        <dd
                          className={`font-mono-num font-bold ${
                            Number(p.pressure_drop_m) >= 0.75
                              ? 'text-[#B91C1C]'
                              : Number(p.pressure_drop_m) >= 0.35
                                ? 'text-[#B45309]'
                                : 'text-[#047857]'
                          }`}
                        >
                          {Number(p.pressure_drop_m) >= 0 ? '+' : ''}
                          {Number(p.pressure_drop_m).toFixed(2)} m
                        </dd>
                      </div>
                    )}
                  </dl>
                </>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </Dialog.Root>
  )
}
