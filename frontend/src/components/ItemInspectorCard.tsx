import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { InspectableAsset } from './WaterGridMap'
import { StatusBadge } from './ui/Primitives'

export function ItemInspectorCard({
  asset,
  onClose,
}: {
  asset: InspectableAsset | null
  onClose: () => void
}) {
  const headerGradient =
    asset?.suspectRank === 1
      ? 'linear-gradient(135deg, #FF4D6D 0%, #E11D48 100%)'
      : asset?.suspectRank === 2
        ? 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)'
        : 'linear-gradient(135deg, #1479FF 0%, #005CE6 100%)'

  return (
    <Dialog.Root open={Boolean(asset)} onOpenChange={(open) => !open && onClose()}>
      {asset && (
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0F1B33]/35 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed bottom-4 right-4 top-4 z-50 flex w-[min(calc(100vw-2rem),400px)] flex-col overflow-hidden rounded-3xl border border-[#DCE7F7] bg-white shadow-2xl focus:outline-none">
            {/* Vibrant Cobalt / Semantic Header */}
            <div className="px-5 py-4 text-white" style={{ background: headerGradient }}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono-num text-[10.5px] font-bold uppercase tracking-wider text-white/85">
                    {asset.kind === 'pipe'
                      ? asset.suspectRank === 1
                        ? 'Primary Suspect Conduit'
                        : asset.suspectRank === 2
                          ? 'Secondary Suspect Conduit'
                          : 'Distribution Conduit'
                      : asset.isInlet
                        ? 'Inlet Control Valve (PRV)'
                        : asset.isSensor
                          ? 'Sparse Pressure Logger'
                          : 'Unmonitored Junction'}
                  </div>
                  <Dialog.Title className="font-display mt-1 text-lg font-extrabold text-white">
                    {asset.title}
                  </Dialog.Title>
                  <Dialog.Description className="mt-0.5 font-mono-num text-xs text-white/85">
                    {asset.dmaId} · {asset.dmaName} · ID {asset.id}
                  </Dialog.Description>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close inspector"
                  className="rounded-full bg-white/15 p-1.5 text-white transition-colors hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Structured Hydraulic Properties */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              <div className="flex items-center justify-between border-b border-[#EDF3FA] pb-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#788AA4]">
                  Status
                </span>
                {asset.suspectRank === 1 ? (
                  <StatusBadge tone="crit" dot>
                    #1 Primary Suspect
                  </StatusBadge>
                ) : asset.suspectRank === 2 ? (
                  <StatusBadge tone="warn" dot>
                    #2 Check Next
                  </StatusBadge>
                ) : asset.isSensor ? (
                  <StatusBadge tone="water" dot>
                    Active Pressure Logger
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">Standard Network Asset</StatusBadge>
                )}
              </div>

              <div>
                <div className="mb-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#1479FF]">
                  Hydraulic Properties
                </div>
                <dl className="divide-y divide-[#EDF3FA] rounded-2xl border border-[#E6EEF8] bg-[#FAFDFE] px-3.5">
                  <div className="flex justify-between py-2.5">
                    <dt className="text-[#647896]">
                      {asset.kind === 'pipe' ? 'Pipe Identifier' : 'Node Identifier'}
                    </dt>
                    <dd className="font-mono-num font-bold text-[#0F1B33]">{asset.id}</dd>
                  </div>

                  {asset.kind === 'pipe' ? (
                    <>
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#647896]">Nominal Diameter</dt>
                        <dd className="font-mono-num font-bold text-[#0F1B33]">
                          {asset.diameterMm} mm
                        </dd>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#647896]">Segment Length</dt>
                        <dd className="font-mono-num font-bold text-[#0F1B33]">
                          {asset.lengthM} m
                        </dd>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#647896]">Material</dt>
                        <dd className="font-mono-num font-bold text-[#0F1B33]">
                          {asset.material ?? 'DI'}
                        </dd>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#647896]">District Sector</dt>
                        <dd className="font-bold text-[#0F1B33]">{asset.title}</dd>
                      </div>
                      {asset.latlon && (
                        <div className="flex justify-between py-2.5">
                          <dt className="text-[#647896]">GPS Coordinates</dt>
                          <dd className="font-mono-num font-semibold text-[#425470]">
                            {asset.latlon[0].toFixed(5)}°N, {asset.latlon[1].toFixed(5)}°E
                          </dd>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between py-2.5">
                        <dt className="text-[#647896]">Instrumentation</dt>
                        <dd className="font-bold text-[#0F1B33]">
                          {asset.isInlet
                            ? 'Flow Meter + PRV'
                            : asset.isSensor
                              ? 'Pressure Logger (5-min)'
                              : 'Unmonitored'}
                        </dd>
                      </div>
                      {typeof asset.liveHeadM === 'number' && (
                        <div className="flex justify-between py-2.5">
                          <dt className="text-[#647896]">Current Node Head</dt>
                          <dd className="font-mono-num font-bold text-[#1479FF]">
                            {asset.liveHeadM.toFixed(1)} m
                          </dd>
                        </div>
                      )}
                      {typeof asset.pressureDropM === 'number' && asset.isSensor && (
                        <div className="flex justify-between py-2.5">
                          <dt className="text-[#647896]">Residual Drop (ΔP)</dt>
                          <dd
                            className={`font-mono-num font-bold ${
                              asset.pressureDropM > 0.35 ? 'text-[#E11D48]' : 'text-[#059669]'
                            }`}
                          >
                            {asset.pressureDropM.toFixed(2)} m
                          </dd>
                        </div>
                      )}
                      {asset.latlon && (
                        <div className="flex justify-between py-2.5">
                          <dt className="text-[#647896]">GPS Coordinates</dt>
                          <dd className="font-mono-num font-semibold text-[#425470]">
                            {asset.latlon[0].toFixed(5)}°N, {asset.latlon[1].toFixed(5)}°E
                          </dd>
                        </div>
                      )}
                    </>
                  )}
                </dl>
              </div>

              {asset.suspectRank && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1479FF]">
                    Localization &amp; Volume Evidence
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {typeof asset.estLossLHr === 'number' && (
                      <div className="rounded-2xl border border-[#DCE7F7] bg-[#F5F9FF] p-3">
                        <div className="text-[11px] font-semibold text-[#647896]">Est. Leak Rate</div>
                        <div className="mt-1 font-mono-num text-[15px] font-extrabold text-[#0F1B33]">
                          {Math.round(asset.estLossLHr).toLocaleString()} L/hr
                        </div>
                      </div>
                    )}
                    {typeof asset.estLossLDay === 'number' && (
                      <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-3">
                        <div className="text-[11px] font-semibold text-[#9F1239]">
                          Est. Daily Loss
                        </div>
                        <div className="mt-1 font-mono-num text-[15px] font-extrabold text-[#E11D48]">
                          {Math.round(asset.estLossLDay).toLocaleString()} L/day
                        </div>
                      </div>
                    )}
                  </div>
                  {typeof asset.similarityPct === 'number' && (
                    <div className="rounded-2xl border border-[#E6EEF8] bg-[#FAFDFE] p-3">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-semibold text-[#526582]">
                          Cosine Match Rank #{asset.suspectRank}
                        </span>
                        <span className="font-mono-num font-bold text-[#0F1B33]">
                          {asset.similarityPct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E5EFFB]">
                        <div
                          className={`h-full rounded-full ${
                            asset.suspectRank === 1
                              ? 'bg-gradient-to-r from-[#FF4D6D] to-[#E11D48]'
                              : 'bg-gradient-to-r from-[#FBBF24] to-[#D97706]'
                          }`}
                          style={{ width: `${Math.min(100, Math.round(asset.similarityPct))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      )}
    </Dialog.Root>
  )
}
