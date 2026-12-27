import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import * as echarts from 'echarts'
import { motion } from 'framer-motion'
import { AlertTriangle, ArrowRight, Droplets, ShieldCheck } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import {
  AnimatedNumber,
  MiniWaveBadge,
  StatusBadge,
  formatAreaLabel,
} from '../components/ui/Primitives'
import { usePravahStore, type ConcreteZone } from '../store/usePravahStore'
import type { DemoBundle } from '../types/pravah'

interface OverviewViewProps {
  bundle: DemoBundle
}

function buildArcGauge(
  valuePct: number,
  colorStart: string,
  colorEnd: string
): echarts.EChartsOption {
  return {
    animationDuration: 750,
    series: [
      {
        type: 'gauge',
        startAngle: 205,
        endAngle: -25,
        min: 0,
        max: 100,
        radius: '96%',
        center: ['50%', '64%'],
        progress: {
          show: true,
          width: 13,
          roundCap: true,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: colorStart },
              { offset: 1, color: colorEnd },
            ]),
          },
        },
        pointer: { show: false },
        axisLine: {
          roundCap: true,
          lineStyle: { width: 13, color: [[1, '#E8EEF5']] },
        },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        title: { show: false },
        detail: {
          valueAnimation: true,
          offsetCenter: [0, '-4%'],
          fontSize: 28,
          fontWeight: 700,
          fontFamily: 'JetBrains Mono, monospace',
          color: '#0C2340',
          formatter: (v: number) => `${v.toFixed(1)}%`,
        },
        data: [{ value: Number(valuePct.toFixed(1)) }],
      },
    ],
  }
}

const cardMotion = {
  hidden: { opacity: 0, y: 10 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.05, duration: 0.32, ease: [0.22, 1, 0.36, 1] as const },
  }),
}

export function OverviewView({ bundle }: OverviewViewProps) {
  const navigate = useNavigate()
  const focusZoneDay = usePravahStore((s) => s.focusZoneDay)

  const ds = bundle.dataset_summary
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const prv = bundle.benchmark_comparison.pravah_engine
  const loc = prv.localization
  const top3 = bundle.ranked_inspection_list.slice(0, 3)

  const totalPrvSavedLDay = bundle.prv_recommendations.reduce(
    (s, r) => s + r.estimated_water_saved_l_day,
    0
  )
  const totalPrvBaselineLDay = bundle.prv_recommendations.reduce(
    (s, r) => s + r.baseline_est_leak_l_day,
    0
  )
  const prvLossReductionPct =
    totalPrvBaselineLDay > 0 ? (totalPrvSavedLDay / totalPrvBaselineLDay) * 100 : 0

  const catchGauge = useMemo(
    () => buildArcGauge(prv.detection_recall * 100, '#059669', '#10B981'),
    [prv.detection_recall]
  )
  const areaGauge = useMemo(
    () => buildArcGauge(loc.area_top2_accuracy * 100, '#0369A1', '#0EA5E9'),
    [loc.area_top2_accuracy]
  )
  const lossCutGauge = useMemo(
    () => buildArcGauge(prvLossReductionPct, '#0D9488', '#06B6D4'),
    [prvLossReductionPct]
  )

  const openMap = (zone: ConcreteZone, day: number) => {
    focusZoneDay(zone, day)
    navigate('/map')
  }

  const zones = Object.values(bundle.dma_zones).map((zone) => {
    const latest = bundle.mnf_vs_pravah_test_cycles
      .filter((c) => c.dma_id === zone.dma_id)
      .sort((a, b) => b.day_index - a.day_index)[0]
    const prvRec = bundle.prv_recommendations.find((r) => r.dma_id === zone.dma_id)
    return {
      id: zone.dma_id as ConcreteZone,
      name: zone.name,
      day: latest?.day_index ?? 21,
      hasLeak: Boolean(latest?.pravah_pred_leak),
      savingsLDay: prvRec?.estimated_water_saved_l_day ?? 0,
    }
  })

  return (
    <div className="space-y-6">
      {/* 1. Signature Deep-Ocean Navy Hero Card with Subtle Water-Mesh SVG, 4 Frosted KPIs & 2 Primary CTAs */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="navy-hero-surface relative overflow-hidden rounded-2xl p-6 text-white sm:p-7"
      >
        {/* Subtle Architectural Water-Mesh Wave Background */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          viewBox="0 0 1200 320"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 220 Q240 160 520 205 T1200 160"
            fill="none"
            stroke="#38BDF8"
            strokeOpacity="0.45"
            strokeWidth="1.4"
          />
          <path
            d="M0 248 Q280 190 580 232 T1200 188"
            fill="none"
            stroke="#2DD4BF"
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
          <path
            d="M0 276 Q320 225 640 258 T1200 222"
            fill="none"
            stroke="#7DD3FC"
            strokeOpacity="0.25"
            strokeWidth="1"
          />
          <circle
            cx="1080"
            cy="52"
            r="92"
            fill="none"
            stroke="#38BDF8"
            strokeOpacity="0.2"
            strokeWidth="1"
          />
          <circle
            cx="1080"
            cy="52"
            r="146"
            fill="none"
            stroke="#38BDF8"
            strokeOpacity="0.12"
            strokeWidth="1"
          />
        </svg>

        <div className="relative z-10">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-xs font-semibold text-sky-200">
                <Droplets className="h-3.5 w-3.5 text-sky-300" />
                Unseen Test Days 17–21 · {ds.num_dmas} Municipal DMAs
              </span>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-[26px]">
                Leak Intelligence for Intermittent Grids
              </h2>
              <p className="mt-1.5 text-sm text-slate-300">
                Separates morning overhead-tank filling surges from real pipe leaks with sparse
                pressure loggers.
              </p>
            </div>

            {/* 2 Crisp Primary Guided-Demo CTAs */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => openMap('DMA-1', 20)}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
                Watch False Alarm Avoided
              </button>
              <button
                type="button"
                onClick={() => openMap('DMA-2', 18)}
                className="btn-aquatic inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-white"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Inspect Active Leak
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 4 Frosted-Glass Telemetry Readouts */}
          <div className="mt-6 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <div className="rounded-xl border border-white/12 bg-white/[0.07] p-4 backdrop-blur-md">
              <div className="text-xs font-medium text-slate-300">Precision</div>
              <div className="mt-1.5 text-3xl font-bold tracking-tight text-white">
                <AnimatedNumber value={prv.detection_precision * 100} suffix="%" />
              </div>
              <div className="mt-1 font-mono-num text-xs text-sky-300">
                vs {(mnf.detection_precision * 100).toFixed(1)}% MNF
              </div>
            </div>

            <div className="rounded-xl border border-white/12 bg-white/[0.07] p-4 backdrop-blur-md">
              <div className="text-xs font-medium text-slate-300">Recall</div>
              <div className="mt-1.5 text-3xl font-bold tracking-tight text-white">
                <AnimatedNumber value={prv.detection_recall * 100} suffix="%" />
              </div>
              <div className="mt-1 font-mono-num text-xs text-emerald-300">
                {prv.confusion_matrix.tp} of {loc.num_true_leaks} leaks caught
              </div>
            </div>

            <div className="rounded-xl border border-white/12 bg-white/[0.07] p-4 backdrop-blur-md">
              <div className="text-xs font-medium text-slate-300">Area Top-2</div>
              <div className="mt-1.5 text-3xl font-bold tracking-tight text-white">
                <AnimatedNumber value={loc.area_top2_accuracy * 100} suffix="%" />
              </div>
              <div className="mt-1 font-mono-num text-xs text-slate-300">
                {ds.num_pressure_sensors} of {ds.num_demand_junctions} sensors
              </div>
            </div>

            <div className="rounded-xl border border-white/12 bg-white/[0.07] p-4 backdrop-blur-md">
              <div className="text-xs font-medium text-slate-300">Loss Error (MAPE)</div>
              <div className="mt-1.5 text-3xl font-bold tracking-tight text-white">
                <AnimatedNumber value={prv.water_loss_error.leak_events_mape_pct} suffix="%" />
              </div>
              <div className="mt-1 font-mono-num text-xs text-teal-300">
                vs {mnf.water_loss_error.leak_events_mape_pct.toFixed(1)}% MNF
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. Three Balanced Bento ECharts Arc Gauge Cards */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {[
          {
            title: 'Leak Catch Rate',
            option: catchGauge,
            meta: `${prv.confusion_matrix.tp} of ${loc.num_true_leaks} leaks caught · 0 false alarms`,
            metaCls: 'text-emerald-700',
          },
          {
            title: 'Area Pinpoint Accuracy',
            option: areaGauge,
            meta: `Top-2 street sector match · ${ds.num_pressure_sensors} sparse loggers`,
            metaCls: 'text-[#0369A1]',
          },
          {
            title: 'PRV Water Loss Reduction',
            option: lossCutGauge,
            meta: `${Math.round(totalPrvSavedLDay).toLocaleString()} L/day cut · taps ≥ 12.0 m`,
            metaCls: 'text-teal-700',
          },
        ].map((g, i) => (
          <motion.div
            key={g.title}
            custom={i}
            variants={cardMotion}
            initial="hidden"
            animate="visible"
            className="bento-card bento-card-interactive flex flex-col items-center p-6 text-center"
          >
            <div className="text-sm font-bold text-[#0C2340]">{g.title}</div>
            <div className="w-full max-w-[236px]">
              <EChartBox option={g.option} height={148} />
            </div>
            <div className={`font-mono-num text-xs font-medium ${g.metaCls}`}>{g.meta}</div>
          </motion.div>
        ))}
      </section>

      {/* 3. Bottom 2-Column Bento Row: 3-Zone Live Status Matrix + Top 3 Priority Repairs */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <motion.div
          custom={3}
          variants={cardMotion}
          initial="hidden"
          animate="visible"
          className="bento-card p-6"
        >
          <div className="flex items-center justify-between pb-4">
            <div>
              <h3 className="text-[15px] font-bold text-[#0C2340]">Zone Live Status Matrix</h3>
              <p className="text-xs text-slate-500">Latest unseen test cycle per district</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/pressure')}
              className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0369A1] transition hover:bg-sky-50"
            >
              PRV Savings →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {zones.map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => openMap(z.id, z.day)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-3 text-left transition hover:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  <MiniWaveBadge hasLeak={z.hasLeak} />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {z.id} · {z.name}
                    </div>
                    <div className="mt-0.5">
                      <StatusBadge tone={z.hasLeak ? 'alert' : 'healthy'} dot>
                        {z.hasLeak ? 'Leak Found' : 'All Clear'}
                      </StatusBadge>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-sm font-bold text-[#0369A1]">
                    {Math.round(z.savingsLDay).toLocaleString()} L/d
                  </div>
                  <div className="text-xs text-slate-400">Safe PRV cut</div>
                </div>
              </button>
            ))}
          </div>
        </motion.div>

        <motion.div
          custom={4}
          variants={cardMotion}
          initial="hidden"
          animate="visible"
          className="bento-card p-6"
        >
          <div className="flex items-center justify-between pb-4">
            <div>
              <h3 className="text-[15px] font-bold text-[#0C2340]">Top 3 Priority Repairs</h3>
              <p className="text-xs text-slate-500">Ranked by estimated daily water loss</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/repairs')}
              className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0369A1] transition hover:bg-sky-50"
            >
              View Queue →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {top3.map((item) => {
              const urgent = item.priority_tier === 'CRITICAL'
              return (
                <div
                  key={`${item.dma_id}-${item.day_index}`}
                  className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-3 transition hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono-num text-xs font-bold ${
                        urgent
                          ? 'bg-rose-500/12 text-rose-700 ring-1 ring-rose-500/25'
                          : 'bg-amber-500/12 text-amber-800 ring-1 ring-amber-500/25'
                      }`}
                    >
                      #{item.rank}
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {formatAreaLabel(item.top1_suspect_area)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.dma_id} · Day {item.day_index} ·{' '}
                        <span className="font-mono-num font-semibold text-slate-800">
                          {Math.round(item.est_leak_volume_l_day).toLocaleString()} L/d
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openMap(item.dma_id as ConcreteZone, item.day_index)}
                    className="inline-flex shrink-0 items-center rounded-full bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-[#0369A1] transition hover:bg-[#0C2340] hover:text-white"
                  >
                    Map →
                  </button>
                </div>
              )
            })}
          </div>
        </motion.div>
      </section>
    </div>
  )
}
