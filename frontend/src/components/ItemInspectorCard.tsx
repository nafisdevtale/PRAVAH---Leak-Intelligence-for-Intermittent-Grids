import * as Dialog from '@radix-ui/react-dialog'
import { AnimatePresence, motion } from 'framer-motion'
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
      <AnimatePresence>
        {item && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-50 bg-[#0C2340]/25 backdrop-blur-[2px]"
              />
            </Dialog.Overlay>

            <Dialog.Content asChild forceMount>
              <motion.aside
                initial={{ x: 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 40, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                className="fixed bottom-4 right-4 top-4 z-50 flex w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl focus:outline-none"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      {item.dmaId} · {zoneName}
                    </div>
                    <Dialog.Title className="mt-0.5 text-[15px] font-bold tracking-tight text-slate-900">
                      {isPipe ? formatAreaLabel(item.areaId ?? 'Main Feeder') : 'Pipe Junction'}
                    </Dialog.Title>
                    <Dialog.Description className="mt-0.5 font-mono-num text-xs text-slate-500">
                      Asset ID · {item.id}
                    </Dialog.Description>
                  </div>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-800"
                      aria-label="Close asset inspector"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </Dialog.Close>
                </div>

                {/* Hairline-divided details */}
                <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5 text-sm">
                  {isPipe ? (
                    <>
                      <div className="flex items-center justify-between py-4">
                        <span className="text-xs font-semibold text-slate-500">Status</span>
                        <StatusBadge
                          tone={isTop1 ? 'alert' : isTop2 ? 'caution' : 'healthy'}
                          dot
                          pulse={isTop1}
                        >
                          {isTop1 ? '#1 Check First' : isTop2 ? '#2 Check Next' : 'Nominal'}
                        </StatusBadge>
                      </div>

                      <dl className="divide-y divide-slate-100/80 py-1 text-[13px]">
                        <div className="flex justify-between py-2.5">
                          <dt className="text-slate-500">Pipe Diameter</dt>
                          <dd className="font-mono-num font-semibold text-slate-900">
                            {p.diameter_mm ? `${String(p.diameter_mm)} mm` : '200 mm'}
                          </dd>
                        </div>
                        <div className="flex justify-between py-2.5">
                          <dt className="text-slate-500">Segment Length</dt>
                          <dd className="font-mono-num font-semibold text-slate-900">
                            {p.length_m ? `${String(p.length_m)} m` : 'Inlet Feeder'}
                          </dd>
                        </div>
                        <div className="flex justify-between py-2.5">
                          <dt className="text-slate-500">Material</dt>
                          <dd className="font-semibold text-slate-900">
                            {String(p.material ?? 'Ductile Iron')}
                          </dd>
                        </div>
                        <div className="flex justify-between py-2.5">
                          <dt className="text-slate-500">District Sector</dt>
                          <dd className="font-semibold text-slate-900">
                            {formatAreaLabel(item.areaId ?? '')}
                          </dd>
                        </div>
                      </dl>

                      {(isTop1 || isTop2) && activeRecord && (
                        <div className="py-4">
                          <div className="text-xs font-semibold text-slate-500">
                            Estimated Zone Water Loss
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-3">
                            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                              <div className="text-xs text-slate-500">Hourly Rate</div>
                              <div className="mt-0.5 font-mono-num text-base font-bold text-slate-900">
                                {Math.round(activeRecord.pravah_est_leak_rate_lph).toLocaleString()}{' '}
                                L/hr
                              </div>
                            </div>
                            <div className="rounded-xl bg-rose-50/70 px-3.5 py-2.5">
                              <div className="text-xs text-rose-700">Daily Loss</div>
                              <div className="mt-0.5 font-mono-num text-base font-bold text-rose-700">
                                {Math.round(
                                  activeRecord.pravah_est_leak_volume_l_day
                                ).toLocaleString()}{' '}
                                L/d
                              </div>
                            </div>
                          </div>
                          {rankedArea && (
                            <div className="mt-3 font-mono-num text-xs text-slate-500">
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
                        <span className="text-xs font-semibold text-slate-500">Asset Role</span>
                        <StatusBadge tone={p.is_pressure_sensor ? 'info' : 'neutral'}>
                          {p.is_inlet
                            ? 'Zone Inlet Valve'
                            : p.is_critical_tail
                              ? 'Critical Tail Logger'
                              : p.is_pressure_sensor
                                ? 'Pressure Logger'
                                : 'Unmonitored Junction'}
                        </StatusBadge>
                      </div>

                      <dl className="divide-y divide-slate-100/80 py-1 text-[13px]">
                        <div className="flex justify-between py-2.5">
                          <dt className="text-slate-500">Telemetry Sensor</dt>
                          <dd className="font-semibold text-slate-900">
                            {p.is_pressure_sensor ? 'Active (5-min)' : 'Uninstrumented'}
                          </dd>
                        </div>
                        <div className="flex justify-between py-2.5">
                          <dt className="text-slate-500">Elevation</dt>
                          <dd className="font-mono-num font-semibold text-slate-900">
                            {Number(p.elevation_m ?? 10).toFixed(1)} m
                          </dd>
                        </div>
                        {typeof p.live_pressure_m === 'number' && (
                          <div className="flex justify-between py-2.5">
                            <dt className="text-slate-500">Live Head</dt>
                            <dd className="font-mono-num font-bold text-[#0369A1]">
                              {Number(p.live_pressure_m).toFixed(1)} m
                            </dd>
                          </div>
                        )}
                        {typeof p.pressure_drop_m === 'number' && (
                          <div className="flex justify-between py-2.5">
                            <dt className="text-slate-500">Residual ΔP</dt>
                            <dd
                              className={`font-mono-num font-bold ${
                                Number(p.pressure_drop_m) >= 0.75
                                  ? 'text-rose-600'
                                  : Number(p.pressure_drop_m) >= 0.35
                                    ? 'text-amber-600'
                                    : 'text-emerald-600'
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
              </motion.aside>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  )
}
