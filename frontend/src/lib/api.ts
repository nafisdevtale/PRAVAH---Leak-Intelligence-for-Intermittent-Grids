/**
 * Same-Origin Dual-Mode API Client for PRAVAH.
 *
 * URL resolution:
 *   - Uses VITE_API_URL when explicitly set.
 *   - Otherwise uses same-origin "" (Vercel serverless /api/v1/* in prod,
 *     Vite /api proxy -> 127.0.0.1:8000 in local dev).
 *
 * Integrity rules:
 *   - Live PRV simulations call POST /api/v1/prv-advisor/simulate and surface
 *     explicit error states on failure (never silently fabricating safety status).
 *   - Offline snapshot mode transparently labels local analytical FAVAD math.
 *   - Sensitivity lookups return ONLY exact precomputed benchmark scenarios
 *     (zero interpolated or fabricated intermediate rows).
 */

import type {
  AppBootstrapData,
  DemoBundle,
  PrvRecommendation,
  PrvSimulationResult,
  SensitivityRow,
} from '../types/pravah'

const API_TIMEOUT_MS = 3500

function getConfiguredApiBase(): string {
  const raw = (import.meta.env.VITE_API_URL as string | undefined)?.trim()
  if (raw) {
    return raw.replace(/\/+$/, '')
  }
  return ''
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController()
  const onExternalAbort = () => controller.abort()
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true })
  const timer = window.setTimeout(() => controller.abort(), API_TIMEOUT_MS)

  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    if (!res.ok) {
      let detail = `HTTP ${res.status}`
      try {
        const body = (await res.json()) as { detail?: string }
        if (body?.detail) detail = `${detail}: ${body.detail}`
      } catch {
        // Keep HTTP status message
      }
      throw new Error(detail)
    }
    return (await res.json()) as T
  } finally {
    window.clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}

export async function bootstrapPravahData(): Promise<AppBootstrapData> {
  const apiBase = getConfiguredApiBase()

  const snapshotPromise = fetch('/data/demo_bundle.json').then((r) => {
    if (!r.ok) throw new Error('Unable to load bundled snapshot /data/demo_bundle.json')
    return r.json() as Promise<DemoBundle>
  })

  try {
    const health = await fetchJsonWithTimeout<{
      status: string
      db_dialect: string
      tables_verified: boolean
    }>(`${apiBase}/api/v1/health`)

    if (health.status === 'ok') {
      const [overview, topology, queue, prv, sensitivity, snapshot] = await Promise.all([
        fetchJsonWithTimeout<Record<string, unknown>>(`${apiBase}/api/v1/overview`),
        fetchJsonWithTimeout<Record<string, unknown>>(`${apiBase}/api/v1/topology`),
        fetchJsonWithTimeout<{ items: DemoBundle['ranked_inspection_list'] }>(
          `${apiBase}/api/v1/inspection-queue`
        ),
        fetchJsonWithTimeout<{ recommendations: DemoBundle['prv_recommendations'] }>(
          `${apiBase}/api/v1/prv-advisor`
        ),
        fetchJsonWithTimeout<DemoBundle['noise_dropout_sensitivity']>(
          `${apiBase}/api/v1/sensitivity`
        ),
        snapshotPromise,
      ])

      const liveBundle: DemoBundle = {
        ...snapshot,
        dataset_summary:
          (overview.dataset_summary as DemoBundle['dataset_summary']) ??
          snapshot.dataset_summary,
        benchmark_comparison:
          (overview.benchmark_comparison as DemoBundle['benchmark_comparison']) ??
          snapshot.benchmark_comparison,
        xgboost_feature_importances:
          (overview.xgboost_feature_importances as Record<string, number>) ??
          snapshot.xgboost_feature_importances,
        network_geojson:
          (topology.network_geojson as DemoBundle['network_geojson']) ??
          snapshot.network_geojson,
        ranked_inspection_list: queue.items ?? snapshot.ranked_inspection_list,
        prv_recommendations: prv.recommendations ?? snapshot.prv_recommendations,
        noise_sensitivity_fallback: undefined,
        noise_dropout_sensitivity: sensitivity ?? snapshot.noise_dropout_sensitivity,
      } as DemoBundle

      return {
        mode: 'live',
        apiBaseUrl: apiBase,
        dbDialect: health.db_dialect,
        bundle: liveBundle,
      }
    }
  } catch {
    // Graceful fallback to verified static snapshot when API is offline
  }

  const bundle = await snapshotPromise
  return {
    mode: 'snapshot',
    apiBaseUrl: null,
    dbDialect: null,
    bundle,
  }
}

/**
 * Analytical FAVAD (Q ∝ P^N1) formula matching backend/main.py.
 * Used for initial precomputed optimal baselines and explicitly-labeled offline snapshot mode.
 */
export function computeFavadClientSide(
  rec: PrvRecommendation,
  targetSetpointM: number,
  minServicePressureM = 12.0
): PrvSimulationResult {
  // When evaluated at the exact precomputed optimal setpoint & constraint, preserve exact benchmark figures
  if (
    Math.abs(targetSetpointM - rec.recommended_prv_setpoint_m) < 0.005 &&
    Math.abs(minServicePressureM - rec.min_service_pressure_constraint_m) < 0.01
  ) {
    return {
      dma_id: rec.dma_id,
      dma_name: rec.dma_name,
      prv_id: rec.prv_id,
      favad_n1: rec.favad_n1,
      current_prv_setpoint_m: rec.current_prv_setpoint_m,
      target_prv_setpoint_m: rec.recommended_prv_setpoint_m,
      pressure_reduction_m: rec.pressure_reduction_m,
      observed_min_tail_pressure_m: rec.observed_min_tail_pressure_m,
      projected_min_tail_pressure_m: rec.projected_min_tail_pressure_m,
      min_service_pressure_constraint_m: rec.min_service_pressure_constraint_m,
      constraint_satisfied: rec.constraint_satisfied,
      safety_status:
        rec.projected_min_tail_pressure_m < minServicePressureM
          ? 'UNSAFE_TAIL_PRESSURE_VIOLATION'
          : rec.projected_min_tail_pressure_m < minServicePressureM + 1.5
            ? 'SAFE_TIGHT_MARGIN'
            : 'SAFE_OPTIMAL',
      warning: null,
      favad_leak_reduction_pct: rec.favad_leak_reduction_pct,
      estimated_water_saved_l_day: rec.estimated_water_saved_l_day,
      estimated_water_saved_m3_month: rec.estimated_water_saved_m3_month,
    }
  }

  const deltaP = rec.current_prv_setpoint_m - targetSetpointM
  const projectedMinTail = Number((rec.observed_min_tail_pressure_m - deltaP).toFixed(2))

  const recFrac = Math.min(0.95, Math.max(0.0, rec.favad_leak_reduction_pct / 100.0))
  const recRatio = recFrac > 1e-6 ? Math.pow(1.0 - recFrac, 1.0 / rec.favad_n1) : 1.0
  const baselineZoneP =
    rec.pressure_reduction_m > 0.05 && 1.0 - recRatio > 1e-4
      ? rec.pressure_reduction_m / (1.0 - recRatio)
      : Math.max(12.0, 0.5 * (rec.observed_mean_inlet_pressure_m + rec.observed_min_tail_pressure_m))

  const projectedZoneP = Math.max(1.0, baselineZoneP - deltaP)
  const ratio = projectedZoneP / Math.max(baselineZoneP, 1.0)
  const leakCutFrac = 1.0 - Math.pow(ratio, rec.favad_n1)
  const leakCutPct = Number((100.0 * leakCutFrac).toFixed(2))
  const savedLDay = Number((rec.baseline_est_leak_l_day * leakCutFrac).toFixed(2))
  const savedM3Mo = Number(((savedLDay * 30.0) / 1000.0).toFixed(2))

  const isSafe = projectedMinTail >= minServicePressureM
  let safetyStatus: PrvSimulationResult['safety_status'] = 'SAFE_OPTIMAL'
  let warning: string | null = null

  if (!isSafe) {
    safetyStatus = 'UNSAFE_TAIL_PRESSURE_VIOLATION'
    warning = `Projected tail pressure (${projectedMinTail.toFixed(2)} m) violates the ${minServicePressureM.toFixed(1)} m minimum service floor.`
  } else if (projectedMinTail < minServicePressureM + 1.5) {
    safetyStatus = 'SAFE_TIGHT_MARGIN'
    warning = `Tail pressure (${projectedMinTail.toFixed(2)} m) meets the 12.0 m floor with < 1.5 m peak-demand safety buffer.`
  }

  return {
    dma_id: rec.dma_id,
    dma_name: rec.dma_name,
    prv_id: rec.prv_id,
    favad_n1: rec.favad_n1,
    current_prv_setpoint_m: rec.current_prv_setpoint_m,
    target_prv_setpoint_m: Number(targetSetpointM.toFixed(2)),
    pressure_reduction_m: Number(deltaP.toFixed(2)),
    observed_min_tail_pressure_m: rec.observed_min_tail_pressure_m,
    projected_min_tail_pressure_m: projectedMinTail,
    min_service_pressure_constraint_m: minServicePressureM,
    constraint_satisfied: isSafe,
    safety_status: safetyStatus,
    warning,
    favad_leak_reduction_pct: leakCutPct,
    estimated_water_saved_l_day: savedLDay,
    estimated_water_saved_m3_month: savedM3Mo,
  }
}

export type PrvSimOutcome =
  | { ok: true; source: 'live_api' | 'offline_snapshot'; result: PrvSimulationResult }
  | { ok: false; aborted?: boolean; error: string }

/**
 * Call POST /api/v1/prv-advisor/simulate in Live API mode and explicitly report errors
 * instead of silently fabricating safety statuses. In Offline Snapshot mode (`apiBaseUrl === null`),
 * evaluates the analytical FAVAD model locally and marks source as `offline_snapshot`.
 */
export async function simulatePrvSetpoint(
  apiBaseUrl: string | null,
  rec: PrvRecommendation,
  targetSetpointM: number,
  minServicePressureM = 12.0,
  signal?: AbortSignal
): Promise<PrvSimOutcome> {
  if (apiBaseUrl === null) {
    return {
      ok: true,
      source: 'offline_snapshot',
      result: computeFavadClientSide(rec, targetSetpointM, minServicePressureM),
    }
  }

  try {
    const result = await fetchJsonWithTimeout<PrvSimulationResult>(
      `${apiBaseUrl}/api/v1/prv-advisor/simulate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dma_id: rec.dma_id,
          target_prv_setpoint_m: targetSetpointM,
          min_service_pressure_m: minServicePressureM,
        }),
      },
      signal
    )
    return { ok: true, source: 'live_api', result }
  } catch (err) {
    if (signal?.aborted) {
      return { ok: false, aborted: true, error: 'Aborted' }
    }
    const msg =
      err instanceof Error ? err.message : 'Unable to reach /api/v1/prv-advisor/simulate'
    return { ok: false, error: msg }
  }
}

/**
 * Look up an EXACT precomputed benchmark row from Bonus 3 sensitivity matrix.
 * Returns null if a (noisePct, dropoutPct) combination was not precomputed — never fabricates
 * or interpolates intermediate results.
 */
export function findExactSensitivityScenario(
  matrix: DemoBundle['noise_dropout_sensitivity'],
  noisePct: number,
  dropoutPct: number
): SensitivityRow | null {
  const allExact = [
    ...matrix.gaussian_noise_sweep,
    ...matrix.missing_data_dropout_sweep,
    ...matrix.combined_stress,
  ]
  return (
    allExact.find(
      (r) => Math.abs(r.noise_pct - noisePct) < 0.01 && Math.abs(r.dropout_pct - dropoutPct) < 0.01
    ) ?? null
  )
}
