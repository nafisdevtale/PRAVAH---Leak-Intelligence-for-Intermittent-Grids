export type DataMode = 'live' | 'snapshot'

export type HydraulicPhase = 'OFF_EMPTY' | 'FILLING_SURGE' | 'PRESSURIZED' | 'DRAINING'

export interface DatasetSummary {
  schema_version?: string
  source: string
  seed?: number
  num_days: number
  step_minutes: number
  num_dmas: number
  num_demand_junctions: number
  num_pressure_sensors: number
  sparse_sensor_ratio: number
  split_days: {
    train: [number, number]
    val: [number, number]
    test: [number, number]
  }
  split_timestamp_bounds: {
    train: [string, string]
    val: [string, string]
    test: [string, string]
  }
  strict_chronological_verified: boolean
}

export interface DmaZoneSummary {
  dma_id: string
  name: string
  prv_id: string
  prv_setpoint_m: number
  favad_n1: number
  num_households: number
  sensor_node_ids: string[]
  critical_tail_node_id: string
  area_to_pipes: Record<string, string[]>
  nominal_start_min: number
  nominal_duration_min: number
}

export interface WaterLossError {
  leak_events_mae_l_day: number
  leak_events_mape_pct: number
  leak_events_mae_lph: number
  all_cycles_mae_l_day: number
}

export interface BenchmarkComparison {
  conventional_single_day_mnf: {
    tuned_z_threshold: number
    detection_precision: number
    detection_recall: number
    f1_score: number
    false_positive_rate: number
    confusion_matrix: { tp: number; fp: number; fn: number; tn: number }
    localization_area_top1_accuracy: number | null
    localization_area_top2_accuracy: number | null
    localization_note: string
    water_loss_error: WaterLossError
  }
  pravah_engine: {
    tuned_probability_threshold: number
    detection_precision: number
    detection_recall: number
    f1_score: number
    false_positive_rate: number
    confusion_matrix: { tp: number; fp: number; fn: number; tn: number }
    localization: {
      num_true_leaks: number
      num_detected_leaks: number
      area_top1_hits: number
      area_top2_hits: number
      area_top1_accuracy: number
      area_top2_accuracy: number
      pipe_top1_accuracy: number
      pipe_top2_accuracy: number
    }
    water_loss_error: WaterLossError
  }
}

export interface GeoJsonFeature {
  type: 'Feature'
  geometry:
    | { type: 'Point'; coordinates: [number, number] }
    | { type: 'LineString'; coordinates: [number, number][] }
  properties: Record<string, unknown>
}

export interface NetworkGeoJson {
  type: 'FeatureCollection'
  features: GeoJsonFeature[]
}

export interface RankedArea {
  rank: number
  area_id: string
  cosine_similarity: number
  confidence_share: number
  pipe_ids: string[]
}

export interface RankedPipe {
  rank: number
  pipe_id: string
  area_id: string
  cosine_similarity: number
}

export interface TestCycleRecord {
  day_index: number
  dma_id: string
  dma_name?: string
  has_leak: boolean
  leak_severity: string
  true_area_id: string
  true_pipe_id: string
  true_leak_rate_lph: number
  true_leak_volume_l_day: number
  mnf_lps: number
  mnf_z_score: number
  mnf_pred_leak: boolean
  mnf_est_leak_volume_l_day: number
  pravah_pred_leak: boolean
  pravah_confidence: number
  pravah_cusum_peak: number
  pravah_excess_flow_lps: number
  pravah_top1_area_id: string
  pravah_top2_area_id: string
  pravah_top1_pipe_id: string
  pravah_top2_pipe_id: string
  pravah_top1_cosine: number
  pravah_est_leak_rate_lph: number
  pravah_est_leak_volume_l_day: number
  pravah_est_nrw_percent: number
}

export interface LocalizedEvent extends TestCycleRecord {
  ranked_areas: RankedArea[]
  ranked_pipes: RankedPipe[]
  sensor_pressure_drops_m: Record<string, number>
  area_top1_correct: boolean
  area_top2_correct: boolean
}

export interface CycleWaveform {
  dma_id: string
  dma_name: string
  day_index: number
  split: string
  depletion_factor: number
  drift_open_min: number
  has_leak: boolean
  mnf_pred_leak: boolean
  pravah_pred_leak: boolean
  pravah_confidence: number
  mnf_lps: number
  true_area_id: string
  top1_area_id: string
  top2_area_id: string
  cycle_summary: {
    detected_open_time: string
    pressurized_start_time: string | null
    drain_start_time: string | null
    detected_close_time: string
    guard_window_minutes: number
    pressurized_duration_minutes: number
    low_pressure_drain_minutes: number
    total_active_minutes: number
    peak_surge_flow_lps: number
    mean_pressurized_inlet_pressure_m: number
    phase_sequence: string[]
  }
  timestamps: string[]
  phases: HydraulicPhase[]
  flow_inlet_lps: number[]
  inlet_pressure_m: number[]
  tail_pressure_m: number[]
  pravah_baseline_lps: (number | null)[]
  cusum_trace: (number | null)[]
  sensor_pressure_drops_m: Record<string, number>
}

export interface InspectionQueueItem {
  rank: number
  dma_id: string
  dma_name: string
  day_index: number
  priority_tier: 'CRITICAL' | 'HIGH' | 'MEDIUM'
  severity_score: number
  leak_confidence: number
  est_leak_volume_l_day: number
  est_leak_rate_lph: number
  est_nrw_percent: number
  top1_suspect_area: string
  top2_suspect_area: string
  top1_area_cosine: number
  top2_area_cosine: number
  top1_suspect_pipe: string
  top2_suspect_pipe: string
  top1_pipe_latlon: [number, number]
  recommended_action: string
  status?: string
}

export interface PrvRecommendation {
  dma_id: string
  dma_name: string
  prv_id: string
  critical_tail_node: string
  favad_n1: number
  current_prv_setpoint_m: number
  recommended_prv_setpoint_m: number
  pressure_reduction_m: number
  observed_mean_inlet_pressure_m: number
  observed_min_tail_pressure_m: number
  projected_min_tail_pressure_m: number
  min_service_pressure_constraint_m: number
  constraint_satisfied: boolean
  favad_leak_reduction_pct: number
  baseline_est_leak_l_day: number
  estimated_water_saved_l_day: number
  estimated_water_saved_m3_month: number
}

export interface PrvSimulationResult {
  dma_id: string
  dma_name: string
  prv_id: string
  favad_n1: number
  current_prv_setpoint_m: number
  target_prv_setpoint_m: number
  pressure_reduction_m: number
  observed_min_tail_pressure_m: number
  projected_min_tail_pressure_m: number
  min_service_pressure_constraint_m: number
  constraint_satisfied: boolean
  safety_status: 'SAFE_OPTIMAL' | 'SAFE_TIGHT_MARGIN' | 'UNSAFE_TAIL_PRESSURE_VIOLATION'
  warning: string | null
  favad_leak_reduction_pct: number
  estimated_water_saved_l_day: number
  estimated_water_saved_m3_month: number
}

export interface SensitivityRow {
  scenario: string
  noise_pct: number
  dropout_pct: number
  detection_precision: number
  detection_recall: number
  f1_score: number
  localization_top1_accuracy: number
  localization_top2_accuracy: number
  water_loss_mae_l_day: number
  water_loss_mape_pct: number
  nan_count_after_cleaning: number
  warning_level: 'NOMINAL' | 'DEGRADED_WARN' | 'HIGH_UNCERTAINTY_ALERT'
  confidence_degradation_factor: number
  mean_adjusted_confidence: number
  warnings: string[]
}

export interface NoiseDropoutSensitivity {
  gaussian_noise_sweep: SensitivityRow[]
  missing_data_dropout_sweep: SensitivityRow[]
  combined_stress: SensitivityRow[]
}

export interface DemoBundle {
  schema_version: string
  generated_at_utc: string
  project: string
  dataset_summary: DatasetSummary
  dma_zones: Record<string, DmaZoneSummary>
  network_geojson: NetworkGeoJson
  benchmark_comparison: BenchmarkComparison
  phase_fsm_summary: Record<
    string,
    {
      cycles_detected: number
      mean_pressurized_min: number
      mean_low_pressure_drain_min: number
      total_low_pressure_drain_min: number
    }
  >
  xgboost_feature_importances: Record<string, number>
  mnf_vs_pravah_test_cycles: TestCycleRecord[]
  localized_events: LocalizedEvent[]
  test_cycle_waveforms: CycleWaveform[]
  ranked_inspection_list: InspectionQueueItem[]
  prv_recommendations: PrvRecommendation[]
  noise_dropout_sensitivity: NoiseDropoutSensitivity
}

export interface AppBootstrapData {
  mode: DataMode
  apiBaseUrl: string | null
  dbDialect: string | null
  bundle: DemoBundle
}
