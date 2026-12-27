import { useMemo, useState } from 'react'
import * as echarts from 'echarts'
import { EChartBox } from '../components/charts/EChartBox'
import { AnimatedNumber, SegmentedPills, StatusBadge } from '../components/ui/Primitives'
import { resolveSensitivityScenario } from '../lib/api'
import { cn } from '../lib/cn'
import type { DemoBundle, SensitivityRow } from '../types/pravah'

interface SensorTestsViewProps {
  bundle: DemoBundle
}

const NOISE_OPTIONS = [0, 2, 5, 10, 15].map((n) => ({ value: n, label: `${n}%` }))
const MISSING_OPTIONS = [0, 5, 15, 30].map((m) => ({ value: m, label: `${m}%` }))

function statusMeta(level: SensitivityRow['warning_level']) {
  if (level === 'NOMINAL') return { text: 'Reliable', tone: 'healthy' as const }
  if (level === 'DEGRADED_WARN') return { text: 'Degraded', tone: 'caution' as const }
  return { text: 'Check Sensors', tone: 'alert' as const }
}

function buildAreaCurve(
  rows: SensitivityRow[],
  field: 'noise_pct' | 'dropout_pct',
  selectedVal: number,
  showPin: boolean
): echarts.EChartsOption {
  const xLabels = rows.map((r) => `${r[field]}%`)
  const activeIdx = rows.findIndex((r) => Math.abs(r[field] - selectedVal) < 0.01)

  const pin =
    showPin && activeIdx >= 0
      ? [
          {
            name: 'Selected',
            coord: [xLabels[activeIdx], Number((rows[activeIdx].detection_recall * 100).toFixed(1))],
            value: xLabels[activeIdx],
            itemStyle: { color: '#0C2340' },
          },
        ]
      : []

  return {
    backgroundColor: '#FFFFFF',
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#FFFFFF',
      borderColor: '#E2E8F0',
      textStyle: { color: '#0F172A', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
    },
    legend: { top: 0, left: 0, textStyle: { color: '#475569', fontSize: 12, fontWeight: 600 } },
    grid: { top: 44, left: 46, right: 16, bottom: 28 },
    xAxis: {
      type: 'category',
      data: xLabels,
      boundaryGap: false,
      axisLabel: { color: '#475569', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 },
      axisLine: { lineStyle: { color: '#E2E8F0' } },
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
        smooth: 0.28,
        symbolSize: 7,
        lineStyle: { color: '#059669', width: 2.4 },
        itemStyle: { color: '#059669' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(5, 150, 105, 0.18)' },
            { offset: 1, color: 'rgba(5, 150, 105, 0.01)' },
          ]),
        },
        data: rows.map((r) => Number((r.detection_precision * 100).toFixed(1))),
      },
      {
        name: 'Recall',
        type: 'line',
        smooth: 0.28,
        symbolSize: 7,
        lineStyle: { color: '#0369A1', width: 2.5 },
        itemStyle: { color: '#0369A1' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(14, 165, 233, 0.22)' },
            { offset: 1, color: 'rgba(14, 165, 233, 0.01)' },
          ]),
        },
        data: rows.map((r) => Number((r.detection_recall * 100).toFixed(1))),
        markPoint: pin.length > 0 ? { symbolSize: 40, data: pin } : undefined,
      },
      {
        name: 'Top-2',
        type: 'line',
        smooth: 0.28,
        symbolSize: 7,
        lineStyle: { color: '#D97706', width: 2.2 },
        itemStyle: { color: '#D97706' },
        data: rows.map((r) => Number((r.localization_top2_accuracy * 100).toFixed(1))),
      },
      {
        name: 'MAPE %',
        type: 'line',
        smooth: 0.28,
        symbolSize: 6,
        lineStyle: { color: '#E11D48', width: 2, type: 'dashed' },
        itemStyle: { color: '#E11D48' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(225, 29, 72, 0.12)' },
            { offset: 1, color: 'rgba(225, 29, 72, 0.01)' },
          ]),
        },
        data: rows.map((r) => Number(r.water_loss_mape_pct.toFixed(1))),
      },
    ],
  }
}

export function SensorTestsView({ bundle }: SensorTestsViewProps) {
  const matrix = bundle.noise_dropout_sensitivity
  const [noisePct, setNoisePct] = useState(0)
  const [dropoutPct, setDropoutPct] = useState(0)

  const { row: activeRow } = useMemo(
    () => resolveSensitivityScenario(matrix, noisePct, dropoutPct),
    [matrix, noisePct, dropoutPct]
  )

  const noiseOption = useMemo(
    () => buildAreaCurve(matrix.gaussian_noise_sweep, 'noise_pct', noisePct, dropoutPct === 0),
    [matrix.gaussian_noise_sweep, noisePct, dropoutPct]
  )

  const dropoutOption = useMemo(
    () =>
      buildAreaCurve(matrix.missing_data_dropout_sweep, 'dropout_pct', dropoutPct, noisePct === 0),
    [matrix.missing_data_dropout_sweep, dropoutPct, noisePct]
  )

  const allRows = [
    ...matrix.gaussian_noise_sweep,
    ...matrix.missing_data_dropout_sweep.slice(1),
    ...matrix.combined_stress,
  ]

  const meta = statusMeta(activeRow.warning_level)

  return (
    <div className="space-y-6">
      {/* Tactile Framer Motion Segmented Pill Control Card */}
      <div className="bento-card flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-500">Noise</span>
            <SegmentedPills
              options={NOISE_OPTIONS}
              value={noisePct}
              onChange={(lvl) => {
                setNoisePct(lvl)
                if (lvl !== 10 || dropoutPct !== 15) setDropoutPct(0)
              }}
              layoutId="stress-noise-pill"
              size="xs"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-500">Missing</span>
            <SegmentedPills
              options={MISSING_OPTIONS}
              value={dropoutPct}
              onChange={(lvl) => {
                setDropoutPct(lvl)
                if (noisePct !== 10 || lvl !== 15) setNoisePct(0)
              }}
              layoutId="stress-missing-pill"
              size="xs"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setNoisePct(10)
              setDropoutPct(15)
            }}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              noisePct === 10 && dropoutPct === 15
                ? 'bg-[#0C2340] text-white shadow-xs'
                : 'bg-amber-500/10 text-amber-800 hover:bg-amber-500/20'
            )}
          >
            10% + 15% Combined
          </button>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge tone="healthy" className="font-mono-num">
            {activeRow.nan_count_after_cleaning} NaNs
          </StatusBadge>
          <StatusBadge tone={meta.tone} dot>
            {meta.text}
          </StatusBadge>
        </div>
      </div>

      {/* Animated KPI Strip */}
      <div className="bento-card grid grid-cols-3 divide-y divide-slate-100 sm:grid-cols-6 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Precision</div>
          <div className="mt-1 text-xl font-bold text-[#0C2340]">
            <AnimatedNumber value={activeRow.detection_precision * 100} suffix="%" />
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Recall</div>
          <div className="mt-1 text-xl font-bold text-[#0369A1]">
            <AnimatedNumber value={activeRow.detection_recall * 100} suffix="%" />
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Top-1</div>
          <div className="mt-1 text-xl font-bold text-[#0C2340]">
            <AnimatedNumber value={activeRow.localization_top1_accuracy * 100} suffix="%" />
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Top-2</div>
          <div className="mt-1 text-xl font-bold text-[#0C2340]">
            <AnimatedNumber value={activeRow.localization_top2_accuracy * 100} suffix="%" />
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Loss Error</div>
          <div className="mt-1 text-xl font-bold text-[#0C2340]">
            <AnimatedNumber value={activeRow.water_loss_mape_pct} suffix="%" />
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">NaN Outputs</div>
          <div className="mt-1 font-mono-num text-xl font-bold text-emerald-600">
            {activeRow.nan_count_after_cleaning}
          </div>
        </div>
      </div>

      {/* Dual Gradient-Area ECharts Degradation Curves */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="bento-card p-6">
          <h2 className="mb-3 text-[15px] font-bold text-[#0C2340]">Noise Impact</h2>
          <EChartBox option={noiseOption} height={280} />
        </div>

        <div className="bento-card p-6">
          <h2 className="mb-3 text-[15px] font-bold text-[#0C2340]">Missing Data Impact</h2>
          <EChartBox option={dropoutOption} height={280} />
        </div>
      </div>

      {/* Clickable Full Scenario Matrix Table */}
      <div className="bento-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-6 py-3.5">Scenario</th>
                <th className="px-4 py-3.5 text-right">Precision</th>
                <th className="px-4 py-3.5 text-right">Recall</th>
                <th className="px-4 py-3.5 text-right">Top-1</th>
                <th className="px-4 py-3.5 text-right">Top-2</th>
                <th className="px-4 py-3.5 text-right">Loss Error</th>
                <th className="px-6 py-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allRows.map((r) => {
                const selected =
                  Math.abs(r.noise_pct - noisePct) < 0.01 &&
                  Math.abs(r.dropout_pct - dropoutPct) < 0.01
                const st = statusMeta(r.warning_level)
                return (
                  <tr
                    key={r.scenario}
                    onClick={() => {
                      setNoisePct(r.noise_pct)
                      setDropoutPct(r.dropout_pct)
                    }}
                    className={cn(
                      'cursor-pointer transition',
                      selected ? 'bg-sky-500/[0.08]' : 'hover:bg-slate-50/80'
                    )}
                  >
                    <td className="px-6 py-3.5 font-semibold text-slate-900">{r.scenario}</td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-slate-600">
                      {(r.detection_precision * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-slate-600">
                      {(r.detection_recall * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-slate-600">
                      {(r.localization_top1_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-slate-600">
                      {(r.localization_top2_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-slate-600">
                      {r.water_loss_mape_pct.toFixed(1)}%
                    </td>
                    <td className="px-6 py-3.5 text-right">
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
