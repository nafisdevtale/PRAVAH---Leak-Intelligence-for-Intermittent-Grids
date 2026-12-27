import { useMemo } from 'react'
import * as echarts from 'echarts'
import { CheckCircle2 } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { StatusBadge, TechnicalDetails } from '../components/ui/Primitives'
import type { DemoBundle } from '../types/pravah'

interface AccuracyProofViewProps {
  bundle: DemoBundle
}

const FEATURE_LABELS: Record<string, string> = {
  cusum_persistence_frac: 'Excess Flow Duration (CUSUM)',
  excess_flow_median_lps: 'Median Excess Flow (L/s)',
  excess_flow_late_lps: 'Late-Window Excess Flow',
  excess_flow_mean_lps: 'Mean Excess Flow',
  floor_excess_lps: 'Tank-Fill Floor Shift',
  cusum_peak: 'CUSUM Peak Score',
  excess_flow_ratio: 'Excess / Baseline Ratio',
  pressure_residual_snr: 'Pressure Drop SNR',
  max_spatial_pressure_resid_m: 'Max Sensor Pressure Drop',
}

export function AccuracyProofView({ bundle }: AccuracyProofViewProps) {
  const ds = bundle.dataset_summary
  const mnf = bundle.benchmark_comparison.conventional_single_day_mnf
  const prv = bundle.benchmark_comparison.pravah_engine
  const loc = prv.localization

  const accuracyOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8F0',
        textStyle: { color: '#0F172A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: { top: 0, left: 0, textStyle: { color: '#475569', fontSize: 12, fontWeight: 600 } },
      grid: { top: 44, left: 46, right: 12, bottom: 28 },
      xAxis: {
        type: 'category',
        data: ['Precision', 'Recall', 'F1', 'Area T1', 'Area T2', 'Pipe T2'],
        axisLabel: { color: '#475569', fontSize: 12, fontWeight: 500 },
        axisLine: { lineStyle: { color: '#E2E8F0' } },
      },
      yAxis: {
        type: 'value',
        max: 105,
        axisLabel: {
          color: '#64748B',
          formatter: '{value}%',
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      series: [
        {
          name: 'Standard MNF',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#94A3B8', borderRadius: [8, 8, 0, 0] },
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
          name: 'PRAVAH',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#0EA5E9' },
              { offset: 1, color: '#0369A1' },
            ]),
            borderRadius: [8, 8, 0, 0],
          },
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
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8F0',
        textStyle: { color: '#0F172A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: { top: 0, left: 0, textStyle: { color: '#475569', fontSize: 12, fontWeight: 600 } },
      grid: { top: 44, left: 48, right: 12, bottom: 28 },
      xAxis: {
        type: 'category',
        data: ['Leak MAE (kL/d)', 'All-Cycle MAE (kL/d)', 'Leak MAPE (%)'],
        axisLabel: { color: '#475569', fontSize: 12, fontWeight: 500 },
        axisLine: { lineStyle: { color: '#E2E8F0' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      series: [
        {
          name: 'Standard MNF',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#FB7185' },
              { offset: 1, color: '#E11D48' },
            ]),
            borderRadius: [8, 8, 0, 0],
          },
          data: [
            Number((mnf.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
            Number((mnf.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
            Number(mnf.water_loss_error.leak_events_mape_pct.toFixed(2)),
          ],
        },
        {
          name: 'PRAVAH',
          type: 'bar',
          barMaxWidth: 34,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#10B981' },
              { offset: 1, color: '#059669' },
            ]),
            borderRadius: [8, 8, 0, 0],
          },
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
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8F0',
        textStyle: { color: '#0F172A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      grid: { top: 8, left: 196, right: 44, bottom: 24 },
      xAxis: {
        type: 'value',
        axisLabel: {
          color: '#64748B',
          formatter: '{value}%',
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      yAxis: {
        type: 'category',
        data: featureEntries.map(([k]) => FEATURE_LABELS[k] ?? k),
        axisLabel: { color: '#334155', fontSize: 12, fontWeight: 500 },
        axisLine: { lineStyle: { color: '#E2E8F0' } },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: '#0369A1' },
              { offset: 1, color: '#0D9488' },
            ]),
            borderRadius: [0, 8, 8, 0],
          },
          data: featureEntries.map(([, val]) => Number((val * 100).toFixed(1))),
          label: {
            show: true,
            position: 'right',
            formatter: '{c}%',
            color: '#0369A1',
            fontWeight: 600,
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 11,
          },
        },
      ],
    }),
    [featureEntries]
  )

  const precPts = (prv.detection_precision - mnf.detection_precision) * 100
  const maeRatio =
    mnf.water_loss_error.leak_events_mae_l_day /
    Math.max(prv.water_loss_error.leak_events_mae_l_day, 1)
  const mapeRatio =
    mnf.water_loss_error.leak_events_mape_pct /
    Math.max(prv.water_loss_error.leak_events_mape_pct, 0.1)

  const rows = [
    {
      metric: 'Detection Precision',
      mnf: `${(mnf.detection_precision * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_precision * 100).toFixed(1)}%`,
      diff: `+${precPts.toFixed(1)} pts`,
    },
    {
      metric: 'Detection Recall',
      mnf: `${(mnf.detection_recall * 100).toFixed(1)}%`,
      pravah: `${(prv.detection_recall * 100).toFixed(1)}%`,
      diff: `${prv.confusion_matrix.tp}/${loc.num_true_leaks} leaks`,
    },
    {
      metric: 'False Alarms / Missed Leaks',
      mnf: `${mnf.confusion_matrix.fp} FP / ${mnf.confusion_matrix.fn} FN`,
      pravah: `${prv.confusion_matrix.fp} FP / ${prv.confusion_matrix.fn} FN`,
      diff: '0 FP',
    },
    {
      metric: 'Area Localization (Top-1 / Top-2)',
      mnf: 'Zone only',
      pravah: `${(loc.area_top1_accuracy * 100).toFixed(1)}% / ${(loc.area_top2_accuracy * 100).toFixed(1)}%`,
      diff: 'Street sector',
    },
    {
      metric: 'Pipe Localization (Top-1 / Top-2)',
      mnf: 'Zone only',
      pravah: `${(loc.pipe_top1_accuracy * 100).toFixed(1)}% / ${(loc.pipe_top2_accuracy * 100).toFixed(1)}%`,
      diff: '4 loggers / zone',
    },
    {
      metric: 'Water-Loss MAE (Leaks)',
      mnf: `${Math.round(mnf.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/d`,
      pravah: `${Math.round(prv.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/d`,
      diff: `${maeRatio.toFixed(1)}× lower`,
    },
    {
      metric: 'Water-Loss MAPE (Leaks)',
      mnf: `${mnf.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      pravah: `${prv.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      diff: `${mapeRatio.toFixed(1)}× lower`,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Crisp Emerald Verification Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.07] px-5 py-3.5 text-xs font-semibold text-emerald-900">
        <span className="inline-flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          Fair Chronological Split · Train D1–12 · Val D13–16 · Test D17–21
        </span>
        <span className="rounded-full bg-white/85 px-3 py-0.5 font-mono-num text-emerald-800 ring-1 ring-emerald-500/20">
          {ds.num_pressure_sensors}/{ds.num_demand_junctions} sparse loggers (
          {(ds.sparse_sensor_ratio * 100).toFixed(1)}%)
        </span>
      </div>

      {/* Side-by-Side ECharts Rounded Bar Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="bento-card p-6">
          <h2 className="mb-3 text-[15px] font-bold text-[#0C2340]">
            Detection & Localization (%)
          </h2>
          <EChartBox option={accuracyOption} height={280} />
        </div>

        <div className="bento-card p-6">
          <h2 className="mb-3 text-[15px] font-bold text-[#0C2340]">Water-Loss Error</h2>
          <EChartBox option={errorOption} height={280} />
        </div>
      </div>

      {/* Comparison Table */}
      <div className="bento-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-6 py-3.5">Metric</th>
                <th className="px-4 py-3.5 text-right">Standard MNF</th>
                <th className="px-4 py-3.5 text-right">PRAVAH</th>
                <th className="px-6 py-3.5 text-right">Improvement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.metric} className="transition hover:bg-slate-50/80">
                  <td className="px-6 py-3.5 font-semibold text-slate-900">{r.metric}</td>
                  <td className="px-4 py-3.5 text-right font-mono-num text-slate-500">{r.mnf}</td>
                  <td className="px-4 py-3.5 text-right font-mono-num font-bold text-[#0C2340]">
                    {r.pravah}
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <StatusBadge tone="healthy" className="font-mono-num">
                      {r.diff}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collapsible XGBoost Feature Importances */}
      <TechnicalDetails
        title="Technical details"
        subtitle="XGBoost feature importances trained chronologically on Days 1–12"
      >
        <EChartBox option={featureOption} height={285} />
      </TechnicalDetails>
    </div>
  )
}
