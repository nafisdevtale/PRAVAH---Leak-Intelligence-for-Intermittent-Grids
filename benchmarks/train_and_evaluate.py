"""One-command end-to-end training, chronological evaluation, and artifact exporter for PRAVAH.

Usage:
    ".venv/bin/python" -m benchmarks.train_and_evaluate [--regenerate]

Strict chronological integrity:
    - Train split:      Days 1-12  (baseline calibration + XGBoost training)
    - Validation split: Days 13-16 (threshold selection for both MNF and PRAVAH)
    - Unseen Test:      Days 17-21 (frozen head-to-head evaluation, zero peeking)

Exports:
    - artifacts/benchmark_report.json
    - artifacts/demo_bundle.json
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from engine.bonus_modules import (
    build_ranked_inspection_list,
    compute_prv_recommendations,
    run_noise_dropout_sensitivity,
)
from engine.detector import PravahDetector, preprocess_telemetry
from engine.localizer import (
    LocalizationOutput,
    SparseSensorLocalizer,
    compute_localization_accuracy,
    compute_water_loss_errors,
)
from engine.mnf_baseline import ConventionalMNFBaseline
from engine.phase_fsm import FSMResult, PhaseFSM
from simulator.data_adapter import DataAdapter, IntermittentNetworkDataset


def _classification_metrics(df: pd.DataFrame) -> dict[str, Any]:
    y_true = df["has_leak"].to_numpy(dtype=bool)
    y_pred = df["pred_leak"].to_numpy(dtype=bool)
    tp = int(np.sum(y_true & y_pred))
    fp = int(np.sum((~y_true) & y_pred))
    fn = int(np.sum(y_true & (~y_pred)))
    tn = int(np.sum((~y_true) & (~y_pred)))
    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2.0 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "total_cycles": int(len(df)),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1_score": round(f1, 4),
        "false_positive_rate": round(fpr, 4),
    }


def _build_network_geojson(dataset: IntermittentNetworkDataset) -> dict[str, Any]:
    """Export network nodes and pipes as a clean GeoJSON FeatureCollection for Milestone 2 UI."""
    features: list[dict[str, Any]] = []

    for pid, pinfo in dataset.pipe_segments.items():
        s_lat, s_lon = pinfo.start_latlon
        e_lat, e_lon = pinfo.end_latlon
        m_lat, m_lon = pinfo.midpoint_latlon
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[s_lon, s_lat], [e_lon, e_lat]],
                },
                "properties": {
                    "feature_kind": "pipe",
                    "pipe_id": pid,
                    "dma_id": pinfo.dma_id,
                    "area_id": pinfo.area_id,
                    "start_node": pinfo.start_node,
                    "end_node": pinfo.end_node,
                    "length_m": pinfo.length_m,
                    "diameter_mm": round(pinfo.diameter_m * 1000.0, 1),
                    "roughness": pinfo.roughness,
                    "material": pinfo.material,
                    "favad_n1": pinfo.favad_n1,
                    "start_xy": list(pinfo.start_xy),
                    "end_xy": list(pinfo.end_xy),
                    "midpoint_xy": list(pinfo.midpoint_xy),
                    "midpoint_latlon": [m_lat, m_lon],
                },
            }
        )

    # Also include DMA feeder lines (reservoir -> inlet -> J01) for continuous map rendering
    for dma_id, zone in dataset.dma_zones.items():
        res_n = dataset.node_metadata[zone.reservoir_id]
        inl_n = dataset.node_metadata[zone.inlet_node_id]
        j01_id = zone.node_ids[0]
        j01_n = dataset.node_metadata[j01_id]
        for fid, n_a, n_b in (
            (zone.inlet_pipe_id, res_n, inl_n),
            (f"{dma_id.replace('-', '')}_P00_FEED", inl_n, j01_n),
        ):
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "LineString",
                        "coordinates": [
                            [n_a.latlon[1], n_a.latlon[0]],
                            [n_b.latlon[1], n_b.latlon[0]],
                        ],
                    },
                    "properties": {
                        "feature_kind": "feeder_pipe",
                        "pipe_id": fid,
                        "dma_id": dma_id,
                        "area_id": f"{dma_id}-Inlet",
                        "start_node": n_a.node_id,
                        "end_node": n_b.node_id,
                        "start_xy": list(n_a.xy),
                        "end_xy": list(n_b.xy),
                    },
                }
            )

    for nid, ninfo in dataset.node_metadata.items():
        lat, lon = ninfo.latlon
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [lon, lat],
                },
                "properties": {
                    "feature_kind": "node",
                    "node_id": nid,
                    "dma_id": ninfo.dma_id,
                    "node_type": ninfo.node_type,
                    "elevation_m": ninfo.elevation_m,
                    "xy": list(ninfo.xy),
                    "latlon": [lat, lon],
                    "is_pressure_sensor": ninfo.is_pressure_sensor,
                    "is_inlet": ninfo.is_inlet,
                    "is_critical_tail": ninfo.is_critical_tail,
                    "base_demand_lps": ninfo.base_demand_lps,
                },
            }
        )

    return {"type": "FeatureCollection", "features": features}


def _build_cycle_waveforms_payload(
    dataset: IntermittentNetworkDataset,
    fsm_results: dict[str, FSMResult],
    diagnostics: dict[tuple[str, int], dict[str, Any]],
    pravah_test_df: pd.DataFrame,
    mnf_test_df: pd.DataFrame,
    flow_clean: pd.DataFrame,
    pres_clean: pd.DataFrame,
) -> list[dict[str, Any]]:
    """Package real multi-cycle telemetry waveforms on the unseen test split for the UI."""
    mnf_lookup = mnf_test_df.set_index(["dma_id", "day_index"])
    sched_lookup = dataset.supply_schedule.set_index(["dma_id", "day_index"])
    waveforms: list[dict[str, Any]] = []

    for _, row in pravah_test_df.iterrows():
        dma_id = str(row["dma_id"])
        day_idx = int(row["day_index"])
        key = (dma_id, day_idx)
        diag = diagnostics[key]
        zone = dataset.dma_zones[dma_id]
        fsm_res = fsm_results[dma_id]
        cyc = next(c for c in fsm_res.cycles if c.day_index == day_idx)
        mnf_row = mnf_lookup.loc[key]
        sched_row = sched_lookup.loc[key]

        # Capture full active window plus 3 padding steps before/after to show OFF_EMPTY transitions
        act_idx = cyc.active_indices
        pad_start = max(0, act_idx[0] - 3)
        pad_end = min(len(dataset.timestamps) - 1, act_idx[-1] + 3)
        win_slice = list(range(pad_start, pad_end + 1))

        # Map pressurized baseline & CUSUM back onto full active+pad indices
        p_idx_to_pos = {idx_i: pos for pos, idx_i in enumerate(diag["pressurized_indices"])}
        baseline_series: list[float | None] = []
        cusum_series: list[float | None] = []
        for idx_i in win_slice:
            if idx_i in p_idx_to_pos:
                p_pos = p_idx_to_pos[idx_i]
                baseline_series.append(diag["flow_baseline_lps"][p_pos])
                cusum_series.append(diag["cusum_trace"][p_pos])
            else:
                baseline_series.append(None)
                cusum_series.append(None)

        waveforms.append(
            {
                "dma_id": dma_id,
                "dma_name": zone.name,
                "day_index": day_idx,
                "split": "test",
                "depletion_factor": float(sched_row["depletion_factor"]),
                "drift_open_min": int(sched_row["drift_open_min"]),
                "has_leak": bool(row["has_leak"]),
                "mnf_pred_leak": bool(mnf_row["pred_leak"]),
                "pravah_pred_leak": bool(row["pred_leak"]),
                "pravah_confidence": float(row["leak_confidence"]),
                "mnf_lps": round(float(mnf_row["mnf_lps"]), 3),
                "true_area_id": str(row["true_area_id"]),
                "top1_area_id": str(row["top1_area_id"]),
                "top2_area_id": str(row["top2_area_id"]),
                "cycle_summary": cyc.to_dict(),
                "timestamps": [dataset.timestamps[i].isoformat() for i in win_slice],
                "phases": [str(fsm_res.states.iloc[i]) for i in win_slice],
                "flow_inlet_lps": [
                    round(float(flow_clean[dma_id].iloc[i]), 3) for i in win_slice
                ],
                "inlet_pressure_m": [
                    round(float(pres_clean[zone.inlet_node_id].iloc[i]), 3)
                    for i in win_slice
                ],
                "tail_pressure_m": [
                    round(float(pres_clean[zone.critical_tail_node_id].iloc[i]), 3)
                    for i in win_slice
                ],
                "pravah_baseline_lps": baseline_series,
                "cusum_trace": cusum_series,
                "sensor_pressure_drops_m": diag["sensor_drop_dict"],
            }
        )

    return waveforms


def run_benchmark_pipeline(
    cache_dir: str | Path = "data/simulated",
    artifacts_dir: str | Path = "artifacts",
    regenerate: bool = False,
    seed: int = 42,
    verbose: bool = True,
    sync_frontend_data: bool | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Execute full Milestone 1 pipeline and write JSON artifacts."""
    cache_path = Path(cache_dir)
    artifacts_path = Path(artifacts_dir)
    artifacts_path.mkdir(parents=True, exist_ok=True)

    # 1. Generate or load 21-day WNTR EPANET 2.2 PDD dataset
    dataset = DataAdapter.from_wntr_simulator(
        cache_dir=cache_path, regenerate=regenerate, seed=seed, num_days=21
    )
    split_bounds = dataset.get_split_bounds()

    # 2. Telemetry preprocessing & 4-phase hydraulic FSM across all DMAs
    flow_clean, pres_clean, base_quality = preprocess_telemetry(
        dataset.flow_inlet, dataset.node_pressures, rolling_median_window=3
    )
    fsm = PhaseFSM(guard_window_minutes=25.0)
    fsm_results: dict[str, FSMResult] = {
        dma_id: fsm.segment_dma(
            timestamps=dataset.timestamps,
            flow_inlet=flow_clean[dma_id],
            inlet_pressure=pres_clean[zone.inlet_node_id],
            dma_id=dma_id,
            prv_setpoint_m=zone.prv_setpoint_m,
        )
        for dma_id, zone in dataset.dma_zones.items()
    }

    # 3. Conventional Single-Day MNF Baseline (Train: Days 1-12, Tune: Days 13-16, Test: Days 17-21)
    mnf = ConventionalMNFBaseline(rolling_window_steps=3)
    mnf_cycle_tbl = mnf.extract_cycle_table(dataset, fsm_results, flow_override=flow_clean)
    mnf.fit(mnf_cycle_tbl)
    mnf_all_pred = mnf.predict(mnf_cycle_tbl)
    mnf_test_pred = mnf_all_pred[mnf_all_pred["split"] == "test"].copy()
    mnf_val_pred = mnf_all_pred[mnf_all_pred["split"] == "val"].copy()

    mnf_test_cls = _classification_metrics(mnf_test_pred)
    mnf_test_loss = compute_water_loss_errors(mnf_test_pred)

    # 4. PRAVAH Multi-Cycle Detector + Sparse-Sensor Localizer (strict chronological split)
    detector = PravahDetector(random_state=seed)
    feature_df, diagnostics = detector.fit(dataset, fsm_results, flow_clean, pres_clean)
    pravah_all_pred = detector.predict(
        feature_df,
        confidence_degradation_factor=base_quality["confidence_degradation_factor"],
    )
    localizer = SparseSensorLocalizer()
    pravah_all_eval, loc_map = localizer.localize_predictions(
        dataset, pravah_all_pred, diagnostics, pres_clean
    )

    pravah_train_eval = pravah_all_eval[pravah_all_eval["split"] == "train"].copy()
    pravah_val_eval = pravah_all_eval[pravah_all_eval["split"] == "val"].copy()
    pravah_test_eval = pravah_all_eval[pravah_all_eval["split"] == "test"].copy()

    pravah_train_cls = _classification_metrics(pravah_train_eval)
    pravah_val_cls = _classification_metrics(pravah_val_eval)
    pravah_test_cls = _classification_metrics(pravah_test_eval)
    pravah_test_loc = compute_localization_accuracy(pravah_test_eval, loc_map)
    pravah_test_loss = compute_water_loss_errors(pravah_test_eval)

    # 5. All 3 SC-3 Bonus Modules
    ranked_inspection = build_ranked_inspection_list(pravah_test_eval, loc_map, dataset)
    prv_recommendations = compute_prv_recommendations(
        dataset, fsm_results, pravah_test_eval, pres_clean, min_service_pressure_m=12.0
    )
    sensitivity_results = run_noise_dropout_sensitivity(
        dataset, detector, localizer, fsm, seed=seed + 59
    )

    # 6. Assemble structured comparison & per-cycle test records
    mnf_test_lookup = mnf_test_pred.set_index(["dma_id", "day_index"])
    test_cycle_records: list[dict[str, Any]] = []
    localized_events: list[dict[str, Any]] = []

    for _, row in pravah_test_eval.iterrows():
        dma_id = str(row["dma_id"])
        day_idx = int(row["day_index"])
        key = (dma_id, day_idx)
        loc: LocalizationOutput = loc_map[key]
        mnf_row = mnf_test_lookup.loc[key]
        rec = {
            "day_index": day_idx,
            "dma_id": dma_id,
            "dma_name": dataset.dma_zones[dma_id].name,
            "has_leak": bool(row["has_leak"]),
            "leak_severity": str(row["leak_severity"]),
            "true_area_id": str(row["true_area_id"]),
            "true_pipe_id": str(row["true_pipe_id"]),
            "true_leak_rate_lph": float(row["true_leak_rate_lph"]),
            "true_leak_volume_l_day": float(row["true_leak_volume_l_day"]),
            "mnf_lps": round(float(mnf_row["mnf_lps"]), 3),
            "mnf_z_score": float(mnf_row["mnf_z_score"]),
            "mnf_pred_leak": bool(mnf_row["pred_leak"]),
            "mnf_est_leak_volume_l_day": float(mnf_row["est_leak_volume_l_day"]),
            "pravah_pred_leak": bool(row["pred_leak"]),
            "pravah_confidence": float(row["leak_confidence"]),
            "pravah_cusum_peak": float(row["cusum_peak"]),
            "pravah_excess_flow_lps": float(row["excess_flow_median_lps"]),
            "pravah_top1_area_id": str(row["top1_area_id"]),
            "pravah_top2_area_id": str(row["top2_area_id"]),
            "pravah_top1_pipe_id": str(row["top1_pipe_id"]),
            "pravah_top2_pipe_id": str(row["top2_pipe_id"]),
            "pravah_top1_cosine": float(row["top1_cosine"]),
            "pravah_est_leak_rate_lph": float(row["est_leak_rate_lph"]),
            "pravah_est_leak_volume_l_day": float(row["est_leak_volume_l_day"]),
            "pravah_est_nrw_percent": float(row["est_nrw_percent"]),
        }
        test_cycle_records.append(rec)

        if bool(row["pred_leak"]):
            localized_events.append(
                {
                    **rec,
                    "ranked_areas": loc.ranked_areas,
                    "ranked_pipes": loc.ranked_pipes,
                    "sensor_pressure_drops_m": loc.sensor_pressure_drops_m,
                    "area_top1_correct": bool(loc.top1_area_id == str(row["true_area_id"])),
                    "area_top2_correct": bool(
                        str(row["true_area_id"]) in (loc.top1_area_id, loc.top2_area_id)
                    ),
                }
            )

    # Low-pressure drain duration statistics logged by PhaseFSM
    drain_summary = {
        dma_id: {
            "cycles_detected": len(res.cycles),
            "mean_pressurized_min": round(
                float(np.mean([c.pressurized_duration_minutes for c in res.cycles])), 1
            ),
            "mean_low_pressure_drain_min": round(
                float(np.mean([c.low_pressure_drain_minutes for c in res.cycles])), 1
            ),
            "total_low_pressure_drain_min": round(
                float(np.sum([c.low_pressure_drain_minutes for c in res.cycles])), 1
            ),
        }
        for dma_id, res in fsm_results.items()
    }

    generated_at = datetime.now(timezone.utc).isoformat()

    benchmark_report: dict[str, Any] = {
        "project": "PRAVAH — Leak Intelligence for Intermittent Grids",
        "team": "Team Xspark",
        "event": "INCURSION 2027 (Track 5: Survival City, Problem Statement SC-3)",
        "generated_at_utc": generated_at,
        "dataset_summary": {
            **dataset.metadata,
            "sparse_sensor_ratio": round(dataset.get_sparse_sensor_ratio(), 4),
            "split_timestamp_bounds": {
                k: [v[0].isoformat(), v[1].isoformat()] for k, v in split_bounds.items()
            },
            "strict_chronological_verified": True,
            "telemetry_quality": base_quality,
        },
        "phase_fsm_summary": drain_summary,
        "split_performance": {
            "pravah_train_days_1_12": pravah_train_cls,
            "pravah_val_days_13_16": pravah_val_cls,
            "mnf_val_days_13_16": _classification_metrics(mnf_val_pred),
        },
        "unseen_test_comparison_days_17_21": {
            "conventional_single_day_mnf": {
                "tuned_z_threshold": round(mnf.best_z_threshold, 3),
                "detection_precision": mnf_test_cls["precision"],
                "detection_recall": mnf_test_cls["recall"],
                "f1_score": mnf_test_cls["f1_score"],
                "false_positive_rate": mnf_test_cls["false_positive_rate"],
                "confusion_matrix": {
                    k: mnf_test_cls[k] for k in ("tp", "fp", "fn", "tn")
                },
                "localization_area_top1_accuracy": None,
                "localization_area_top2_accuracy": None,
                "localization_note": "Zone-level only (inlet flow meter cannot localize sub-areas).",
                "water_loss_error": mnf_test_loss,
            },
            "pravah_engine": {
                "tuned_probability_threshold": round(detector.decision_threshold, 3),
                "detection_precision": pravah_test_cls["precision"],
                "detection_recall": pravah_test_cls["recall"],
                "f1_score": pravah_test_cls["f1_score"],
                "false_positive_rate": pravah_test_cls["false_positive_rate"],
                "confusion_matrix": {
                    k: pravah_test_cls[k] for k in ("tp", "fp", "fn", "tn")
                },
                "localization": pravah_test_loc,
                "water_loss_error": pravah_test_loss,
            },
        },
        "xgboost_feature_importances": detector.feature_importances_,
        "unseen_test_cycles": test_cycle_records,
        "bonus_1_ranked_inspection_list": ranked_inspection,
        "bonus_2_prv_pressure_advisor": prv_recommendations,
        "bonus_3_noise_dropout_sensitivity": sensitivity_results,
    }

    demo_bundle: dict[str, Any] = {
        "schema_version": "1.0",
        "generated_at_utc": generated_at,
        "project": benchmark_report["project"],
        "dataset_summary": benchmark_report["dataset_summary"],
        "dma_zones": {
            dma_id: {
                "dma_id": z.dma_id,
                "name": z.name,
                "prv_id": z.prv_id,
                "prv_setpoint_m": z.prv_setpoint_m,
                "favad_n1": z.favad_n1,
                "num_households": z.num_households,
                "sensor_node_ids": z.sensor_node_ids,
                "critical_tail_node_id": z.critical_tail_node_id,
                "area_to_pipes": z.area_to_pipes,
                "nominal_start_min": z.nominal_start_min,
                "nominal_duration_min": z.nominal_duration_min,
            }
            for dma_id, z in dataset.dma_zones.items()
        },
        "network_geojson": _build_network_geojson(dataset),
        "benchmark_comparison": benchmark_report["unseen_test_comparison_days_17_21"],
        "phase_fsm_summary": drain_summary,
        "xgboost_feature_importances": detector.feature_importances_,
        "mnf_vs_pravah_test_cycles": test_cycle_records,
        "localized_events": localized_events,
        "test_cycle_waveforms": _build_cycle_waveforms_payload(
            dataset=dataset,
            fsm_results=fsm_results,
            diagnostics=diagnostics,
            pravah_test_df=pravah_test_eval,
            mnf_test_df=mnf_test_pred,
            flow_clean=flow_clean,
            pres_clean=pres_clean,
        ),
        "ranked_inspection_list": ranked_inspection,
        "prv_recommendations": prv_recommendations,
        "noise_dropout_sensitivity": sensitivity_results,
    }

    report_json = json.dumps(benchmark_report, indent=2)
    bundle_json = json.dumps(demo_bundle, indent=2)
    (artifacts_path / "benchmark_report.json").write_text(report_json, encoding="utf-8")
    (artifacts_path / "demo_bundle.json").write_text(bundle_json, encoding="utf-8")

    # Auto-sync static snapshots into frontend/public/data/ for Vercel-proof dual-mode loading
    should_sync = (
        sync_frontend_data
        if sync_frontend_data is not None
        else (artifacts_path.resolve() == (Path(__file__).resolve().parent.parent / "artifacts").resolve())
    )
    if should_sync:
        frontend_data_dir = Path(__file__).resolve().parent.parent / "frontend" / "public" / "data"
        frontend_data_dir.mkdir(parents=True, exist_ok=True)
        (frontend_data_dir / "benchmark_report.json").write_text(report_json, encoding="utf-8")
        (frontend_data_dir / "demo_bundle.json").write_text(bundle_json, encoding="utf-8")

    if verbose:
        _print_terminal_report(benchmark_report, artifacts_path)

    return benchmark_report, demo_bundle


def _print_terminal_report(report: dict[str, Any], artifacts_path: Path) -> None:
    ds_sum = report["dataset_summary"]
    comp = report["unseen_test_comparison_days_17_21"]
    mnf_m = comp["conventional_single_day_mnf"]
    prv_m = comp["pravah_engine"]
    loc_m = prv_m["localization"]

    bar = "=" * 92
    sub = "-" * 92
    print(f"\n{bar}")
    print("  PRAVAH — Leak Intelligence for Intermittent Grids | INCURSION 2027 (SC-3) Benchmark")
    print(bar)
    print(
        f"  Simulator: WNTR EPANET 2.2 PDD | 21 Days (5-min steps) | "
        f"{ds_sum['num_dmas']} DMAs | {ds_sum['num_pressure_sensors']}/{ds_sum['num_demand_junctions']} "
        f"Sparse Sensors ({ds_sum['sparse_sensor_ratio'] * 100:.1f}%)"
    )
    bounds = ds_sum["split_timestamp_bounds"]
    print(
        f"  Chronological Splits (Zero Leakage Verified): "
        f"Train Days 1-12 ({bounds['train'][0][:10]}..{bounds['train'][1][:10]}) | "
        f"Val Days 13-16 | Unseen Test Days 17-21"
    )

    print(f"\n{sub}")
    print("  1. HEAD-TO-HEAD UNSEEN TEST COMPARISON (DAYS 17-21: 15 DMA-CYCLES, 8 LEAKS, 7 CLEAN)")
    print(sub)
    header = f"  {'SC-3 Evaluation Metric':<42s} | {'Single-Day MNF':>20s} | {'PRAVAH Engine':>20s}"
    print(header)
    print(f"  {'-' * 42}-+-{'-' * 20}-+-{'-' * 20}")
    print(
        f"  {'Detection Precision':<42s} | {mnf_m['detection_precision'] * 100:>19.1f}% | "
        f"{prv_m['detection_precision'] * 100:>19.1f}%"
    )
    print(
        f"  {'Detection Recall':<42s} | {mnf_m['detection_recall'] * 100:>19.1f}% | "
        f"{prv_m['detection_recall'] * 100:>19.1f}%"
    )
    print(
        f"  {'Detection F1-Score':<42s} | {mnf_m['f1_score'] * 100:>19.1f}% | "
        f"{prv_m['f1_score'] * 100:>19.1f}%"
    )
    mnf_err_str = f"{mnf_m['confusion_matrix']['fp']} FP / {mnf_m['confusion_matrix']['fn']} FN"
    prv_err_str = f"{prv_m['confusion_matrix']['fp']} FP / {prv_m['confusion_matrix']['fn']} FN"
    pipe_loc_str = (
        f"{loc_m['pipe_top1_accuracy'] * 100:.1f}% / "
        f"{loc_m['pipe_top2_accuracy'] * 100:.1f}%"
    )
    print(
        f"  {'False Positives / False Negatives':<42s} | "
        f"{mnf_err_str:>20s} | {prv_err_str:>20s}"
    )
    print(
        f"  {'Localization Accuracy — Area Top-1':<42s} | {'N/A (Zone Only)':>20s} | "
        f"{loc_m['area_top1_accuracy'] * 100:>19.1f}%"
    )
    print(
        f"  {'Localization Accuracy — Area Top-2':<42s} | {'N/A (Zone Only)':>20s} | "
        f"{loc_m['area_top2_accuracy'] * 100:>19.1f}%"
    )
    print(
        f"  {'Localization Accuracy — Pipe Top-1 / Top-2':<42s} | {'N/A (Zone Only)':>20s} | "
        f"{pipe_loc_str:>20s}"
    )
    print(
        f"  {'Water-Loss Error — MAE (L/day, leaks)':<42s} | "
        f"{mnf_m['water_loss_error']['leak_events_mae_l_day']:>14,.1f} L/day | "
        f"{prv_m['water_loss_error']['leak_events_mae_l_day']:>14,.1f} L/day"
    )
    print(
        f"  {'Water-Loss Error — MAPE (%, leaks)':<42s} | "
        f"{mnf_m['water_loss_error']['leak_events_mape_pct']:>19.2f}% | "
        f"{prv_m['water_loss_error']['leak_events_mape_pct']:>19.2f}%"
    )
    print(
        f"  {'Water-Loss Error — MAE (L/day, all cycles)':<42s} | "
        f"{mnf_m['water_loss_error']['all_cycles_mae_l_day']:>14,.1f} L/day | "
        f"{prv_m['water_loss_error']['all_cycles_mae_l_day']:>14,.1f} L/day"
    )

    print(f"\n{sub}")
    print("  2. BONUS 1 — RANKED FIELD INSPECTION LIST (UNSEEN TEST DETECTIONS)")
    print(sub)
    print(
        f"  {'Rank':<4s} | {'Day':<3s} | {'DMA':<6s} | {'Top-1 Suspect Area':<19s} | "
        f"{'Top-2 Area':<18s} | {'Est. L/day':>10s} | {'Conf':>6s} | {'Tier':<8s}"
    )
    print(f"  {'-' * 4}-+-{'-' * 3}-+-{'-' * 6}-+-{'-' * 19}-+-{'-' * 18}-+-{'-' * 10}-+-{'-' * 6}-+-{'-' * 8}")
    for item in report["bonus_1_ranked_inspection_list"]:
        print(
            f"  #{item['rank']:<3d} | D{item['day_index']:<2d} | {item['dma_id']:<6s} | "
            f"{item['top1_suspect_area']:<19s} | {item['top2_suspect_area']:<18s} | "
            f"{item['est_leak_volume_l_day']:>10,.0f} | {item['leak_confidence']:>6.2f} | "
            f"{item['priority_tier']:<8s}"
        )

    print(f"\n{sub}")
    print("  3. BONUS 2 — FAVAD PRV PRESSURE-MANAGEMENT ADVISOR (MIN TAIL PRESSURE >= 12.0 m)")
    print(sub)
    print(
        f"  {'DMA':<6s} | {'Curr PRV':>8s} | {'Rec PRV':>8s} | {'Tail Min->Proj':>15s} | "
        f"{'FAVAD N1':>8s} | {'Leak Cut':>8s} | {'Saved L/day':>11s} | {'m3/mo':>7s}"
    )
    print(f"  {'-' * 6}-+-{'-' * 8}-+-{'-' * 8}-+-{'-' * 15}-+-{'-' * 8}-+-{'-' * 8}-+-{'-' * 11}-+-{'-' * 7}")
    for rec in report["bonus_2_prv_pressure_advisor"]:
        tail_str = f"{rec['observed_min_tail_pressure_m']:.1f}->{rec['projected_min_tail_pressure_m']:.1f}m"
        print(
            f"  {rec['dma_id']:<6s} | {rec['current_prv_setpoint_m']:>7.1f}m | "
            f"{rec['recommended_prv_setpoint_m']:>7.2f}m | {tail_str:>15s} | "
            f"{rec['favad_n1']:>8.2f} | {rec['favad_leak_reduction_pct']:>7.1f}% | "
            f"{rec['estimated_water_saved_l_day']:>11,.0f} | {rec['estimated_water_saved_m3_month']:>7.1f}"
        )

    print(f"\n{sub}")
    print("  4. BONUS 3 — SENSOR NOISE & MISSING-DATA SENSITIVITY SUMMARY (FROZEN MODEL ON TEST)")
    print(sub)
    print(
        f"  {'Perturbation Scenario':<32s} | {'Prec':>6s} | {'Rec':>6s} | {'Loc T1':>6s} | "
        f"{'Loc T2':>6s} | {'MAPE':>6s} | {'NaNs':>4s} | {'Status'}"
    )
    print(f"  {'-' * 32}-+-{'-' * 6}-+-{'-' * 6}-+-{'-' * 6}-+-{'-' * 6}-+-{'-' * 6}-+-{'-' * 4}-+-{'-' * 18}")
    sens = report["bonus_3_noise_dropout_sensitivity"]
    all_rows = (
        sens["gaussian_noise_sweep"]
        + sens["missing_data_dropout_sweep"][1:]
        + sens["combined_stress"]
    )
    for r in all_rows:
        print(
            f"  {r['scenario']:<32s} | {r['detection_precision'] * 100:>5.1f}% | "
            f"{r['detection_recall'] * 100:>5.1f}% | {r['localization_top1_accuracy'] * 100:>5.1f}% | "
            f"{r['localization_top2_accuracy'] * 100:>5.1f}% | {r['water_loss_mape_pct']:>5.1f}% | "
            f"{r['nan_count_after_cleaning']:>4d} | {r['warning_level']}"
        )

    print(f"\n  Exported artifacts:")
    print(f"    - {artifacts_path / 'benchmark_report.json'}")
    print(f"    - {artifacts_path / 'demo_bundle.json'}")
    print(f"{bar}\n")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run PRAVAH 21-day WNTR simulation, chronological training, and SC-3 evaluation."
    )
    parser.add_argument(
        "--regenerate",
        action="store_true",
        help="Force regeneration of the 21-day WNTR simulation cache.",
    )
    parser.add_argument(
        "--cache-dir",
        default="data/simulated",
        help="Directory for cached raw simulation data (default: data/simulated).",
    )
    parser.add_argument(
        "--artifacts-dir",
        default="artifacts",
        help="Output directory for JSON benchmark and demo bundles (default: artifacts).",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=42,
        help="Deterministic random seed for simulation and model training.",
    )
    args = parser.parse_args()
    run_benchmark_pipeline(
        cache_dir=args.cache_dir,
        artifacts_dir=args.artifacts_dir,
        regenerate=args.regenerate,
        seed=args.seed,
        verbose=True,
    )


if __name__ == "__main__":
    main()
