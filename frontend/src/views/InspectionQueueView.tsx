import { AlertOctagon, ArrowUpRight, Droplets, MapPin, Wrench } from 'lucide-react'
import type { DemoBundle } from '../types/pravah'

interface InspectionQueueViewProps {
  bundle: DemoBundle
  onLocateOnMap: (dmaId: string, dayIndex: number) => void
}

export function InspectionQueueView({ bundle, onLocateOnMap }: InspectionQueueViewProps) {
  const items = bundle.ranked_inspection_list
  const totalLossLDay = items.reduce((acc, i) => acc + i.est_leak_volume_l_day, 0)
  const totalMonthlyM3 = (totalLossLDay * 30) / 1000
  const criticalCount = items.filter((i) => i.priority_tier === 'CRITICAL').length

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Prioritized Dispatch Incidents</span>
            <Wrench className="h-4 w-4 text-[#1E9FBF]" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-white">{items.length}</div>
          <div className="mt-1 text-[11px] text-slate-400">
            Ranked across unseen Test Days 17–21
          </div>
        </div>

        <div className="rounded-xl border border-[#D9402B]/50 bg-[#D9402B]/10 p-4">
          <div className="flex items-center justify-between text-xs text-red-200">
            <span>Critical Priority Alerts</span>
            <AlertOctagon className="h-4 w-4 text-[#D9402B]" />
          </div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-white">{criticalCount}</div>
          <div className="mt-1 text-[11px] text-red-200/80">
            Immediate acoustic correlator dispatch
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Cumulative Estimated Loss</span>
            <Droplets className="h-4 w-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[#38BDF8]">
            {Math.round(totalLossLDay).toLocaleString()}{' '}
            <span className="text-sm font-normal text-slate-400">L/day</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Integrated via FAVAD pressure-weighted flow
          </div>
        </div>

        <div className="rounded-xl border border-[#1F2942] bg-[#12172B] p-4">
          <div className="text-xs text-slate-400">Projected 30-Day NRW Exposure</div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[#F5C443]">
            {Math.round(totalMonthlyM3).toLocaleString()}{' '}
            <span className="text-sm font-normal text-slate-400">m³/mo</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            If unmitigated across monitored DMAs
          </div>
        </div>
      </div>

      {/* Prioritized Crew Dispatch Table */}
      <div className="overflow-hidden rounded-xl border border-[#1F2942] bg-[#12172B]">
        <div className="flex flex-col gap-1 border-b border-[#1F2942] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              SC-3 Bonus 1 — Ranked Field Inspection Queue
            </h2>
            <p className="text-xs text-slate-400">
              Ordered by composite severity score (45% daily water loss · 30% calibrated confidence ·
              15% NRW% · 10% CUSUM persistence).
            </p>
          </div>
          <span className="font-mono-num text-xs text-slate-400">
            Top-1 / Top-2 Area Accuracy: 100% / 100%
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0B1120]/80 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Tier</th>
                <th className="px-4 py-3">DMA / Day</th>
                <th className="px-4 py-3">Top-1 Suspect Area</th>
                <th className="px-4 py-3">Top-2 Suspect Area</th>
                <th className="px-4 py-3 text-right">Est. Water Loss</th>
                <th className="px-4 py-3">Calibrated Conf.</th>
                <th className="px-4 py-3 text-right">Dispatch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2942]">
              {items.map((item) => {
                const isCritical = item.priority_tier === 'CRITICAL'
                return (
                  <tr key={`${item.dma_id}-${item.day_index}`} className="hover:bg-[#17203B]/60">
                    <td className="px-4 py-3.5 font-mono-num text-sm font-bold text-white">
                      #{item.rank}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                          isCritical
                            ? 'border-[#D9402B]/70 bg-[#D9402B]/15 text-red-300'
                            : 'border-[#C9A227]/60 bg-[#C9A227]/15 text-[#F5C443]'
                        }`}
                      >
                        {item.priority_tier}
                      </span>
                      <div className="mt-1 font-mono-num text-[10px] text-slate-400">
                        Score {item.severity_score.toFixed(1)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-white">
                        {item.dma_id} · Day {item.day_index}
                      </div>
                      <div className="text-[11px] text-slate-400">{item.dma_name}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-mono-num font-semibold text-red-300">
                        {item.top1_suspect_area}
                      </div>
                      <div className="font-mono-num text-[11px] text-slate-400">
                        Pipe {item.top1_suspect_pipe} · cos {item.top1_area_cosine.toFixed(3)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-mono-num font-medium text-[#F5C443]">
                        {item.top2_suspect_area}
                      </div>
                      <div className="font-mono-num text-[11px] text-slate-400">
                        cos {item.top2_area_cosine.toFixed(3)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="font-mono-num text-sm font-bold text-white">
                        {Math.round(item.est_leak_volume_l_day).toLocaleString()} L/d
                      </div>
                      <div className="font-mono-num text-[11px] text-slate-400">
                        {Math.round(item.est_leak_rate_lph).toLocaleString()} L/hr ·{' '}
                        {item.est_nrw_percent.toFixed(1)}% NRW
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#0B1120]">
                          <div
                            className={`h-full rounded-full ${
                              item.leak_confidence >= 0.86 ? 'bg-[#D9402B]' : 'bg-[#1E9FBF]'
                            }`}
                            style={{ width: `${Math.round(item.leak_confidence * 100)}%` }}
                          />
                        </div>
                        <span className="font-mono-num font-semibold text-slate-200">
                          {(item.leak_confidence * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1 max-w-[210px] truncate text-[10px] text-slate-400">
                        {item.recommended_action}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onLocateOnMap(item.dma_id, item.day_index)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#1E9FBF]/60 bg-[#1E9FBF]/15 px-3 py-1.5 text-xs font-semibold text-[#38BDF8] transition hover:bg-[#1E9FBF] hover:text-[#0B1120]"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        Locate
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
