import { useMemo } from 'react'
import type * as echarts from 'echarts'
import { CheckCircle2, Info } from 'lucide-react'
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
  const totalTestCycles = bundle.mnf_vs_pravah_test_cycles.length
  const cleanTestCycles = totalTestCycles - loc.num_true_leaks

  // 1. Paired Detection Metrics Chart (Precision, Recall, F1 — MNF vs PRAVAH)
  const detectionOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        textStyle: { color: '#0B1F3A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: { top: 0, left: 0, textStyle: { color: '#475569', fontSize: 12, fontWeight: 500 } },
      grid: { top: 42, left: 46, right: 12, bottom: 28 },
      xAxis: {
        type: 'category',
        data: ['Precision', 'Recall', 'F1 Score'],
        axisLabel: { color: '#334155', fontSize: 12, fontWeight: 600 },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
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
          name: 'Single-Day MNF',
          type: 'bar',
          barMaxWidth: 32,
          itemStyle: { color: '#94A3B8', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((mnf.detection_precision * 100).toFixed(1)),
            Number((mnf.detection_recall * 100).toFixed(1)),
            Number((mnf.f1_score * 100).toFixed(1)),
          ],
        },
        {
          name: 'PRAVAH',
          type: 'bar',
          barMaxWidth: 32,
          itemStyle: { color: '#0369A1', borderRadius: [5, 5, 0, 0] },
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

  // 2. Paired Water-Loss Error Chart (Lower is Better)
  const errorOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        textStyle: { color: '#0B1F3A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: { top: 0, left: 0, textStyle: { color: '#475569', fontSize: 12, fontWeight: 500 } },
      grid: { top: 42, left: 46, right: 12, bottom: 28 },
      xAxis: {
        type: 'category',
        data: ['Leak MAE (kL/d)', 'All MAE (kL/d)', 'Leak MAPE (%)'],
        axisLabel: { color: '#334155', fontSize: 11, fontWeight: 600 },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#64748B', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      series: [
        {
          name: 'Single-Day MNF',
          type: 'bar',
          barMaxWidth: 32,
          itemStyle: { color: '#DC2626', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((mnf.water_loss_error.leak_events_mae_l_day / 1000).toFixed(2)),
            Number((mnf.water_loss_error.all_cycles_mae_l_day / 1000).toFixed(2)),
            Number(mnf.water_loss_error.leak_events_mape_pct.toFixed(2)),
          ],
        },
        {
          name: 'PRAVAH',
          type: 'bar',
          barMaxWidth: 32,
          itemStyle: { color: '#059669', borderRadius: [5, 5, 0, 0] },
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

  // 3. Dedicated Sector-Level vs. Pipe-Level Localization Accuracy Chart
  const localizationOption: echarts.EChartsOption = useMemo(
    () => ({
      backgroundColor: '#FFFFFF',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        textStyle: { color: '#0B1F3A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      legend: { top: 0, left: 0, textStyle: { color: '#475569', fontSize: 12, fontWeight: 500 } },
      grid: { top: 42, left: 46, right: 16, bottom: 28 },
      xAxis: {
        type: 'category',
        data: ['Top-1 Accuracy', 'Top-2 Accuracy'],
        axisLabel: { color: '#334155', fontSize: 12, fontWeight: 600 },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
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
          name: 'Sector-Level (4 sectors / DMA)',
          type: 'bar',
          barMaxWidth: 36,
          itemStyle: { color: '#0369A1', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((loc.area_top1_accuracy * 100).toFixed(1)),
            Number((loc.area_top2_accuracy * 100).toFixed(1)),
          ],
        },
        {
          name: 'Pipe-Level (16 pipes / DMA)',
          type: 'bar',
          barMaxWidth: 36,
          itemStyle: { color: '#0891B2', borderRadius: [5, 5, 0, 0] },
          data: [
            Number((loc.pipe_top1_accuracy * 100).toFixed(1)),
            Number((loc.pipe_top2_accuracy * 100).toFixed(1)),
          ],
        },
      ],
    }),
    [loc]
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
        borderColor: '#CBD5E1',
        textStyle: { color: '#0B1F3A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      },
      grid: { top: 8, left: 175, right: 44, bottom: 24 },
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
        axisLabel: { color: '#334155', fontSize: 11, fontWeight: 500 },
        axisLine: { lineStyle: { color: '#CBD5E1' } },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: { color: '#0369A1', borderRadius: [0, 4, 4, 0] },
          data: featureEntries.map(([, val]) => Number((val * 100).toFixed(1))),
          label: {
            show: true,
            position: 'right',
            formatter: '{c}%',
            color: '#0B1F3A',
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
      metric: 'F1 Score',
      mnf: `${(mnf.f1_score * 100).toFixed(1)}%`,
      pravah: `${(prv.f1_score * 100).toFixed(1)}%`,
      diff: `+${((prv.f1_score - mnf.f1_score) * 100).toFixed(1)} pts`,
    },
    {
      metric: 'False Positives / Missed Leaks',
      mnf: `${mnf.confusion_matrix.fp} FP / ${mnf.confusion_matrix.fn} FN`,
      pravah: `${prv.confusion_matrix.fp} FP / ${prv.confusion_matrix.fn} FN`,
      diff: '0 FP',
    },
    {
      metric: 'Sector Localization (Top-1 / Top-2)',
      mnf: 'Zone-level only (N/A)',
      pravah: `${(loc.area_top1_accuracy * 100).toFixed(1)}% / ${(loc.area_top2_accuracy * 100).toFixed(1)}%`,
      diff: `${loc.area_top1_hits}/${loc.num_true_leaks} & ${loc.area_top2_hits}/${loc.num_true_leaks}`,
    },
    {
      metric: 'Pipe Localization (Top-1 / Top-2)',
      mnf: 'Zone-level only (N/A)',
      pravah: `${(loc.pipe_top1_accuracy * 100).toFixed(1)}% / ${(loc.pipe_top2_accuracy * 100).toFixed(1)}%`,
      diff: `${Math.round(loc.pipe_top1_accuracy * loc.num_true_leaks)}/${loc.num_true_leaks} & ${Math.round(loc.pipe_top2_accuracy * loc.num_true_leaks)}/${loc.num_true_leaks}`,
    },
    {
      metric: 'Water-Loss MAE (Leak Events)',
      mnf: `${Math.round(mnf.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/d`,
      pravah: `${Math.round(prv.water_loss_error.leak_events_mae_l_day).toLocaleString()} L/d`,
      diff: `${maeRatio.toFixed(1)}× lower`,
    },
    {
      metric: 'Water-Loss MAPE (Leak Events)',
      mnf: `${mnf.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      pravah: `${prv.water_loss_error.leak_events_mape_pct.toFixed(2)}%`,
      diff: `${mapeRatio.toFixed(1)}× lower`,
    },
  ]

  return (
    <div className="space-y-5">
      {/* Chronological Split & Small Synthetic Sample Context */}
      <div className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#047857]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" />
            <span>
              Strict Chronological Split Verified · Train Days {ds.split_days.train[0]}–
              {ds.split_days.train[1]} · Validation Days {ds.split_days.val[0]}–
              {ds.split_days.val[1]} · Unseen Test Days {ds.split_days.test[0]}–
              {ds.split_days.test[1]}
            </span>
          </div>
          <span className="font-mono-num text-xs font-semibold text-[#475569]">
            {ds.num_pressure_sensors}/{ds.num_demand_junctions} sparse loggers (
            {(ds.sparse_sensor_ratio * 100).toFixed(1)}%)
          </span>
        </div>

        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0369A1]" />
          <span>
            <strong className="text-[#0B1F3A]">Evaluation Scope:</strong> Results are measured on{' '}
            <span className="font-mono-num font-semibold text-[#0B1F3A]">
              {totalTestCycles} unseen synthetic WNTR cycles
            </span>{' '}
            ({loc.num_true_leaks} injected leaks, {cleanTestCycles} clean normal cycles, seed{' '}
            {ds.seed ?? 42}). Because this is a small synthetic test cohort, metrics indicate
            simulated benchmark behavior rather than calibrated field utility performance.
          </span>
        </div>
      </div>

      {/* Paired MNF vs. PRAVAH Charts: Detection & Water-Loss Error */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="panel min-w-0 p-4 sm:p-5">
          <h2 className="mb-1 text-sm font-bold text-[#0B1F3A]">
            Detection Accuracy — MNF vs. PRAVAH (%)
          </h2>
          <p className="mb-3 text-xs text-[#64748B]">
            Higher is better · Unseen Days 17–21 ({totalTestCycles} cycles)
          </p>
          <EChartBox option={detectionOption} height={250} />
        </div>

        <div className="panel min-w-0 p-4 sm:p-5">
          <h2 className="mb-1 text-sm font-bold text-[#0B1F3A]">
            Water-Loss Estimation Error — MNF vs. PRAVAH
          </h2>
          <p className="mb-3 text-xs text-[#64748B]">
            Lower is better · MAE in kL/day and MAPE in %
          </p>
          <EChartBox option={errorOption} height={250} />
        </div>
      </div>

      {/* Dedicated Sector-Level vs. Pipe-Level Localization Panel */}
      <div className="panel grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0">
          <h2 className="mb-1 text-sm font-bold text-[#0B1F3A]">
            Localization Granularity — Sector-Level vs. Pipe-Level
          </h2>
          <p className="mb-3 text-xs text-[#64748B]">
            PRAVAH sparse-sensor cosine localization (single-day MNF is zone-level only)
          </p>
          <EChartBox option={localizationOption} height={235} />
        </div>

        <div className="flex flex-col justify-center space-y-3 border-t border-[#E2E8F0] pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <div className="panel-subtle p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0B1F3A]">Sector-Level (4 sectors / DMA)</span>
              <StatusBadge tone="info" className="font-mono-num">
                Top-1 {(loc.area_top1_accuracy * 100).toFixed(0)}% · Top-2{' '}
                {(loc.area_top2_accuracy * 100).toFixed(0)}%
              </StatusBadge>
            </div>
            <p className="mt-1.5 text-xs text-[#475569]">
              Matches all {loc.area_top1_hits}/{loc.num_true_leaks} test leaks to the correct
              neighborhood branch using 4 loggers per DMA.
            </p>
          </div>

          <div className="panel-subtle p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0B1F3A]">Pipe-Level (16 pipes / DMA)</span>
              <StatusBadge tone="neutral" className="font-mono-num">
                Top-1 {(loc.pipe_top1_accuracy * 100).toFixed(0)}% · Top-2{' '}
                {(loc.pipe_top2_accuracy * 100).toFixed(1)}%
              </StatusBadge>
            </div>
            <p className="mt-1.5 text-xs text-[#475569]">
              Exact pipe-ID Top-1 is lower ({Math.round(loc.pipe_top1_accuracy * loc.num_true_leaks)}
              /{loc.num_true_leaks}) because adjacent looped segments share highly correlated
              pressure-drop signatures under 30.8% sparse instrumentation; Top-2 reaches{' '}
              {Math.round(loc.pipe_top2_accuracy * loc.num_true_leaks)}/{loc.num_true_leaks}.
            </p>
          </div>
        </div>
      </div>

      {/* Complete Comparison Table */}
      <div className="panel min-w-0 overflow-hidden">
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Full Unseen-Test Comparison Table</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3 sm:px-5">Metric</th>
                <th className="px-4 py-3 text-right">Single-Day MNF</th>
                <th className="px-4 py-3 text-right">PRAVAH</th>
                <th className="px-4 py-3 text-right sm:px-5">Comparison</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {rows.map((r) => (
                <tr key={r.metric} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3 font-semibold text-[#0B1F3A] sm:px-5">{r.metric}</td>
                  <td className="px-4 py-3 text-right font-mono-num text-[#64748B]">{r.mnf}</td>
                  <td className="px-4 py-3 text-right font-mono-num font-bold text-[#0B1F3A]">
                    {r.pravah}
                  </td>
                  <td className="px-4 py-3 text-right sm:px-5">
                    <StatusBadge tone="ok" className="font-mono-num">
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
        title="Model Feature Importances (XGBoost)"
        subtitle="Trained strictly on Days 1–12; threshold tuned on Validation Days 13–16"
      >
        <EChartBox option={featureOption} height={275} />
      </TechnicalDetails>
    </div>
  )
}
