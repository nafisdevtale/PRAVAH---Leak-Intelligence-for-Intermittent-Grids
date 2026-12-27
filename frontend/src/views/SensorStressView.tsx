import { useMemo, useState } from 'react'
import type * as echarts from 'echarts'
import { Activity, AlertTriangle, CheckCircle2, ShieldAlert, Zap } from 'lucide-react'
import { EChartBox } from '../components/charts/EChartBox'
import { resolveSensitivityScenario } from '../lib/api'
import type { DemoBundle, SensitivityRow } from '../types/pravah'

interface SensorStressViewProps {
  bundle: DemoBundle
}

const NOISE_LEVELS = [0, 2, 5, 10, 15]
const DROPOUT_LEVELS = [0, 5, 15, 30]

function buildCurveOption(
  rows: SensitivityRow[],
  xField: 'noise_pct' | 'dropout_pct',
  selectedVal: number,
  isAxisActive: boolean
): echarts.EChartsOption {
  const xLabels = rows.map((r) => `${r[xField]}%`)
  const activeIdx = rows.findIndex((r) => Math.abs(r[xField] - selectedVal) < 0.01)

  const pin =
    isAxisActive && activeIdx >= 0
      ? [
          {
            name: 'Selected Scenario',
            coord: [xLabels[activeIdx], Number((rows[activeIdx].detection_recall * 100).toFixed(1))],
            value: `${xLabels[activeIdx]}`,
            itemStyle: { color: '#22D3EE' },
          },
        ]
      : []

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#101522',
      borderColor: 'rgba(255,255,255,0.14)',
      textStyle: { color: '#F8FAFC', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
    },
    legend: {
      top: 0,
      left: 0,
      textStyle: { color: '#A3B1C6', fontSize: 12 },
    },
    grid: { top: 44, left: 46, right: 20, bottom: 32 },
    xAxis: {
      type: 'category',
      data: xLabels,
      axisLabel: { color: '#CBD5E1', fontFamily: 'JetBrains Mono, monospace', fontSize: 12 },
      axisLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 105,
      axisLabel: { color: '#A3B1C6', formatter: '{value}%', fontFamily: 'JetBrains Mono, monospace' },
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
    },
    series: [
      {
        name: 'Precision',
        type: 'line',
        smooth: 0.2,
        symbolSize: 7,
        lineStyle: { color: '#34D399', width: 2.4 },
        itemStyle: { color: '#34D399' },
        data: rows.map((r) => Number((r.detection_precision * 100).toFixed(1))),
      },
      {
        name: 'Recall',
        type: 'line',
        smooth: 0.2,
        symbolSize: 7,
        lineStyle: { color: '#22D3EE', width: 2.4 },
        itemStyle: { color: '#22D3EE' },
        data: rows.map((r) => Number((r.detection_recall * 100).toFixed(1))),
        markPoint: pin.length > 0 ? { symbolSize: 44, data: pin } : undefined,
      },
      {
        name: 'Area Top-2',
        type: 'line',
        smooth: 0.2,
        symbolSize: 7,
        lineStyle: { color: '#FBBF24', width: 2.4 },
        itemStyle: { color: '#FBBF24' },
        data: rows.map((r) => Number((r.localization_top2_accuracy * 100).toFixed(1))),
      },
      {
        name: 'Loss MAPE (%)',
        type: 'line',
        smooth: 0.2,
        symbolSize: 6,
        lineStyle: { color: '#F43F5E', width: 2, type: 'dashed' },
        itemStyle: { color: '#F43F5E' },
        data: rows.map((r) => Number(r.water_loss_mape_pct.toFixed(1))),
      },
    ],
  }
}

export function SensorStressView({ bundle }: SensorStressViewProps) {
  const matrix = bundle.noise_dropout_sensitivity
  const [noisePct, setNoisePct] = useState<number>(0)
  const [dropoutPct, setDropoutPct] = useState<number>(0)

  const { row: activeRow, isExactSimulated } = useMemo(
    () => resolveSensitivityScenario(matrix, noisePct, dropoutPct),
    [matrix, noisePct, dropoutPct]
  )

  const noiseOption = useMemo(
    () => buildCurveOption(matrix.gaussian_noise_sweep, 'noise_pct', noisePct, dropoutPct === 0),
    [matrix.gaussian_noise_sweep, noisePct, dropoutPct]
  )

  const dropoutOption = useMemo(
    () =>
      buildCurveOption(matrix.missing_data_dropout_sweep, 'dropout_pct', dropoutPct, noisePct === 0),
    [matrix.missing_data_dropout_sweep, dropoutPct, noisePct]
  )

  const allRows = [
    ...matrix.gaussian_noise_sweep,
    ...matrix.missing_data_dropout_sweep.slice(1),
    ...matrix.combined_stress,
  ]

  const bannerStyle = {
    NOMINAL: {
      box: 'border-[#34D399]/40 bg-[#34D399]/10',
      badge: 'border-[#34D399]/40 bg-[#34D399]/18 text-[#34D399]',
      icon: <CheckCircle2 className="h-4.5 w-4.5 text-[#34D399]" />,
    },
    DEGRADED_WARN: {
      box: 'border-[#FBBF24]/45 bg-[#FBBF24]/10',
      badge: 'border-[#FBBF24]/45 bg-[#FBBF24]/18 text-[#FBBF24]',
      icon: <AlertTriangle className="h-4.5 w-4.5 text-[#FBBF24]" />,
    },
    HIGH_UNCERTAINTY_ALERT: {
      box: 'border-[#F43F5E]/60 bg-[#F43F5E]/12',
      badge: 'border-[#F43F5E]/55 bg-[#F43F5E]/20 text-[#F43F5E]',
      icon: <ShieldAlert className="h-4.5 w-4.5 text-[#F43F5E]" />,
    },
  }[activeRow.warning_level]

  return (
    <div className="space-y-6">
      {/* Tactile Stress Controls */}
      <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Field Telemetry Stress Lab (Frozen Model · Unseen Test Days 17–21)
            </h2>
            <p className="mt-1 text-[13px] text-[#A3B1C6]">
              Stress-test PRAVAH under cheap noisy municipal gauges and cellular dropouts —
              rolling-median filtering and short-gap interpolation keep output strictly NaN-free.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setNoisePct(10)
              setDropoutPct(15)
            }}
            className={`inline-flex items-center gap-2 self-start rounded-xl border px-3.5 py-2 text-[13px] font-semibold transition ${
              noisePct === 10 && dropoutPct === 15
                ? 'border-[#FBBF24]/60 bg-[#FBBF24]/18 text-[#FBBF24]'
                : 'border-white/12 bg-[#090C12] text-[#E2E8F0] hover:border-[#FBBF24]/50'
            }`}
          >
            <Zap className="h-4 w-4 text-[#FBBF24]" />
            Worst Combined Test (10% + 15%)
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <div className="mb-2 text-[13px] font-medium text-[#E2E8F0]">
              Gaussian Sensor Noise (σ)
            </div>
            <div className="flex flex-wrap gap-2">
              {NOISE_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setNoisePct(lvl)
                    if (lvl !== 10 || dropoutPct !== 15) setDropoutPct(0)
                  }}
                  className={`rounded-xl border px-4 py-2 font-mono-num text-[13px] font-semibold transition ${
                    noisePct === lvl
                      ? 'border-[#22D3EE] bg-[#22D3EE] text-[#090C12]'
                      : 'border-white/10 bg-[#090C12] text-[#A3B1C6] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {lvl}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[13px] font-medium text-[#E2E8F0]">
              Missing Readings (Random NaN Dropouts)
            </div>
            <div className="flex flex-wrap gap-2">
              {DROPOUT_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setDropoutPct(lvl)
                    if (noisePct !== 10 || lvl !== 15) setNoisePct(0)
                  }}
                  className={`rounded-xl border px-4 py-2 font-mono-num text-[13px] font-semibold transition ${
                    dropoutPct === lvl
                      ? 'border-[#FBBF24] bg-[#FBBF24] text-[#090C12]'
                      : 'border-white/10 bg-[#090C12] text-[#A3B1C6] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {lvl}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Status Banner */}
        <div
          className={`mt-5 flex flex-col gap-2.5 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${bannerStyle.box}`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {bannerStyle.icon}
            <span className="text-sm font-semibold text-[#F8FAFC]">{activeRow.scenario}</span>
            <span
              className={`rounded-md border px-2.5 py-0.5 font-mono-num text-xs font-semibold ${bannerStyle.badge}`}
            >
              {activeRow.warning_level}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs">
            <span className="rounded-lg bg-[#090C12]/90 px-2.5 py-1 text-[#34D399]">
              {activeRow.nan_count_after_cleaning} NaNs
            </span>
            <span className="rounded-lg bg-[#090C12]/90 px-2.5 py-1 text-[#A3B1C6]">
              Conf. Scale {activeRow.confidence_degradation_factor.toFixed(2)}×
            </span>
            <span className="rounded-lg bg-[#090C12]/90 px-2.5 py-1 text-[#22D3EE]">
              {isExactSimulated ? 'EXACT WNTR RUN' : 'CLIENT INTERPOLATED'}
            </span>
          </div>
        </div>
      </div>

      {/* 5 Crisp KPI Tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-4">
          <div className="text-[13px] text-[#A3B1C6]">Precision</div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#34D399]">
            {(activeRow.detection_precision * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-4">
          <div className="text-[13px] text-[#A3B1C6]">Recall</div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#22D3EE]">
            {(activeRow.detection_recall * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-4">
          <div className="text-[13px] text-[#A3B1C6]">Area Top-1</div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#F8FAFC]">
            {(activeRow.localization_top1_accuracy * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-4">
          <div className="text-[13px] text-[#A3B1C6]">Area Top-2</div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#22D3EE]">
            {(activeRow.localization_top2_accuracy * 100).toFixed(1)}%
          </div>
        </div>
        <div className="col-span-2 rounded-2xl border border-white/8 bg-[#101522] p-4 lg:col-span-1">
          <div className="text-[13px] text-[#A3B1C6]">Loss MAPE</div>
          <div className="mt-2 font-mono-num text-3xl font-bold text-[#FBBF24]">
            {activeRow.water_loss_mape_pct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Dual ECharts Degradation Curves */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4.5 w-4.5 text-[#22D3EE]" />
            <h3 className="text-base font-semibold text-[#F8FAFC]">
              Performance vs. Sensor Noise (0% → 15%)
            </h3>
          </div>
          <EChartBox option={noiseOption} height={290} />
        </div>

        <div className="rounded-2xl border border-white/8 bg-[#101522] p-5">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4.5 w-4.5 text-[#FBBF24]" />
            <h3 className="text-base font-semibold text-[#F8FAFC]">
              Performance vs. Missing Data (0% → 30%)
            </h3>
          </div>
          <EChartBox option={dropoutOption} height={290} />
        </div>
      </div>

      {/* Clickable Verified Scenario Matrix Table */}
      <div className="overflow-hidden rounded-2xl border border-white/8 bg-[#101522]">
        <div className="border-b border-white/8 px-5 py-4">
          <h3 className="text-base font-semibold text-[#F8FAFC]">
            Complete Stress-Test Matrix (Click any row to inspect)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-[#090C12]/75 text-xs uppercase tracking-wider text-[#A3B1C6]">
              <tr>
                <th className="px-5 py-3">Scenario</th>
                <th className="px-4 py-3 text-right">Precision</th>
                <th className="px-4 py-3 text-right">Recall</th>
                <th className="px-4 py-3 text-right">Area T1</th>
                <th className="px-4 py-3 text-right">Area T2</th>
                <th className="px-4 py-3 text-right">Loss MAPE</th>
                <th className="px-4 py-3 text-right">NaNs</th>
                <th className="px-5 py-3">Warning Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {allRows.map((r) => {
                const isSelected =
                  Math.abs(r.noise_pct - noisePct) < 0.01 &&
                  Math.abs(r.dropout_pct - dropoutPct) < 0.01
                return (
                  <tr
                    key={r.scenario}
                    onClick={() => {
                      setNoisePct(r.noise_pct)
                      setDropoutPct(r.dropout_pct)
                    }}
                    className={`cursor-pointer transition ${
                      isSelected ? 'bg-[#22D3EE]/12' : 'hover:bg-[#171E30]/70'
                    }`}
                  >
                    <td className="px-5 py-3 font-medium text-[#F8FAFC]">{r.scenario}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#34D399]">
                      {(r.detection_precision * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#22D3EE]">
                      {(r.detection_recall * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#F8FAFC]">
                      {(r.localization_top1_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#F8FAFC]">
                      {(r.localization_top2_accuracy * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#FBBF24]">
                      {r.water_loss_mape_pct.toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#34D399]">
                      {r.nan_count_after_cleaning}
                    </td>
                    <td className="px-5 py-3 font-mono-num text-xs text-[#CBD5E1]">
                      {r.warning_level}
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
