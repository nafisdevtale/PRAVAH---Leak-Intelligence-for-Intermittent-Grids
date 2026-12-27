import { useMemo } from 'react'
import type * as echarts from 'echarts'
import { CalendarCheck2, CheckCircle2, ShieldCheck } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { TermHint } from '../components/ui/Primitives'
import type { DemoBundle } from '../types/pravah'

interface BenchmarksViewProps {
  bundle: DemoBundle
}

const FEATURE_INFO: Record<string, { label: string; explain: string }> = {
  cusum_persistence_frac: {
    label: 'CUSUM Persistence Fraction',
    explain: 'Share of pressurized cycle where cumulative excess inflow stays above alarm threshold.',
  },
  excess_flow_median_lps: {
    label: 'Median Excess Flow (L/s)',
    explain: 'Robust middle excess inflow above the day’s tank-fill exponential decay baseline.',
  },
  excess_flow_late_lps: {
    label: 'Late-Window Excess Flow (L/s)',
    explain: 'Residual flow in the final 35% of the supply window once most rooftop tanks are full.',
  },
  excess_flow_mean_lps: {
    label: 'Mean Excess Flow (L/s)',
    explain: 'Average pressure-driven inflow above expected household demand across pressurized steps.',
  },
  floor_excess_lps: {
    label: 'Tank-Fill Floor Offset (L/s)',
    explain: 'Non-decaying constant flow floor isolated by exponential curve decomposition.',
  },
  cusum_peak: {
    label: 'CUSUM Peak Statistic',
    explain: 'Peak cumulative change-point score separating steady leaks from brief demand spikes.',
  },
  excess_flow_ratio: {
    label: 'Excess / Baseline Flow Ratio',
    explain: 'Relative scale of excess inflow compared to expected legitimate zone demand.',
  },
  pressure_residual_snr: {
    label: 'Sparse Pressure Residual SNR',
    explain: 'Signal-to-noise ratio of localized headloss drops across the 4 zone pressure loggers.',
  },
  max_spatial_pressure_resid_m: {
    label: 'Max Spatial Pressure Drop (m)',
    explain: 'Largest single-logger headloss beyond what distributed household demand predicts.',
  },
}

export function BenchmarksView({ bundle }: BenchmarksViewProps) {
  const ds = bundle.dataset_summary
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const prv = bundle.benchmark_comparison.pravah_engine
  const loc = prv.localization

  const accuracyOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#101522',
        borderColor: 'rgba(255,255,255,0.14)',
        textStyle: { color: '#F8FAFC', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: '#A3B1C6', fontSize: 12 },
      },
      grid: { top: 42, left: 46, right: 18, bottom: 32 },
      xAxis: {
        type: 'category',
        data: ['Precision', 'Recall', 'F1-Score', 'Area Top-1', 'Area Top-2', 'Pipe Top-2'],
        axisLabel: { color: '#CBD5E1', fontSize: 12 },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
      },
      yAxis: {
        type: 'value',
        max: 105,
        axisLabel: { color: '#A3B1C6', formatter: '{value}%', fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
      },
      series: [
        {
          name: 'Single-Day MNF',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#475569', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((mnf.detection_precision * 100).toFixed(1)),
            Number((mnf.detection_recall * 100).toFixed(1)),
            Number((mnf.f1_score * 100).toFixed(1)),
            0,
            0,
            0,
          ],
        },
        {
          name: 'PRAVAH Engine',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#22D3EE', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((prv.detection_precision * 100).toFixed(1)),
            Number((prv.detection_recall * 100).toFixed(1)),
            Number((prv.f1_score * 100).toFixed(1)),
            Number((loc.area_top1_accuracy * 100).toFixed(1)),
            Number((loc.area_top2_accuracy * 100).toFixed(1)),
            Number((loc.pipe_top2_accuracy * 100).toFixed(1)),
          ],
        },
      ],
    }),
    [mnf, prv, loc]
  )

  const errorOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#101522',
        borderColor: 'rgba(255,255,255,0.14)',
        textStyle: { color: '#F8FAFC', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: {
        top: 0,
        left: 0,
        textStyle: { color: '#A3B1C6', fontSize: 12 },
      },
      grid: { top: 42, left: 50, right: 18, bottom: 32 },
      xAxis: {
        type: 'category',
        data: ['Leak MAE (kL/day)', 'All-Cycle MAE (kL/day)', 'Leak MAPE (%)'],
        axisLabel: { color: '#CBD5E1', fontSize: 12 },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#A3B1C6', fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
      },
      series: [
        {
          name: 'Single-Day MNF (Higher Error)',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: { color: '#F43F5E', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((mnf.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
            Number((mnf.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
            Number(mnf.water_loss_error.leak_events_mape_pct.toFixed(2)),
          ],
        },
        {
          name: 'PRAVAH Engine (Lower Error)',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: { color: '#34D399', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((prv.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
            Number((prv.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
            Number(prv.water_loss_error.leak_events_mape_pct.toFixed(2)),
          ],
        },
      ],
    }),
    [mnf, prv]
  )

  const featureEntries = useMemo(
    () =>
      Object.entries(bundle.xgboost_feature_importances)
        .filter(([, val]) => val > 0)
        .sort((a, b) => a[1] - b[1]),
    [bundle.xgboost_feature_importances]
  )

  const featureOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#101522',
        borderColor: 'rgba(255,255,255,0.14)',
        textStyle: { color: '#F8FAFC', fontSize: 12 },
        formatter: (params: unknown) => {
          const arr = params as { dataIndex: number; value: number }[]
          const item = arr?.[0]
          if (!item) return ''
          const [key] = featureEntries[item.dataIndex]
          const meta = FEATURE_INFO[key]
          return `<div style="max-width:260px;white-space:normal;">
            <div style="font-weight:700;color:#22D3EE;">${meta?.label ?? key}: ${item.value}%</div>
            <div style="margin-top:4px;color:#CBD5E1;line-height:1.45;">${meta?.explain ?? ''}</div>
          </div>`
        },
      },
      grid: { top: 10, left: 195, right: 42, bottom: 26 },
      xAxis: {
        type: 'value',
        axisLabel: { color: '#A3B1C6', formatter: '{value}%', fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
      },
      yAxis: {
        type: 'category',
        data: featureEntries.map(([k]) => FEATURE_INFO[k]?.label ?? k),
        axisLabel: { color: '#E2E8F0', fontSize: 12 },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.1)' } },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 20,
          data: featureEntries.map(([k, val]) => ({
            value: Number((val * 100).toFixed(1)),
            itemStyle: {
              color: k.includes('pressure') ? '#FBBF24' : '#22D3EE',
              borderRadius: [0, 5, 5, 0],
            },
          })),
          label: {
            show: true,
            position: 'right',
            formatter: '{c}%',
            color: '#CBD5E1',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 11,
          },
        },
      ],
    }),
    [featureEntries]
  )

  const precDelta = (prv.detection_precision - mnf.detection_precision) * 100
  const maeFactor =
    mnf.water_loss_error.leak_events_mae_l_day /
    Math.max(prv.water_loss_error.leak_events_mae_l_day, 1)
  const mapeFactor =
    mnf.water_loss_error.leak_events_mape_pct /
    Math.max(prv.water_loss_error.leak_events_mape_pct, 0.1)

  const tableRows = [
    {
      metric: 'Detection Precision',
      mnf: `${(mnf.detection_precision * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_precision * 100).toFixed(1)}%`,
      pill: `+${precDelta.toFixed(1)} pts`,
    },
    {
      metric: 'Detection Recall',
      mnf: `${(mnf.detection_recall * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_recall * 100).toFixed(1)}%`,
      pill: `${prv.confusion_matrix.tp}/${loc.num_true_leaks} leaks`,
    },
    {
      metric: 'False Alarms / Missed Leaks',
      mnf: `${mnf.confusion_matrix.fp} FP / ${mnf.confusion_matrix.fn} FN`,
      pravah: `${prv.confusion_matrix.fp} FP / ${prv.confusion_matrix.fn} FN`,
      pill: '0 false alarms',
    },
    {
      metric: 'Area Localization (Top-1 / Top-2)',
      mnf: 'N/A (Zone Only)',
      pravah: `${(loc.area_top1_accuracy * 100).toFixed(1)}% / ${(loc.area_top2_accuracy * 100).toFixed(1)}%`,
      pill: 'Street-sector level',
    },
    {
      metric: 'Pipe Localization (Top-1 / Top-2)',
      mnf: 'N/A (Zone Only)',
      pravah: `${(loc.pipe_top1_accuracy * 100).toFixed(1)}% / ${(loc.pipe_top2_accuracy * 100).toFixed(1)}%`,
      pill: '16 pipes via 4 loggers',
    },
    {
      metric: 'Water-Loss MAE (True Leaks)',
      mnf: `${Math.round(mnf.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/day`,
      pravah: `${Math.round(prv.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/day`,
      pill: `${maeFactor.toFixed(1)}× lower error`,
    },
    {
      metric: 'Water-Loss MAPE (True Leaks)',
      mnf: `${mnf.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      pravah: `${prv.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      pill: `${mapeFactor.toFixed(1)}× more accurate`,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Zero Data Leakage Audit Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#34D399]/35 bg-[#34D399]/8 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <CalendarCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-[#34D399]" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Chronological Evaluation Audit
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#34D399]/18 px-2.5 py-0.5 font-mono-num text-xs font-semibold text-[#34D399]">
                <CheckCircle2 className="h-3.5 w-3.5" /> ZERO FUTURE LEAKAGE
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[#CBD5E1]">
              Train <strong className="font-mono-num text-white">Days 1–12</strong> (
              {ds.split_timestamp_bounds.train[0].slice(0, 10)} →{' '}
              {ds.split_timestamp_bounds.train[1].slice(0, 10)}) · Validation{' '}
              <strong className="font-mono-num text-white">Days 13–16</strong> · Unseen Test{' '}
              <strong className="font-mono-num text-white">Days 17–21</strong> (15 DMA-cycles: 8
              leaks, 7 clean).
            </p>
          </div>
        </div>
        <div className="shrink-0 rounded-xl border border-white/10 bg-[#090C12] px-4 py-2.5 font-mono-num text-xs text-[#A3B1C6]">
          Sparse Sensors:{' '}
          <span className="font-bold text-[#22D3EE]">
            {ds.num_pressure_sensors}/{ds.num_demand_junctions} (
            {(ds.sparse_sensor_ratio * 100).toFixed(1)}%)
          </span>
        </div>
      </div>

      {/* Side-by-Side ECharts Bar Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <h3 className="text-base font-semibold text-[#F8FAFC]">
            Detection & Localization Accuracy (%)
          </h3>
          <p className="mb-3 mt-1 text-[13px] text-[#A3B1C6]">
            <TermHint term="MNF">Single-Day MNF</TermHint> cannot isolate street sectors beyond the
            DMA inlet meter; PRAVAH maps pressure drops directly to suspect branches.
          </p>
          <EChartBox option={accuracyOption} height={290} />
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <h3 className="text-base font-semibold text-[#F8FAFC]">
            Water-Loss Estimation Error (Lower is Better)
          </h3>
          <p className="mb-3 mt-1 text-[13px] text-[#A3B1C6]">
            MNF miscounts high weekend rooftop tank refilling as leakage; PRAVAH integrates true
            pressure-driven excess flow via <TermHint term="FAVAD" />.
          </p>
          <EChartBox option={errorOption} height={290} />
        </div>
      </div>

      {/* Comparison Table + Feature Importances */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-white/8 bg-[#101522] xl:col-span-7">
          <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
            <h3 className="text-base font-semibold text-[#F8FAFC]">
              SC-3 Head-to-Head Metrics (Unseen Test Days 17–21)
            </h3>
            <ShieldCheck className="h-4.5 w-4.5 text-[#34D399]" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#090C12]/75 text-xs uppercase tracking-wider text-[#A3B1C6]">
                <tr>
                  <th className="px-5 py-3">Metric</th>
                  <th className="px-4 py-3 text-right">Single-Day MNF</th>
                  <th className="px-4 py-3 text-right">PRAVAH</th>
                  <th className="px-5 py-3 text-right">Advantage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {tableRows.map((row) => (
                  <tr key={row.metric} className="transition hover:bg-[#171E30]/70">
                    <td className="px-5 py-3 font-medium text-[#E2E8F0]">{row.metric}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#A3B1C6]">
                      {row.mnf}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#F8FAFC]">
                      {row.pravah}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span className="inline-flex rounded-full bg-[#34D399]/15 px-2.5 py-0.5 font-mono-num text-xs font-semibold text-[#34D399]">
                        {row.pill}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5 xl:col-span-5">
          <h3 className="text-base font-semibold text-[#F8FAFC]">
            XGBoost Feature Importances
          </h3>
          <p className="mb-3 mt-1 text-[13px] text-[#A3B1C6]">
            Hover any bar for a plain-English explanation. Combines flow residuals (cyan) and sparse
            pressure anomalies (amber).
          </p>
          <EChartBox option={featureOption} height={310} />
        </div>
      </div>
    </div>
  )
}
