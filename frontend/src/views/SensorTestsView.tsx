import { useMemo, useState } from 'react'
import type * as echarts from 'echarts'
import { AlertTriangle, CheckCircle2, Database } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { KpiTile, SegmentedControl, StatusBadge } from '../components/ui/Primitives'
import { findExactSensitivityScenario } from '../lib/api'
import { cn } from '../lib/cn'
import type { DemoBundle, SensitivityRow } from '../types/pravah'

interface SensorTestsViewProps {
  bundle: DemoBundle
}

type SweepMode = 'noise' | 'dropout' | 'combined'

const MODE_OPTIONS: { value: SweepMode; label: string }[] = [
  { value: 'noise', label: 'Gaussian Noise' },
  { value: 'dropout', label: 'Missing Data' },
  { value: 'combined', label: 'Combined 10% + 15%' },
]

function statusMeta(level: SensitivityRow['warning_level']) {
  if (level === 'NOMINAL') return { text: 'Nominal', tone: 'ok' as const }
  if (level === 'DEGRADED_WARN') return { text: 'Degraded Warning', tone: 'warn' as const }
  return { text: 'High Uncertainty Alert', tone: 'crit' as const }
}

function buildSweepChart(
  rows: SensitivityRow[],
  field: 'noise_pct' | 'dropout_pct',
  activeValue: number | null
): echarts.EChartsOption {
  const xLabels = rows.map((r) => `${r[field]}%`)
  const activeLabel = activeValue !== null ? `${activeValue}%` : null

  return {
    backgroundColor: '#FFFFFF',
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#FFFFFF',
      borderColor: '#CBD5E1',
      textStyle: { color: '#0B1F3A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
    },
    legend: { top: 0, left: 0, textStyle: { color: '#475569', fontSize: 12, fontWeight: 500 } },
    grid: { top: 44, left: 46, right: 16, bottom: 28 },
    xAxis: {
      type: 'category',
      data: xLabels,
      boundaryGap: false,
      axisLabel: { color: '#334155', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
      axisLine: { lineStyle: { color: '#CBD5E1' } },
    },
    yAxis: {
      type: 'value',
      min: 0,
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
        name: 'Precision',
        type: 'line',
        smooth: 0.15,
        symbolSize: 6,
        lineStyle: { color: '#059669', width: 2 },
        itemStyle: { color: '#059669' },
        data: rows.map((r) => Number((r.detection_precision * 100).toFixed(1))),
      },
      {
        name: 'Recall',
        type: 'line',
        smooth: 0.15,
        symbolSize: 7,
        lineStyle: { color: '#0369A1', width: 2.3 },
        itemStyle: { color: '#0369A1' },
        data: rows.map((r) => Number((r.detection_recall * 100).toFixed(1))),
        markLine:
          activeLabel !== null
            ? {
                silent: true,
                symbol: 'none',
                lineStyle: { color: '#0B1F3A', type: 'dashed', width: 1.3 },
                label: { show: false },
                data: [{ xAxis: activeLabel }],
              }
            : undefined,
      },
      {
        name: 'Sector Top-2',
        type: 'line',
        smooth: 0.15,
        symbolSize: 6,
        lineStyle: { color: '#D97706', width: 2 },
        itemStyle: { color: '#D97706' },
        data: rows.map((r) => Number((r.localization_top2_accuracy * 100).toFixed(1))),
      },
      {
        name: 'MAPE %',
        type: 'line',
        smooth: 0.15,
        symbolSize: 5,
        lineStyle: { color: '#DC2626', width: 1.8, type: 'dashed' },
        itemStyle: { color: '#DC2626' },
        data: rows.map((r) => Number(r.water_loss_mape_pct.toFixed(1))),
      },
    ],
  }
}

export function SensorTestsView({ bundle }: SensorTestsViewProps) {
  const matrix = bundle.noise_dropout_sensitivity
  const [mode, setMode] = useState<SweepMode>('noise')
  const [noisePct, setNoisePct] = useState(0)
  const [dropoutPct, setDropoutPct] = useState(0)

  const noiseOptions = useMemo(
    () => matrix.gaussian_noise_sweep.map((r) => ({ value: r.noise_pct, label: `${r.noise_pct}%` })),
    [matrix.gaussian_noise_sweep]
  )
  const dropoutOptions = useMemo(
    () =>
      matrix.missing_data_dropout_sweep.map((r) => ({
        value: r.dropout_pct,
        label: `${r.dropout_pct}%`,
      })),
    [matrix.missing_data_dropout_sweep]
  )

  const combinedRow = matrix.combined_stress[0]

  const activeRow: SensitivityRow = useMemo(() => {
    const exact = findExactSensitivityScenario(matrix, noisePct, dropoutPct)
    return exact ?? matrix.gaussian_noise_sweep[0]
  }, [matrix, noisePct, dropoutPct])

  const handleModeChange = (next: SweepMode) => {
    setMode(next)
    if (next === 'noise') {
      setDropoutPct(0)
      if (!matrix.gaussian_noise_sweep.some((r) => Math.abs(r.noise_pct - noisePct) < 0.01)) {
        setNoisePct(0)
      }
    } else if (next === 'dropout') {
      setNoisePct(0)
      if (
        !matrix.missing_data_dropout_sweep.some((r) => Math.abs(r.dropout_pct - dropoutPct) < 0.01)
      ) {
        setDropoutPct(0)
      }
    } else if (combinedRow) {
      setNoisePct(combinedRow.noise_pct)
      setDropoutPct(combinedRow.dropout_pct)
    }
  }

  const selectScenarioRow = (r: SensitivityRow) => {
    setNoisePct(r.noise_pct)
    setDropoutPct(r.dropout_pct)
    if (r.noise_pct > 0 && r.dropout_pct > 0) setMode('combined')
    else if (r.dropout_pct > 0) setMode('dropout')
    else setMode('noise')
  }

  const noiseOption = useMemo(
    () => buildSweepChart(matrix.gaussian_noise_sweep, 'noise_pct', dropoutPct === 0 ? noisePct : null),
    [matrix.gaussian_noise_sweep, noisePct, dropoutPct]
  )

  const dropoutOption = useMemo(
    () =>
      buildSweepChart(
        matrix.missing_data_dropout_sweep,
        'dropout_pct',
        noisePct === 0 ? dropoutPct : null
      ),
    [matrix.missing_data_dropout_sweep, dropoutPct, noisePct]
  )

  const allRows = [
    ...matrix.gaussian_noise_sweep,
    ...matrix.missing_data_dropout_sweep.slice(1),
    ...matrix.combined_stress,
  ]

  const meta = statusMeta(activeRow.warning_level)

  return (
    <div className="space-y-5">
      {/* Honest Precomputed Benchmark Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs text-[#334155]">
        <span className="inline-flex items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-[#0369A1]" />
          <span>
            <strong className="text-[#0B1F3A]">Precomputed Benchmark Scenarios:</strong> Each option
            loads an exact WNTR stress-test run from{' '}
            <code className="font-mono-num text-[#0369A1]">/api/v1/sensitivity</code> (no live
            re-simulation or fabricated intermediate interpolation).
          </span>
        </span>
        <StatusBadge tone="info" className="font-mono-num">
          {allRows.length} evaluated runs
        </StatusBadge>
      </div>

      {/* Exact Precomputed Scenario Selector Bar */}
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            options={MODE_OPTIONS}
            value={mode}
            onChange={handleModeChange}
            ariaLabel="Stress test sweep category"
          />

          {mode === 'noise' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#64748B]">Noise Level:</span>
              <SegmentedControl
                options={noiseOptions}
                value={noisePct}
                onChange={(val) => {
                  setNoisePct(val)
                  setDropoutPct(0)
                }}
                ariaLabel="Gaussian sensor noise percentage"
              />
            </div>
          )}

          {mode === 'dropout' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-[#64748B]">Random Dropout:</span>
              <SegmentedControl
                options={dropoutOptions}
                value={dropoutPct}
                onChange={(val) => {
                  setNoisePct(0)
                  setDropoutPct(val)
                }}
                ariaLabel="Missing telemetry dropout percentage"
              />
            </div>
          )}

          {mode === 'combined' && combinedRow && (
            <span className="font-mono-num text-xs font-semibold text-[#0B1F3A]">
              {combinedRow.scenario}
            </span>
          )}
        </div>

        <StatusBadge tone={meta.tone} dot>
          {meta.text}
        </StatusBadge>
      </div>

      {/* Selected Scenario Metrics (2-col mobile, 3-col tablet, 6-col desktop — zero clipping) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <KpiTile
          label="Precision"
          value={(activeRow.detection_precision * 100).toFixed(1)}
          unit="%"
          context="Unseen test days"
        />
        <KpiTile
          label="Recall"
          value={(activeRow.detection_recall * 100).toFixed(1)}
          unit="%"
          context={`F1 ${(activeRow.f1_score * 100).toFixed(1)}%`}
          tone={activeRow.detection_recall < 0.8 ? 'crit' : 'info'}
        />
        <KpiTile
          label="Sector Top-1"
          value={(activeRow.localization_top1_accuracy * 100).toFixed(1)}
          unit="%"
          context={`Top-2: ${(activeRow.localization_top2_accuracy * 100).toFixed(1)}%`}
        />
        <KpiTile
          label="Loss Error"
          value={activeRow.water_loss_mape_pct.toFixed(1)}
          unit="%"
          context={`MAE ${Math.round(activeRow.water_loss_mae_l_day).toLocaleString()} L/d`}
          tone={activeRow.water_loss_mape_pct > 25 ? 'crit' : 'neutral'}
        />
        <KpiTile
          label="Confidence Factor"
          value={`${(activeRow.confidence_degradation_factor * 100).toFixed(1)}`}
          unit="%"
          context={`Mean adj: ${(activeRow.mean_adjusted_confidence * 100).toFixed(1)}%`}
          tone={
            activeRow.confidence_degradation_factor < 0.75
              ? 'crit'
              : activeRow.confidence_degradation_factor < 0.98
                ? 'warn'
                : 'ok'
          }
        />
        <KpiTile
          label="NaNs After Clean"
          value={String(activeRow.nan_count_after_cleaning)}
          context="Rolling median + interp"
          tone="ok"
        />
      </div>

      {/* Active Scenario Confidence Degradation & Engine Warnings */}
      <div
        className={cn(
          'panel flex items-start gap-3 px-4 py-3.5 text-xs',
          activeRow.warning_level === 'HIGH_UNCERTAINTY_ALERT'
            ? 'border-[#FECACA] bg-[#FEF2F2]/70 text-[#991B1B]'
            : activeRow.warning_level === 'DEGRADED_WARN'
              ? 'border-[#FDE68A] bg-[#FFFBEB]/80 text-[#92400E]'
              : 'border-[#A7F3D0] bg-[#ECFDF5]/70 text-[#065F46]'
        )}
      >
        {activeRow.warnings.length > 0 ? (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-semibold">
            {activeRow.scenario} — Degradation Multiplier{' '}
            <span className="font-mono-num">
              {activeRow.confidence_degradation_factor.toFixed(4)}×
            </span>
          </div>
          {activeRow.warnings.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {activeRow.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5">
              Telemetry quality nominal — no confidence degradation penalty applied.
            </p>
          )}
        </div>
      </div>

      {/* Dual Precomputed Degradation Curves */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="panel min-w-0 p-4 sm:p-5">
          <h2 className="mb-1 text-sm font-bold text-[#0B1F3A]">Gaussian Sensor Noise Sweep</h2>
          <p className="mb-3 text-xs text-[#64748B]">
            Evaluated at 0%, 2%, 5%, 10%, and 15% added noise (0% extra dropout)
          </p>
          <EChartBox option={noiseOption} height={260} />
        </div>

        <div className="panel min-w-0 p-4 sm:p-5">
          <h2 className="mb-1 text-sm font-bold text-[#0B1F3A]">Missing-Data Dropout Sweep</h2>
          <p className="mb-3 text-xs text-[#64748B]">
            Evaluated at 0%, 5%, 15%, and 30% random telemetry dropout (0% extra noise)
          </p>
          <EChartBox option={dropoutOption} height={260} />
        </div>
      </div>

      {/* Full Evaluated Scenario Matrix Table */}
      <div className="panel min-w-0 overflow-hidden">
        <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <h2 className="text-sm font-bold text-[#0B1F3A]">
            All Precomputed Stress Scenarios (click row to inspect)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
              <tr>
                <th className="px-4 py-3 sm:px-5">Scenario</th>
                <th className="px-3 py-3 text-right">Precision</th>
                <th className="px-3 py-3 text-right">Recall</th>
                <th className="px-3 py-3 text-right">Top-1</th>
                <th className="px-3 py-3 text-right">Top-2</th>
                <th className="px-3 py-3 text-right">MAPE</th>
                <th className="px-3 py-3 text-right">Conf Factor</th>
                <th className="px-4 py-3 text-right sm:px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {allRows.map((r) => {
                const selected =
                  Math.abs(r.noise_pct - noisePct) < 0.01 &&
                  Math.abs(r.dropout_pct - dropoutPct) < 0.01
                const st = statusMeta(r.warning_level)
                return (
                  <tr
                    key={r.scenario}
                    onClick={() => selectScenarioRow(r)}
                    className={cn(
                      'cursor-pointer transition-colors',
                      selected ? 'bg-[#F0F9FF]' : 'hover:bg-[#F8FAFC]'
                    )}
                  >
                    <td className="px-4 py-3 font-semibold text-[#0B1F3A] sm:px-5">{r.scenario}</td>
                    <td className="px-3 py-3 text-right font-mono-num text-[#334155]">
                      {(r.detection_precision * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-[#334155]">
                      {(r.detection_recall * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-[#334155]">
                      {(r.localization_top1_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-[#334155]">
                      {(r.localization_top2_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-[#334155]">
                      {r.water_loss_mape_pct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-[#334155]">
                      {r.confidence_degradation_factor.toFixed(2)}×
                    </td>
                    <td className="px-4 py-3 text-right sm:px-5">
                      <StatusBadge tone={st.tone}>{st.text}</StatusBadge>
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
