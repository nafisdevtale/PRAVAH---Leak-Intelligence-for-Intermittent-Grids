"""Automated pytest suite for PRAVAH Milestone 1.

Verifies:
  1. Strict chronological split integrity (max train < min val < min test) and
     presence of both clean and leak cycles in every split.
  2. Schedule-aligned 4-phase hydraulic FSM transitions across full intermittent
     cycles (`OFF_EMPTY -> FILLING_SURGE -> PRESSURIZED -> DRAINING -> OFF_EMPTY`),
     schedule-drift alignment, guard window, and drain-duration logging.
  3. WNTR pressure-sensitivity matrix dimensions, physical conditioning, and
     non-trivial Top-1 / Top-2 sparse-sensor localization accuracy.
  4. Noise & missing-data sensitivity harness handles 30% dropouts (and up to 15%
     Gaussian noise) with zero NaNs, zero crashes, and confidence degradation warnings.
  5. Schema conformance for all 3 SC-3 bonus deliverables and exported JSON artifacts.
  6. DataAdapter tabular round-trip ingestion.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pytest

from benchmarks.train_and_evaluate import run_benchmark_pipeline
from engine.bonus_modules import (
    build_ranked_inspection_list,
    compute_prv_recommendations,
    evaluate_perturbed_scenario,
    run_noise_dropout_sensitivity,
)
from engine.detector import PravahDetector, preprocess_telemetry
from engine.localizer import (
    SparseSensorLocalizer,
    compute_localization_accuracy,
    compute_water_loss_errors,
)
from engine.mnf_baseline import ConventionalMNFBaseline
from engine.phase_fsm import HydraulicPhase, PhaseFSM
from simulator.data_adapter import DataAdapter, IntermittentNetworkDataset

REPO_ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = REPO_ROOT / "data" / "simulated"
ARTIFACTS_DIR = REPO_ROOT / "artifacts"


@pytest.fixture(scope="module")
def dataset() -> IntermittentNetworkDataset:
    return DataAdapter.from_wntr_simulator(cache_dir=CACHE_DIR, regenerate=False, seed=42)


@pytest.fixture(scope="module")
def fitted_pipeline(dataset: IntermittentNetworkDataset):
    flow_clean, pres_clean, quality = preprocess_telemetry(
        dataset.flow_inlet, dataset.node_pressures, rolling_median_window=3
    )
    fsm = PhaseFSM(guard_window_minutes=25.0)
    fsm_results = {
        dma_id: fsm.segment_dma(
            timestamps=dataset.timestamps,
            flow_inlet=flow_clean[dma_id],
            inlet_pressure=pres_clean[zone.inlet_node_id],
            dma_id=dma_id,
            prv_setpoint_m=zone.prv_setpoint_m,
        )
        for dma_id, zone in dataset.dma_zones.items()
    }
    detector = PravahDetector(random_state=42)
    feature_df, diagnostics = detector.fit(dataset, fsm_results, flow_clean, pres_clean)
    pred_df = detector.predict(
        feature_df,
        confidence_degradation_factor=quality["confidence_degradation_factor"],
    )
    localizer = SparseSensorLocalizer()
    eval_df, loc_map = localizer.localize_predictions(
        dataset, pred_df, diagnostics, pres_clean
    )
    return {
        "flow_clean": flow_clean,
        "pres_clean": pres_clean,
        "fsm": fsm,
        "fsm_results": fsm_results,
        "detector": detector,
        "localizer": localizer,
        "eval_df": eval_df,
        "loc_map": loc_map,
    }


def test_strict_chronological_splits_and_sparse_sensors(
    dataset: IntermittentNetworkDataset,
) -> None:
    """Verify strict chronological split boundaries and balanced clean/leak splits."""
    bounds = dataset.get_split_bounds()
    train_min, train_max = bounds["train"]
    val_min, val_max = bounds["val"]
    test_min, test_max = bounds["test"]

    assert train_min < train_max
    assert train_max < val_min
    assert val_min < val_max
    assert val_max < test_min
    assert test_min < test_max

    # Verify both clean normal cycles and leak cycles exist in every split
    for split_name in ("train", "val", "test"):
        sub = dataset.supply_schedule[dataset.supply_schedule["split"] == split_name]
        assert int((~sub["has_leak"]).sum()) >= 3, f"Split {split_name} needs clean cycles"
        assert int(sub["has_leak"].sum()) >= 3, f"Split {split_name} needs leak cycles"

    # Sparse instrumentation check (~25-35% of demand junctions)
    sensor_ratio = dataset.get_sparse_sensor_ratio()
    assert 0.25 <= sensor_ratio <= 0.35, f"Unexpected sparse sensor ratio: {sensor_ratio}"


def test_phase_fsm_full_cycle_transitions_and_drift_alignment(
    dataset: IntermittentNetworkDataset, fitted_pipeline: dict
) -> None:
    """Verify OFF_EMPTY -> FILLING_SURGE -> PRESSURIZED -> DRAINING -> OFF_EMPTY."""
    expected_seq = [
        HydraulicPhase.OFF_EMPTY.value,
        HydraulicPhase.FILLING_SURGE.value,
        HydraulicPhase.PRESSURIZED.value,
        HydraulicPhase.DRAINING.value,
        HydraulicPhase.OFF_EMPTY.value,
    ]
    sched_lookup = dataset.supply_schedule.set_index(["dma_id", "day_index"])

    for dma_id, fsm_res in fitted_pipeline["fsm_results"].items():
        assert len(fsm_res.cycles) == 21, f"{dma_id} should detect all 21 daily cycles"
        for cyc in fsm_res.cycles:
            assert cyc.phase_sequence == expected_seq
            assert cyc.guard_window_minutes == pytest.approx(25.0)
            assert cyc.pressurized_duration_minutes > 120.0
            assert cyc.low_pressure_drain_minutes > 0.0

            # Telemetry-detected open time must track actual shifted timetable closely (<= 5 min)
            actual_open = sched_lookup.loc[(dma_id, cyc.day_index), "actual_open_time"]
            open_diff_min = abs(
                (cyc.detected_open_time - actual_open).total_seconds() / 60.0
            )
            assert open_diff_min <= 5.0, (
                f"PhaseFSM failed to track shifted schedule on {dma_id} day {cyc.day_index}"
            )


def test_sensitivity_matrix_and_nontrivial_localization(
    dataset: IntermittentNetworkDataset, fitted_pipeline: dict
) -> None:
    """Verify sensitivity matrix dimensions and non-trivial Top-2 localization accuracy."""
    for dma_id, zone in dataset.dma_zones.items():
        sm = dataset.sensitivity_matrices[dma_id]
        expected_shape = (len(zone.pipe_ids), len(zone.sensor_node_ids))
        assert sm.matrix.shape == expected_shape
        assert np.all(np.isfinite(sm.matrix))
        assert np.all(sm.matrix >= 0.0)
        assert np.all(np.linalg.norm(sm.matrix, axis=1) > 0.05)
        assert sm.unit_leak_flow_lps.shape == (len(zone.pipe_ids),)
        assert np.all(sm.unit_leak_flow_lps > 0.5)

    test_df = fitted_pipeline["eval_df"]
    test_df = test_df[test_df["split"] == "test"]
    loc_metrics = compute_localization_accuracy(test_df, fitted_pipeline["loc_map"])

    assert loc_metrics["num_true_leaks"] >= 6
    # Non-trivial Top-1 and Top-2 accuracy (well above random 25% / 50% baseline)
    assert loc_metrics["area_top1_accuracy"] >= 0.75
    assert loc_metrics["area_top2_accuracy"] >= 0.85
    assert loc_metrics["pipe_top2_accuracy"] >= 0.50

    # Verify water-loss MAE/MAPE are finite and outperform single-day MNF
    pravah_loss = compute_water_loss_errors(test_df)
    assert 0.0 <= pravah_loss["leak_events_mape_pct"] < 30.0
    assert pravah_loss["leak_events_mae_l_day"] > 0.0

    mnf = ConventionalMNFBaseline(rolling_window_steps=3)
    mnf_tbl = mnf.extract_cycle_table(
        dataset, fitted_pipeline["fsm_results"], flow_override=fitted_pipeline["flow_clean"]
    )
    mnf.fit(mnf_tbl)
    mnf_test = mnf.predict(mnf_tbl[mnf_tbl["split"] == "test"])
    mnf_loss = compute_water_loss_errors(mnf_test)
    assert pravah_loss["leak_events_mae_l_day"] < mnf_loss["leak_events_mae_l_day"]


def test_noise_and_30pct_dropout_resilience_no_nans(
    dataset: IntermittentNetworkDataset, fitted_pipeline: dict
) -> None:
    """Verify 30% random missing telemetry runs cleanly with zero NaNs and emits warnings."""
    res_30 = evaluate_perturbed_scenario(
        dataset=dataset,
        detector=fitted_pipeline["detector"],
        localizer=fitted_pipeline["localizer"],
        fsm=fitted_pipeline["fsm"],
        noise_pct=0.0,
        dropout_pct=0.30,
        label="Test 30% Dropout",
        seed=777,
    )
    assert res_30["nan_count_after_cleaning"] == 0
    assert res_30["warning_level"] in ("DEGRADED_WARN", "HIGH_UNCERTAINTY_ALERT")
    assert len(res_30["warnings"]) >= 1
    assert res_30["confidence_degradation_factor"] < 1.0
    for key in (
        "detection_precision",
        "detection_recall",
        "localization_top1_accuracy",
        "localization_top2_accuracy",
        "water_loss_mae_l_day",
        "water_loss_mape_pct",
    ):
        assert math.isfinite(res_30[key])

    assert res_30["detection_precision"] >= 0.70
    assert res_30["detection_recall"] >= 0.60


def test_all_three_bonus_modules_schema(
    dataset: IntermittentNetworkDataset, fitted_pipeline: dict
) -> None:
    """Verify all 3 SC-3 bonus outputs adhere strictly to required schemas and constraints."""
    test_df = fitted_pipeline["eval_df"]
    test_df = test_df[test_df["split"] == "test"]

    # Bonus 1: Ranked Inspection List
    ranked = build_ranked_inspection_list(
        test_df, fitted_pipeline["loc_map"], dataset
    )
    assert len(ranked) > 0
    required_b1 = {
        "rank",
        "dma_id",
        "dma_name",
        "day_index",
        "priority_tier",
        "severity_score",
        "leak_confidence",
        "est_leak_volume_l_day",
        "est_leak_rate_lph",
        "est_nrw_percent",
        "top1_suspect_area",
        "top2_suspect_area",
        "top1_suspect_pipe",
        "top2_suspect_pipe",
        "recommended_action",
    }
    for idx, item in enumerate(ranked, start=1):
        assert required_b1.issubset(item.keys())
        assert item["rank"] == idx
        assert item["est_leak_volume_l_day"] > 0.0
        assert 0.0 <= item["leak_confidence"] <= 1.0
        if idx > 1:
            assert item["severity_score"] <= ranked[idx - 2]["severity_score"]

    # Bonus 2: PRV Pressure-Management Advisor (FAVAD Q ∝ P^N1, tail >= 12 m)
    prv_recs = compute_prv_recommendations(
        dataset,
        fitted_pipeline["fsm_results"],
        test_df,
        fitted_pipeline["pres_clean"],
        min_service_pressure_m=12.0,
    )
    assert len(prv_recs) == len(dataset.dma_zones)
    required_b2 = {
        "dma_id",
        "prv_id",
        "critical_tail_node",
        "favad_n1",
        "current_prv_setpoint_m",
        "recommended_prv_setpoint_m",
        "pressure_reduction_m",
        "projected_min_tail_pressure_m",
        "min_service_pressure_constraint_m",
        "constraint_satisfied",
        "favad_leak_reduction_pct",
        "estimated_water_saved_l_day",
        "estimated_water_saved_m3_month",
    }
    for rec in prv_recs:
        assert required_b2.issubset(rec.keys())
        assert rec["constraint_satisfied"] is True
        assert rec["projected_min_tail_pressure_m"] >= 12.0
        assert rec["recommended_prv_setpoint_m"] <= rec["current_prv_setpoint_m"]
        assert rec["favad_leak_reduction_pct"] >= 0.0
        assert rec["estimated_water_saved_l_day"] >= 0.0

    # Bonus 3: Sensor Noise & Missing-Data Sensitivity Harness
    sens = run_noise_dropout_sensitivity(
        dataset,
        fitted_pipeline["detector"],
        fitted_pipeline["localizer"],
        fitted_pipeline["fsm"],
        seed=101,
    )
    noise_levels = [r["noise_pct"] for r in sens["gaussian_noise_sweep"]]
    dropout_levels = [r["dropout_pct"] for r in sens["missing_data_dropout_sweep"]]
    assert {2.0, 5.0, 10.0, 15.0}.issubset(set(noise_levels))
    assert {5.0, 15.0, 30.0}.issubset(set(dropout_levels))
    for grp_rows in sens.values():
        for row in grp_rows:
            assert row["nan_count_after_cleaning"] == 0
            assert 0.0 <= row["detection_precision"] <= 1.0
            assert 0.0 <= row["detection_recall"] <= 1.0


def test_data_adapter_tabular_reload_and_artifacts(tmp_path: Path) -> None:
    """Verify DataAdapter tabular ingestion and JSON benchmark/demo artifact integrity."""
    reloaded = DataAdapter.from_tabular_dataset(CACHE_DIR)
    assert len(reloaded.timestamps) == 21 * 288
    assert set(reloaded.dma_zones.keys()) == {"DMA-1", "DMA-2", "DMA-3"}

    report, bundle = run_benchmark_pipeline(
        cache_dir=CACHE_DIR,
        artifacts_dir=tmp_path,
        regenerate=False,
        seed=42,
        verbose=False,
    )
    report_path = tmp_path / "benchmark_report.json"
    bundle_path = tmp_path / "demo_bundle.json"
    assert report_path.exists()
    assert bundle_path.exists()

    parsed_report = json.loads(report_path.read_text(encoding="utf-8"))
    parsed_bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    assert parsed_report["dataset_summary"]["strict_chronological_verified"] is True
    assert parsed_bundle["network_geojson"]["type"] == "FeatureCollection"
    assert len(parsed_bundle["test_cycle_waveforms"]) == 15
    assert len(parsed_bundle["ranked_inspection_list"]) >= 1
    assert len(parsed_bundle["prv_recommendations"]) == 3
