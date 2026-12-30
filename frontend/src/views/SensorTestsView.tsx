import { useMemo, useState } from 'react'
import * as echarts from 'echarts'
import { AlertTriangle, CheckCircle2, Database } from 'lucide-react'
import type { DemoBundle, SensitivityRow } from '../types/pravah'
import { findExactSensitivityScenario } from '../lib/api'
import { cn } from '../lib/cn'
import { EChartBox } from '../components/charts/EChartBox'
import {
  AnimatedMetric,
  MotionCard,
  SectionHeader,
  SegmentedControl,
  StatusBadge,
} from '../components/ui/Primitives'
import { RadialDialGauge } from '../components/ui/WaterWidgets'

type StressMode = 'noise' | 'dropout' | 'combined'

const MODE_OPTIONS: { value: StressMode; label: string }[] = [
  { value: 'noise', label: 'Noisy Sensors' },
  { value: 'dropout', label: 'Missing Data' },
  { value: 'combined', label: '10% Noise + 15% Missing' },
]

function statusMeta(level: SensitivityRow['warning_level']) {
  if (level === 'HIGH_UNCERTAINTY_ALERT') {
    return { tone: 'crit' as const, text: 'High Uncertainty Alert' }
  }
  if (level === 'DEGRADED_WARN') {
    return { tone: 'warn' as const, text: 'Degraded Warning' }
  }
  return { tone: 'ok' as const, text: 'Nominal' }
}

function buildSweepChart(
  rows: SensitivityRow[],
  xKey: 'noise_pct' | 'dropout_pct',
  selectedVal: number | null
): echarts.EChartsOption {
  const labels = rows.map((r) => `${r[xKey]}%`)
  const selLabel = selectedVal !== null ? `${selectedVal}%` : null

  return {
    backgroundColor: '#FFFFFF',
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#FFFFFF',
      borderColor: '#DCE7F7',
      borderWidth: 1,
      textStyle: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 12 },
      extraCssText: 'border-radius: 14px; box-shadow: 0 12px 28px rgba(15, 27, 51, 0.14);',
    },
    legend: { top: 0, left: 0, icon: 'circle', textStyle: { color: '#425470', fontSize: 12, fontWeight: 600 } },
    grid: { top: 44, left: 46, right: 18, bottom: 28 },
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: { color: '#0F1B33', fontFamily: 'Inter, sans-serif', fontSize: 11, fontWeight: 700 },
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
        name: 'Precision',
        type: 'line',
        smooth: 0.3,
        symbolSize: 7,
        lineStyle: { width: 2.5, color: '#10B981' },
        itemStyle: { color: '#10B981' },
        data: rows.map((r) => Number((r.detection_precision * 100).toFixed(1))),
        markLine: selLabel
          ? {
              silent: true,
              symbol: 'none',
              lineStyle: { color: '#1479FF', type: 'dashed', width: 1.5 },
              label: { show: false },
              data: [{ xAxis: selLabel }],
            }
          : undefined,
      },
      {
        name: 'Recall',
        type: 'line',
        smooth: 0.3,
        symbolSize: 7,
        lineStyle: { width: 2.8, color: '#1479FF' },
        itemStyle: { color: '#1479FF' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(20, 121, 255, 0.14)' },
            { offset: 1, color: 'rgba(20, 121, 255, 0.01)' },
          ]),
        },
        data: rows.map((r) => Number((r.detection_recall * 100).toFixed(1))),
      },
      {
        name: 'Sector Top-2',
        type: 'line',
        smooth: 0.3,
        symbolSize: 7,
        lineStyle: { width: 2.4, color: '#F59E0B' },
        itemStyle: { color: '#F59E0B' },
        data: rows.map((r) => Number((r.localization_top2_accuracy * 100).toFixed(1))),
      },
      {
        name: 'Volume Error %',
        type: 'line',
        smooth: 0.3,
        symbolSize: 6,
        lineStyle: { width: 2.2, type: 'dashed', color: '#F43F5E' },
        itemStyle: { color: '#F43F5E' },
        data: rows.map((r) => Number(r.water_loss_mape_pct.toFixed(1))),
      },
    ],
  }
}

export function SensorTestsView({ bundle }: { bundle: DemoBundle }) {
  const matrix = bundle.noise_dropout_sensitivity
  const [mode, setMode] = useState<StressMode>('noise')
  const [noisePct, setNoisePct] = useState<string>('0')
  const [dropoutPct, setDropoutPct] = useState<string>('0')

  const combinedRow = matrix.combined_stress[0]

  const noiseOptions = useMemo(
    () => matrix.gaussian_noise_sweep.map((r) => ({ value: String(r.noise_pct), label: `${r.noise_pct}%` })),
    [matrix.gaussian_noise_sweep]
  )
  const dropoutOptions = useMemo(
    () =>
      matrix.missing_data_dropout_sweep.map((r) => ({
        value: String(r.dropout_pct),
        label: `${r.dropout_pct}%`,
      })),
    [matrix.missing_data_dropout_sweep]
  )

  const handleModeChange = (next: StressMode) => {
    setMode(next)
    if (next === 'noise') {
      setDropoutPct('0')
    } else if (next === 'dropout') {
      setNoisePct('0')
      if (dropoutPct === '0') setDropoutPct('15')
    } else if (combinedRow) {
      setNoisePct(String(combinedRow.noise_pct))
      setDropoutPct(String(combinedRow.dropout_pct))
    }
  }

  const activeRow = useMemo(() => {
    return (
      findExactSensitivityScenario(matrix, Number(noisePct), Number(dropoutPct)) ??
      matrix.gaussian_noise_sweep[0]
    )
  }, [matrix, noisePct, dropoutPct])

  const noiseOption = useMemo(
    () => buildSweepChart(matrix.gaussian_noise_sweep, 'noise_pct', dropoutPct === '0' ? Number(noisePct) : null),
    [matrix.gaussian_noise_sweep, noisePct, dropoutPct]
  )

  const dropoutOption = useMemo(
    () =>
      buildSweepChart(
        matrix.missing_data_dropout_sweep,
        'dropout_pct',
        noisePct === '0' ? Number(dropoutPct) : null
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
      <SectionHeader
        eyebrow="Sensor Resilience"
        title="What If Field Sensors Get Noisy or Go Offline?"
        description="See how built-in smoothing and gap-filling protect accuracy when sensors drop out or send noisy signals."
      />

      {/* Explicit Precomputed Matrix Provenance Strip */}
      <div className="aqua-card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[#425470]">
        <span className="inline-flex items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-[#1479FF]" />
          <span>
            <strong className="text-[#0F1B33]">Tested Scenarios:</strong> Shows 9 pre-tested
            stress scenarios directly from our hydraulic test suite (no made-up combinations).
          </span>
        </span>
        <StatusBadge tone="water" className="font-mono-num">
          {allRows.length} tested scenarios
        </StatusBadge>
      </div>

      {/* Interactive Scenario Selector Bar */}
      <div className="aqua-card flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            options={MODE_OPTIONS}
            value={mode}
            onChange={handleModeChange}
            ariaLabel="Stress test category"
            layoutGroup="stress-mode-pill"
          />

          {mode === 'noise' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#647896]">Noise:</span>
              <SegmentedControl
                options={noiseOptions}
                value={noisePct}
                onChange={(val) => {
                  setNoisePct(val)
                  setDropoutPct('0')
                }}
                ariaLabel="Gaussian sensor noise level"
                layoutGroup="noise-level-pill"
                size="sm"
              />
            </div>
          )}

          {mode === 'dropout' && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#647896]">Dropout:</span>
              <SegmentedControl
                options={dropoutOptions}
                value={dropoutPct}
                onChange={(val) => {
                  setNoisePct('0')
                  setDropoutPct(val)
                }}
                ariaLabel="Random missing-data dropout level"
                layoutGroup="dropout-level-pill"
                size="sm"
              />
            </div>
          )}

          {mode === 'combined' && combinedRow && (
            <span className="rounded-full bg-[#EAF3FF] px-3 py-1 font-mono-num text-xs font-extrabold text-[#005CE6]">
              {combinedRow.scenario}
            </span>
          )}
        </div>

        <StatusBadge tone={meta.tone} dot>
          {meta.text}
        </StatusBadge>
      </div>

      {/* Confidence Dial + 5-KPI Readout + Engine Warnings */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Confidence Degradation Dial */}
        <MotionCard className="aqua-card flex flex-col items-center justify-center p-5 text-center lg:col-span-4">
          <RadialDialGauge
            value={activeRow.confidence_degradation_factor * 100}
            min={0}
            max={100}
            decimals={0}
            unit="% signal kept"
            label={`${activeRow.confidence_degradation_factor.toFixed(2)}× confidence`}
            tone={meta.tone === 'crit' ? 'crit' : meta.tone === 'warn' ? 'warn' : 'ok'}
            size={164}
          />
          <div className="mt-2 font-display text-sm font-extrabold text-[#0F1B33]">
            {activeRow.scenario}
          </div>
          <div className="mt-0.5 text-xs text-[#647896]">
            Mean score across 15 clean + leak cycles:{' '}
            <strong className="font-mono-num text-[#0F1B33]">
              {(activeRow.mean_adjusted_confidence * 100).toFixed(0)}%
            </strong>
          </div>
        </MotionCard>

        {/* Right: 5 Clean KPI Cards + Warning Panel */}
        <div className="flex flex-col gap-4 lg:col-span-8">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="aqua-card p-3.5">
              <div className="text-[11px] font-semibold text-[#647896]">True Alerts</div>
              <div className="mt-1 font-mono-num text-xl font-extrabold text-[#0F1B33]">
                <AnimatedMetric value={activeRow.detection_precision * 100} decimals={1} />%
              </div>
            </div>
            <div className="aqua-card p-3.5">
              <div className="text-[11px] font-semibold text-[#647896]">Leaks Caught</div>
              <div className="mt-1 font-mono-num text-xl font-extrabold text-[#1479FF]">
                <AnimatedMetric value={activeRow.detection_recall * 100} decimals={1} />%
              </div>
            </div>
            <div className="aqua-card p-3.5">
              <div className="text-[11px] font-semibold text-[#647896]">Right Street</div>
              <div className="mt-1 font-mono-num text-xl font-extrabold text-[#0F1B33]">
                <AnimatedMetric value={activeRow.localization_top2_accuracy * 100} decimals={1} />%
              </div>
            </div>
            <div className="aqua-card p-3.5">
              <div className="text-[11px] font-semibold text-[#647896]">Volume Error</div>
              <div className="mt-1 font-mono-num text-xl font-extrabold text-[#D97706]">
                <AnimatedMetric value={activeRow.water_loss_mape_pct} decimals={1} />%
              </div>
            </div>
            <div className="aqua-card col-span-2 p-3.5 sm:col-span-1">
              <div className="text-[11px] font-semibold text-[#647896]">Missing Values</div>
              <div className="mt-1 font-mono-num text-xl font-extrabold text-[#059669]">
                {activeRow.nan_count_after_cleaning}
              </div>
            </div>
          </div>

          <div
            className={cn(
              'aqua-card flex flex-1 items-start gap-3 p-4 text-xs',
              activeRow.warning_level === 'HIGH_UNCERTAINTY_ALERT'
                ? 'border-[#FDA4AF] bg-[#FFF5F7]'
                : activeRow.warning_level === 'DEGRADED_WARN'
                  ? 'border-[#FDE2B8] bg-[#FFFBF2]'
                  : 'border-[#A7F3D0] bg-[#F2FDF8]'
            )}
          >
            {activeRow.warnings.length > 0 ? (
              <AlertTriangle
                className={cn(
                  'mt-0.5 h-4.5 w-4.5 shrink-0',
                  activeRow.warning_level === 'HIGH_UNCERTAINTY_ALERT'
                    ? 'text-[#E11D48]'
                    : 'text-[#D97706]'
                )}
              />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#059669]" />
            )}
            <div className="min-w-0">
              <div className="font-bold text-[#0F1B33]">
                {activeRow.warnings.length > 0
                  ? 'Engine Telemetry Quality Warnings'
                  : 'Telemetry Quality Nominal'}
              </div>
              {activeRow.warnings.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#425470]">
                  {activeRow.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[#059669]">
                  Clean telemetry across all loggers — full detection confidence retained without
                  penalty and zero NaN propagation.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Synchronized Degradation Sweep Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="aqua-card p-5">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
            Gaussian Sensor Noise Sweep
          </h2>
          <p className="mb-3 text-xs text-[#647896]">Evaluated at 0%, 2%, 5%, 10%, and 15% noise</p>
          <EChartBox option={noiseOption} height={255} />
        </div>

        <div className="aqua-card p-5">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
            Missing-Data Dropout Sweep
          </h2>
          <p className="mb-3 text-xs text-[#647896]">
            Evaluated at 0%, 5%, 15%, and 30% random telemetry dropout
          </p>
          <EChartBox option={dropoutOption} height={255} />
        </div>
      </div>

      {/* Interactive Clickable Scenario Matrix */}
      <div className="aqua-card overflow-hidden">
        <div className="border-b border-[#E6EEF8] bg-[#FAFDFE] px-5 py-3.5">
          <h2 className="font-display text-[15px] font-extrabold text-[#0F1B33]">
            All 9 Precomputed Stress Runs (Tap any row to inspect)
          </h2>
        </div>

        {/* Mobile Cards (<md) */}
        <div className="divide-y divide-[#EDF3FA] md:hidden">
          {allRows.map((row) => {
            const m = statusMeta(row.warning_level)
            const selected =
              row.noise_pct === activeRow.noise_pct && row.dropout_pct === activeRow.dropout_pct
            return (
              <button
                key={row.scenario}
                type="button"
                onClick={() => {
                  setNoisePct(String(row.noise_pct))
                  setDropoutPct(String(row.dropout_pct))
                  setMode(
                    row.noise_pct > 0 && row.dropout_pct > 0
                      ? 'combined'
                      : row.dropout_pct > 0
                        ? 'dropout'
                        : 'noise'
                  )
                }}
                className={cn(
                  'block w-full p-4 text-left transition-colors',
                  selected ? 'bg-[#EAF3FF]/65' : 'hover:bg-[#F6FAFF]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0F1B33]">{row.scenario}</span>
                  <StatusBadge tone={m.tone}>{m.text}</StatusBadge>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2 font-mono-num text-[11px] text-[#526582]">
                  <div>P {(row.detection_precision * 100).toFixed(0)}%</div>
                  <div>R {(row.detection_recall * 100).toFixed(0)}%</div>
                  <div>T2 {(row.localization_top2_accuracy * 100).toFixed(0)}%</div>
                  <div>MAPE {row.water_loss_mape_pct.toFixed(1)}%</div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E6EEF8] bg-[#F6FAFF] text-[11px] font-extrabold uppercase tracking-wider text-[#647896]">
                <th className="px-5 py-3">Scenario</th>
                <th className="px-4 py-3 text-right">Precision</th>
                <th className="px-4 py-3 text-right">Recall</th>
                <th className="px-4 py-3 text-right">Top-1</th>
                <th className="px-4 py-3 text-right">Top-2</th>
                <th className="px-4 py-3 text-right">MAPE</th>
                <th className="px-4 py-3 text-right">Conf Factor</th>
                <th className="px-5 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF3FA]">
              {allRows.map((row) => {
                const m = statusMeta(row.warning_level)
                const selected =
                  row.noise_pct === activeRow.noise_pct && row.dropout_pct === activeRow.dropout_pct
                return (
                  <tr
                    key={row.scenario}
                    onClick={() => {
                      setNoisePct(String(row.noise_pct))
                      setDropoutPct(String(row.dropout_pct))
                      setMode(
                        row.noise_pct > 0 && row.dropout_pct > 0
                          ? 'combined'
                          : row.dropout_pct > 0
                            ? 'dropout'
                            : 'noise'
                      )
                    }}
                    className={cn(
                      'cursor-pointer transition-colors',
                      selected ? 'bg-[#EAF3FF]/70' : 'hover:bg-[#F6FAFF]'
                    )}
                  >
                    <td className="px-5 py-3 font-bold text-[#0F1B33]">{row.scenario}</td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {(row.detection_precision * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {(row.detection_recall * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {(row.localization_top1_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {(row.localization_top2_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {row.water_loss_mape_pct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-[#1479FF]">
                      {row.confidence_degradation_factor.toFixed(2)}×
                    </td>
                    <td className="px-5 py-3 text-right">
                      <StatusBadge tone={m.tone}>{m.text}</StatusBadge>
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
