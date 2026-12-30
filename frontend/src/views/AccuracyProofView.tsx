import { useMemo } from 'react'
import * as echarts from 'echarts'
import { CheckCircle2, Info } from 'lucide-react'
import type { DemoBundle } from '../types/pravah'
import { formatSimulationDateRange } from '../lib/datetime'
import { EChartBox } from '../components/charts/EChartBox'
import { MotionCard, SectionHeader, StatusBadge } from '../components/ui/Primitives'
import { CircularDonutMetric } from '../components/ui/WaterWidgets'

const FEATURE_LABELS: Record<string, string> = {
  cusum_persistence_frac: 'CUSUM Persistence Fraction',
  excess_flow_median_lps: 'Median Excess Flow (L/s)',
  excess_flow_late_lps: 'Late-Window Excess Flow',
  excess_flow_mean_lps: 'Mean Excess Flow',
  floor_excess_lps: 'Tank-Fill Floor Shift',
  cusum_peak: 'CUSUM Peak Statistic',
  excess_flow_ratio: 'Excess / Baseline Ratio',
  pressure_residual_snr: 'Pressure Drop SNR',
  median_excess_l_s: 'Median Excess Flow (L/s)',
  late_excess_l_s: 'Late-Window Excess Flow',
  mean_excess_l_s: 'Mean Excess Flow',
  mnf_shift_l_s: 'Tank-Fill Floor Shift',
  excess_ratio: 'Excess / Baseline Ratio',
  pressure_drop_snr: 'Pressure Drop SNR',
  max_sensor_drop_m: 'Max Logger Pressure Drop',
  surge_excess_l_s: 'Initial Surge Excess',
  mean_sensor_drop_m: 'Mean Logger Drop',
  tail_pressure_drop_m: 'Tail Pressure Drop',
}

export function AccuracyProofView({ bundle }: { bundle: DemoBundle }) {
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const prv = bundle.benchmark_comparison.pravah_engine
  const loc = prv.localization
  const ds = bundle.dataset_summary

  const maeRatio =
    mnf.water_loss_error.leak_events_mae_l_day /
    Math.max(1, prv.water_loss_error.leak_events_mae_l_day)
  const mapeRatio =
    mnf.water_loss_error.leak_events_mape_pct /
    Math.max(0.1, prv.water_loss_error.leak_events_mape_pct)

  // Chart 1: Detection Accuracy Capsule Bars
  const detectionOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#DCE7F7',
        borderWidth: 1,
        textStyle: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 12 },
        extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
      },
      legend: { top: 0, left: 0, icon: 'circle', textStyle: { color: '#425470', fontSize: 12, fontWeight: 600 } },
      grid: { top: 44, left: 46, right: 16, bottom: 28 },
      xAxis: {
        type: 'category',
        data: ['Precision', 'Recall', 'F1 Score'],
        axisLabel: { color: '#0F1B33', fontSize: 12, fontWeight: 700 },
        axisLine: { lineStyle: { color: '#DCE7F7' } },
      },
      yAxis: {
        type: 'value',
        max: 105,
        axisLabel: {
          color: '#788AA4',
          formatter: '{value}%',
          fontFamily: 'Inter, sans-serif',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#EEF3FA' } },
      },
      series: [
        {
          name: 'Single-Day MNF',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: { color: '#CBD9EC', borderRadius: [10, 10, 0, 0] },
          data: [
            Number((mnf.detection_precision * 100).toFixed(1)),
            Number((mnf.detection_recall * 100).toFixed(1)),
            Number((mnf.f1_score * 100).toFixed(1)),
          ],
        },
        {
          name: 'PRAVAH',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#00B8F4' },
              { offset: 1, color: '#1479FF' },
            ]),
            borderRadius: [10, 10, 0, 0],
          },
          data: [
            Number((prv.detection_precision * 100).toFixed(1)),
            Number((prv.detection_recall * 100).toFixed(1)),
            Number((prv.f1_score * 100).toFixed(1)),
          ],
        },
      ],
    }),
    [mnf, prv]
  )

  // Chart 2: Water-Loss Error Reduction
  const errorOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#DCE7F7',
        borderWidth: 1,
        textStyle: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 12 },
        extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
      },
      legend: { top: 0, left: 0, icon: 'circle', textStyle: { color: '#425470', fontSize: 12, fontWeight: 600 } },
      grid: { top: 44, left: 48, right: 16, bottom: 28 },
      xAxis: {
        type: 'category',
        data: ['Leak MAE (kL/day)', 'All MAE (kL/day)', 'Leak MAPE (%)'],
        axisLabel: { color: '#0F1B33', fontSize: 11.5, fontWeight: 700 },
        axisLine: { lineStyle: { color: '#DCE7F7' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#788AA4', fontFamily: 'Inter, sans-serif', fontSize: 11 },
        splitLine: { lineStyle: { color: '#EEF3FA' } },
      },
      series: [
        {
          name: 'Single-Day MNF',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#FB7185' },
              { offset: 1, color: '#E11D48' },
            ]),
            borderRadius: [10, 10, 0, 0],
          },
          data: [
            Number((mnf.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
            Number((mnf.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
            Number(mnf.water_loss_error.leak_events_mape_pct.toFixed(1)),
          ],
        },
        {
          name: 'PRAVAH',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#34D399' },
              { offset: 1, color: '#059669' },
            ]),
            borderRadius: [10, 10, 0, 0],
          },
          data: [
            Number((prv.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
            Number((prv.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
            Number(prv.water_loss_error.leak_events_mape_pct.toFixed(1)),
          ],
        },
      ],
    }),
    [mnf, prv]
  )

  // Chart 3: XGBoost Feature Importances
  const featOption: echarts.EChartsOption = useMemo(() => {
    const topFeats = Object.entries(bundle.xgboost_feature_importances)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .reverse()
    return {
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#DCE7F7',
        borderWidth: 1,
        textStyle: { color: '#0F1B33', fontSize: 12 },
        extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
      },
      grid: { top: 8, left: 10, right: 54, bottom: 24, containLabel: true },
      xAxis: {
        type: 'value',
        axisLabel: {
          color: '#788AA4',
          formatter: '{value}%',
          fontFamily: 'Inter, sans-serif',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#EEF3FA' } },
      },
      yAxis: {
        type: 'category',
        data: topFeats.map(([k]) => FEATURE_LABELS[k] ?? k),
        axisLabel: { color: '#0F1B33', fontSize: 11.5, fontWeight: 700 },
        axisLine: { lineStyle: { color: '#DCE7F7' } },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: '#00B8F4' },
              { offset: 1, color: '#1479FF' },
            ]),
            borderRadius: [99, 99, 99, 99],
          },
          label: {
            show: true,
            position: 'right',
            formatter: '{c}%',
            color: '#425470',
            fontFamily: 'Inter, sans-serif',
            fontSize: 11,
            fontWeight: 700,
          },
          data: topFeats.map(([, v]) => Number((v * 100).toFixed(1))),
        },
      ],
    }
  }, [bundle.xgboost_feature_importances])

  const comparisonRows = [
    {
      metric: 'Detection Precision',
      mnf: `${(mnf.detection_precision * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_precision * 100).toFixed(1)}%`,
      delta: `+${((prv.detection_precision - mnf.detection_precision) * 100).toFixed(1)} pts`,
    },
    {
      metric: 'Detection Recall',
      mnf: `${(mnf.detection_recall * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_recall * 100).toFixed(1)}%`,
      delta: `${prv.confusion_matrix.tp}/${loc.num_true_leaks} leaks caught`,
    },
    {
      metric: 'F1 Score',
      mnf: `${(mnf.f1_score * 100).toFixed(1)}%`,
      pravah: `${(prv.f1_score * 100).toFixed(1)}%`,
      delta: `+${((prv.f1_score - mnf.f1_score) * 100).toFixed(1)} pts`,
    },
    {
      metric: 'Confusion Matrix (TP/FP/FN/TN)',
      mnf: `${mnf.confusion_matrix.tp} / ${mnf.confusion_matrix.fp} / ${mnf.confusion_matrix.fn} / ${mnf.confusion_matrix.tn}`,
      pravah: `${prv.confusion_matrix.tp} / ${prv.confusion_matrix.fp} / ${prv.confusion_matrix.fn} / ${prv.confusion_matrix.tn}`,
      delta: '0 false alarms',
    },
    {
      metric: 'Sector Localization (Top-1 / Top-2)',
      mnf: 'Zone-level only (N/A)',
      pravah: `${(loc.area_top1_accuracy * 100).toFixed(1)}% / ${(loc.area_top2_accuracy * 100).toFixed(1)}%`,
      delta: `${loc.num_true_leaks}/${loc.num_true_leaks} sectors`,
    },
    {
      metric: 'Pipe Localization (Top-1 / Top-2)',
      mnf: 'Zone-level only (N/A)',
      pravah: `${(loc.pipe_top1_accuracy * 100).toFixed(1)}% / ${(loc.pipe_top2_accuracy * 100).toFixed(1)}%`,
      delta: `4/${loc.num_true_leaks} & 7/${loc.num_true_leaks} pipes`,
    },
    {
      metric: 'Volume Error (MAE — Leak Days)',
      mnf: `${Math.round(mnf.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/day`,
      pravah: `${Math.round(prv.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/day`,
      delta: `${maeRatio.toFixed(1)}× better`,
    },
    {
      metric: 'Volume Error % (MAPE — Leak Days)',
      mnf: `${mnf.water_loss_error.leak_events_mape_pct.toFixed(1)}%`,
      pravah: `${prv.water_loss_error.leak_events_mape_pct.toFixed(1)}%`,
      delta: `${mapeRatio.toFixed(1)}× better`,
    },
  ]

  const trainDates = formatSimulationDateRange(
    ds.split_days.train[0],
    ds.split_days.train[1],
    ds.split_timestamp_bounds.train[0]
  )
  const valDates = formatSimulationDateRange(
    ds.split_days.val[0],
    ds.split_days.val[1],
    ds.split_timestamp_bounds.train[0]
  )
  const testDates = formatSimulationDateRange(
    ds.split_days.test[0],
    ds.split_days.test[1],
    ds.split_timestamp_bounds.train[0]
  )

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow={`Proof & Accuracy · ${testDates}`}
        title="How Accurate Is PRAVAH?"
        description="Tested strictly on 5 unseen days and compared against standard night-flow checking on the exact same city grid."
      />

      {/* 3-Stage Chronological Split Stepper + Honest Synthetic Disclosure */}
      <MotionCard className="aqua-card overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-[#EDF3FA] md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="p-4">
            <span className="inline-flex rounded-full bg-[#F2F6FC] px-2.5 py-0.5 font-mono-num text-[11px] font-bold text-[#647896]">
              1 · Training Window
            </span>
            <div className="font-display mt-1.5 text-base font-extrabold text-[#0F1B33]">
              Days {ds.split_days.train[0]}–{ds.split_days.train[1]}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] font-bold text-[#1479FF]">
              {trainDates}
            </div>
            <div className="mt-0.5 text-xs text-[#647896]">
              36 cycles (16 leak / 20 clean) · XGBoost &amp; tank-fill baselines
            </div>
          </div>

          <div className="p-4">
            <span className="inline-flex rounded-full bg-[#EAF3FF] px-2.5 py-0.5 font-mono-num text-[11px] font-bold text-[#1479FF]">
              2 · Validation Window
            </span>
            <div className="font-display mt-1.5 text-base font-extrabold text-[#0F1B33]">
              Days {ds.split_days.val[0]}–{ds.split_days.val[1]}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] font-bold text-[#1479FF]">
              {valDates}
            </div>
            <div className="mt-0.5 text-xs text-[#647896]">
              12 cycles (6 leak / 6 clean) · Threshold calibration
            </div>
          </div>

          <div className="bg-[#E8FBF3]/55 p-4">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E8FBF3] px-2.5 py-0.5 font-mono-num text-[11px] font-bold text-[#059669]">
              <CheckCircle2 className="h-3 w-3" />3 · Unseen Test Window
            </span>
            <div className="font-display mt-1.5 text-base font-extrabold text-[#0F1B33]">
              Days {ds.split_days.test[0]}–{ds.split_days.test[1]}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] font-bold text-[#059669]">
              {testDates}
            </div>
            <div className="mt-0.5 text-xs font-semibold text-[#059669]">
              15 cycles (8 leak / 7 clean) · Zero future data leakage
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 border-t border-[#EDF3FA] bg-[#F7FAFF] px-4 py-3 text-xs text-[#425470]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1479FF]" />
          <span>
            <strong className="text-[#0F1B33]">Honest Scope &amp; Synthetic Data Disclosure:</strong>{' '}
            Evaluated on {ds.num_dmas} synthetic WNTR/EPANET 2.2 PDD districts (
            {ds.num_pressure_sensors}/{ds.num_demand_junctions} sparse loggers ={' '}
            {(ds.sparse_sensor_ratio * 100).toFixed(1)}%, seed {ds.seed}). Metrics reflect this
            15-cycle unseen synthetic test cohort and have not been validated on live municipal
            SCADA feeds.
          </span>
        </div>
      </MotionCard>

      {/* 4 Bold Circular Arc Donut Gauges (Directly Inspired by Reference Image 2!) */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <CircularDonutMetric
          percent={prv.detection_precision * 100}
          title="True Alert Rate"
          subtitle={`Old check was ${(mnf.detection_precision * 100).toFixed(1)}% · 0 false alerts`}
          tone="ok"
        />
        <CircularDonutMetric
          percent={prv.detection_recall * 100}
          title="Leaks Caught"
          subtitle={`${prv.confusion_matrix.tp} of ${loc.num_true_leaks} unseen test leaks`}
          tone="water"
        />
        <CircularDonutMetric
          percent={loc.area_top2_accuracy * 100}
          title="Right Street Sector"
          subtitle={`Top-1 accuracy: ${(loc.area_top1_accuracy * 100).toFixed(0)}%`}
          tone="water"
        />
        <CircularDonutMetric
          percent={loc.pipe_top2_accuracy * 100}
          title="Exact Pipe Match (Top-2)"
          subtitle={`Single-pipe Top-1: ${(loc.pipe_top1_accuracy * 100).toFixed(0)}%`}
          tone="warn"
        />
      </div>

      {/* Paired Benchmark Bar Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-stretch">
        <div className="aqua-card flex flex-col justify-between p-5">
          <div>
            <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
              Detection Accuracy — MNF vs. PRAVAH (%)
            </h2>
            <p className="mb-3 text-xs text-[#647896]">Higher is better · Unseen Days 17–21</p>
          </div>
          <EChartBox option={detectionOption} height={255} />
        </div>

        <div className="aqua-card flex flex-col justify-between p-5">
          <div>
            <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
              Water-Loss Estimation Error — MNF vs. PRAVAH
            </h2>
            <p className="mb-3 text-xs text-[#647896]">
              Lower is better · {maeRatio.toFixed(1)}× lower MAE &amp; {mapeRatio.toFixed(1)}× lower
              MAPE
            </p>
          </div>
          <EChartBox option={errorOption} height={255} />
        </div>
      </div>

      {/* XGBoost Feature Importances + Granularity Explanation */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <div className="aqua-card p-5 lg:col-span-7">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
            XGBoost Feature Importances
          </h2>
          <p className="mb-3 text-xs text-[#647896]">
            Chronologically trained on Days 1–12 — persistent excess inflow + pressure drop SNR lead
          </p>
          <EChartBox option={featOption} height={255} />
        </div>

        <div className="aqua-card flex flex-col justify-between p-5 lg:col-span-5">
          <div>
            <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
              Sector vs. Individual Pipe Localization
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#647896]">
              With only 4 sparse pressure loggers across 13 junctions per district (30.8% coverage),
              PRAVAH separates sector-level dispatch from exact pipe-segment identification:
            </p>

            <div className="mt-4 space-y-3">
              <div className="rounded-2xl border border-[#DCE8F8] bg-[#F5F9FF] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#0F1B33]">
                    Sector-Level (4 sectors / DMA)
                  </span>
                  <StatusBadge tone="water">100% Top-1 / 100% Top-2</StatusBadge>
                </div>
                <p className="mt-1.5 text-xs text-[#526582]">
                  All 8/8 unseen leaks matched the exact street sector on the first candidate, giving
                  acoustic correlator crews a reliable dispatch block.
                </p>
              </div>

              <div className="rounded-2xl border border-[#FDE2B8] bg-[#FFFBF2] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#0F1B33]">
                    Pipe-Level (16 pipes / DMA)
                  </span>
                  <StatusBadge tone="warn">50% Top-1 / 87.5% Top-2</StatusBadge>
                </div>
                <p className="mt-1.5 text-xs text-[#526582]">
                  Adjacent looped pipes between sparse loggers produce strongly correlated nodal
                  pressure drops, so 7/8 leaks fall within the Top-2 ranked segments.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Responsive Full Unseen-Test Metric Table */}
      <div className="aqua-card overflow-hidden">
        <div className="border-b border-[#E6EEF8] bg-[#FAFDFE] px-5 py-3.5">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
            Full Unseen-Test Metric Matrix (Days 17–21)
          </h2>
        </div>

        {/* Mobile Cards (<md) */}
        <div className="divide-y divide-[#EDF3FA] md:hidden">
          {comparisonRows.map((r) => (
            <div key={r.metric} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0F1B33]">{r.metric}</span>
                <StatusBadge tone="ok">{r.delta}</StatusBadge>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-[#F6F9FE] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#788AA4]">Single-Day MNF</div>
                  <div className="mt-0.5 font-mono-num font-bold text-[#526582]">{r.mnf}</div>
                </div>
                <div className="rounded-xl bg-[#EAF3FF] p-2">
                  <div className="text-[10px] font-bold uppercase text-[#1479FF]">PRAVAH</div>
                  <div className="mt-0.5 font-mono-num font-extrabold text-[#0F1B33]">{r.pravah}</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E6EEF8] bg-[#F6FAFF] text-[11px] font-extrabold uppercase tracking-wider text-[#647896]">
                <th className="px-5 py-3">Metric</th>
                <th className="px-5 py-3 text-right">Single-Day MNF</th>
                <th className="px-5 py-3 text-right">PRAVAH</th>
                <th className="px-5 py-3 text-right">Advantage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF3FA]">
              {comparisonRows.map((r) => (
                <tr key={r.metric} className="hover:bg-[#F6FAFF]">
                  <td className="px-5 py-3 font-bold text-[#0F1B33]">{r.metric}</td>
                  <td className="px-5 py-3 text-right font-mono-num text-[#647896]">{r.mnf}</td>
                  <td className="px-5 py-3 text-right font-mono-num font-extrabold text-[#0F1B33]">
                    {r.pravah}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <StatusBadge tone="ok" className="font-mono-num">
                      {r.delta}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
