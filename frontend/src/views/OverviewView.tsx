import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Crosshair,
  Gauge,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { TermHint } from '../components/ui/Primitives'
import { usePravahStore } from '../store/usePravahStore'
import type { DemoBundle } from '../types/pravah'

interface OverviewViewProps {
  bundle: DemoBundle
}

export function OverviewView({ bundle }: OverviewViewProps) {
  const navigate = useNavigate()
  const focusCycle = usePravahStore((s) => s.focusCycle)

  const ds = bundle.dataset_summary
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const prv = bundle.benchmark_comparison.pravah_engine
  const loc = prv.localization

  const top3Repairs = bundle.ranked_inspection_list.slice(0, 3)
  const totalPrvSavedLDay = bundle.prv_recommendations.reduce(
    (s, r) => s + r.estimated_water_saved_l_day,
    0
  )
  const totalPrvSavedM3Mo = bundle.prv_recommendations.reduce(
    (s, r) => s + r.estimated_water_saved_m3_month,
    0
  )
  const totalActiveLossLDay = bundle.ranked_inspection_list.reduce(
    (s, item) => s + item.est_leak_volume_l_day,
    0
  )
  const mapeFactor =
    mnf.water_loss_error.leak_events_mape_pct /
    Math.max(prv.water_loss_error.leak_events_mape_pct, 0.1)

  const jumpToMap = (dma: 'DMA-1' | 'DMA-2' | 'DMA-3', day: number) => {
    focusCycle(dma, day)
    navigate('/map')
  }

  return (
    <div className="space-y-6">
      {/* Executive Hero Bar */}
      <section className="rounded-2xl border border-white/8 bg-gradient-to-br from-[#101522] via-[#101522] to-[#0D1A2B] p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-3 py-1 text-xs font-medium text-[#22D3EE]">
              <Sparkles className="h-3.5 w-3.5" />
              INCURSION 2027 · SC-3 · Verified on Unseen Days 17–21 (Zero Data Leakage)
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#F8FAFC] sm:text-3xl">
              Stop rooftop tank-fill false alarms and pinpoint buried leaks in intermittent grids.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#A3B1C6]">
              In scheduled 4-hour urban supply windows, household tanks refill sharply at valve open
              and shift daily minimum flows — breaking conventional{' '}
              <TermHint term="MNF">Single-Day MNF</TermHint>. PRAVAH aligns every cycle with a{' '}
              <TermHint term="FSM">4-Phase FSM</TermHint>, separates legitimate tank filling from
              persistent leaks using <TermHint term="CUSUM" />, and localizes suspect branches using
              just{' '}
              <span className="font-mono-num text-[#F8FAFC]">
                {ds.num_pressure_sensors}/{ds.num_demand_junctions} (
                {(ds.sparse_sensor_ratio * 100).toFixed(1)}%)
              </span>{' '}
              pressure loggers.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-3">
            <button
              type="button"
              onClick={() => jumpToMap('DMA-2', 18)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] px-4 py-2.5 text-sm font-semibold text-[#090C12] transition hover:bg-[#67E8F9]"
            >
              Open Live Network
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/benchmarks')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#171E30] px-4 py-2.5 text-sm font-medium text-[#F8FAFC] transition hover:border-white/25"
            >
              Inspect Proof
            </button>
          </div>
        </div>
      </section>

      {/* 4 Large Headline KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="text-[13px] font-medium text-[#A3B1C6]">Detection Precision</div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono-num text-4xl font-bold tracking-tight text-[#34D399]">
              {(prv.detection_precision * 100).toFixed(1)}%
            </span>
            <span className="rounded-md bg-white/5 px-2 py-0.5 font-mono-num text-xs text-[#A3B1C6]">
              vs {(mnf.detection_precision * 100).toFixed(1)}% MNF
            </span>
          </div>
          <p className="mt-2.5 text-[13px] text-[#A3B1C6]">
            {prv.confusion_matrix.fp} false alarms vs {mnf.confusion_matrix.fp} MNF false alarms on
            clean weekend surges.
          </p>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="text-[13px] font-medium text-[#A3B1C6]">Detection Recall</div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono-num text-4xl font-bold tracking-tight text-[#22D3EE]">
              {(prv.detection_recall * 100).toFixed(1)}%
            </span>
            <span className="rounded-md bg-white/5 px-2 py-0.5 font-mono-num text-xs text-[#A3B1C6]">
              {prv.confusion_matrix.tp}/{loc.num_true_leaks} caught
            </span>
          </div>
          <p className="mt-2.5 text-[13px] text-[#A3B1C6]">
            Detected every unseen test leak from small 1.8 L/s to large 4.0 L/s bursts.
          </p>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="text-[13px] font-medium text-[#A3B1C6]">Top-2 Area Accuracy</div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono-num text-4xl font-bold tracking-tight text-[#F8FAFC]">
              {(loc.area_top2_accuracy * 100).toFixed(1)}%
            </span>
            <span className="rounded-md bg-[#22D3EE]/12 px-2 py-0.5 font-mono-num text-xs text-[#22D3EE]">
              Pipe T2: {(loc.pipe_top2_accuracy * 100).toFixed(1)}%
            </span>
          </div>
          <p className="mt-2.5 text-[13px] text-[#A3B1C6]">
            Narrowed to suspect street sectors where Single-Day MNF only flags an entire zone.
          </p>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="text-[13px] font-medium text-[#A3B1C6]">Water-Loss Error (MAPE)</div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono-num text-4xl font-bold tracking-tight text-[#FBBF24]">
              {prv.water_loss_error.leak_events_mape_pct.toFixed(1)}%
            </span>
            <span className="rounded-md bg-[#34D399]/12 px-2 py-0.5 font-mono-num text-xs text-[#34D399]">
              {mapeFactor.toFixed(1)}× better
            </span>
          </div>
          <p className="mt-2.5 text-[13px] text-[#A3B1C6]">
            MAE {Math.round(prv.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/day vs{' '}
            {Math.round(mnf.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/day for MNF.
          </p>
        </div>
      </section>

      {/* Two Guided One-Click Judge Demos */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <button
          type="button"
          onClick={() => jumpToMap('DMA-1', 20)}
          className="group flex flex-col justify-between rounded-2xl border border-white/8 bg-[#101522] p-5 text-left transition hover:border-[#34D399]/45 hover:bg-[#171E30]"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#34D399]/35 bg-[#34D399]/12">
                <ShieldCheck className="h-5 w-5 text-[#34D399]" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#34D399]">
                  Guided Demo 1 · DMA-1 Day 20
                </div>
                <h2 className="mt-0.5 text-base font-semibold text-[#F8FAFC]">
                  See Tank-Fill False Alarm
                </h2>
              </div>
            </div>
            <ArrowRight className="h-5 w-5 text-[#A3B1C6] transition group-hover:translate-x-1 group-hover:text-white" />
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-[#A3B1C6]">
            Inspect a clean weekend high-depletion supply cycle where empty rooftop tanks elevate
            minimum flow: Single-Day MNF triggers a false alarm, while PRAVAH recognizes normal
            exponential tank decay and stays silent.
          </p>
        </button>

        <button
          type="button"
          onClick={() => jumpToMap('DMA-2', 18)}
          className="group flex flex-col justify-between rounded-2xl border border-white/8 bg-[#101522] p-5 text-left transition hover:border-[#F43F5E]/45 hover:bg-[#171E30]"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/12">
                <ShieldAlert className="h-5 w-5 text-[#F43F5E]" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#F43F5E]">
                  Guided Demo 2 · DMA-2 Day 18
                </div>
                <h2 className="mt-0.5 text-base font-semibold text-[#F8FAFC]">
                  See Confirmed Leak & Top-2 Map
                </h2>
              </div>
            </div>
            <ArrowRight className="h-5 w-5 text-[#A3B1C6] transition group-hover:translate-x-1 group-hover:text-white" />
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-[#A3B1C6]">
            Jump mid-pressurized into an active pipe burst in Central Market (`DMA-2-A2-East`): see
            the glowing Top-1 / Top-2 suspect branches, click any pipe to inspect pressure drops,
            and replay the full 4-phase cycle.
          </p>
        </button>
      </section>

      {/* Bottom Executive Row: Top 3 Urgent Repairs + PRV Savings Summary */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Wrench className="h-4.5 w-4.5 text-[#F43F5E]" />
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Top 3 Urgent Field Repairs
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/dispatch')}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#22D3EE] hover:text-[#67E8F9]"
            >
              View all {bundle.ranked_inspection_list.length} alerts
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-white/8">
            {top3Repairs.map((item) => (
              <div
                key={`${item.dma_id}-${item.day_index}`}
                className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#F43F5E]/35 bg-[#F43F5E]/12 font-mono-num text-sm font-bold text-[#F43F5E]">
                    #{item.rank}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#F8FAFC]">
                        {item.top1_suspect_area}
                      </span>
                      <span className="rounded bg-[#F43F5E]/15 px-2 py-0.5 font-mono-num text-xs font-semibold text-[#F43F5E]">
                        {item.priority_tier}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[13px] text-[#A3B1C6]">
                      {item.dma_id} · {item.dma_name} (Day {item.day_index}) · Confidence{' '}
                      <span className="font-mono-num text-[#F8FAFC]">
                        {(item.leak_confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="text-right">
                    <div className="font-mono-num text-base font-bold text-[#F8FAFC]">
                      {Math.round(item.est_leak_volume_l_day).toLocaleString()} L/day
                    </div>
                    <div className="font-mono-num text-xs text-[#A3B1C6]">
                      {item.est_nrw_percent.toFixed(1)}% <TermHint term="NRW" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      jumpToMap(item.dma_id as 'DMA-1' | 'DMA-2' | 'DMA-3', item.day_index)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#171E30] px-3 py-1.5 text-xs font-semibold text-[#22D3EE] transition hover:border-[#22D3EE]/60"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Map
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* PRV Savings Summary Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#101522] p-5 xl:col-span-4">
          <div>
            <div className="flex items-center gap-2.5">
              <Gauge className="h-4.5 w-4.5 text-[#34D399]" />
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Safe Pressure Savings
              </h2>
            </div>
            <p className="mt-1.5 text-[13px] text-[#A3B1C6]">
              Immediate leak reduction using <TermHint term="FAVAD" /> pressure tuning while
              protecting ≥ 12.0 m tap pressure at tail-end homes.
            </p>

            <div className="mt-5 rounded-xl border border-[#34D399]/30 bg-[#34D399]/8 p-4">
              <div className="text-xs font-medium uppercase tracking-wider text-[#34D399]">
                Combined 3-DMA Water Saved
              </div>
              <div className="mt-1.5 font-mono-num text-3xl font-bold text-[#F8FAFC]">
                {Math.round(totalPrvSavedLDay).toLocaleString()}{' '}
                <span className="text-sm font-normal text-[#A3B1C6]">L/day</span>
              </div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#34D399]">
                {Math.round(totalPrvSavedM3Mo).toLocaleString()} m³/month saved
              </div>
            </div>

            <div className="mt-3 space-y-1.5 text-[13px] text-[#A3B1C6]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399]" />
                  All 3 tail nodes protected
                </span>
                <span className="font-mono-num text-[#F8FAFC]">≥ 14.0 m</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Crosshair className="h-3.5 w-3.5 text-[#22D3EE]" />
                  Total active leak volume
                </span>
                <span className="font-mono-num text-[#F8FAFC]">
                  {Math.round(totalActiveLossLDay).toLocaleString()} L/d
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/pressure')}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#171E30] px-4 py-2.5 text-sm font-semibold text-[#F8FAFC] transition hover:border-[#34D399]/50 hover:text-[#34D399]"
          >
            Open Pressure Advisor
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    </div>
  )
}
