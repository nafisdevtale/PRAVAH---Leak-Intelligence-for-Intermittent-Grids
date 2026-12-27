"""Idempotent database seeder loading real WNTR artifacts into the 6 PRAVAH tables."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.database import REPO_ROOT, SessionLocal, init_db
from backend.models import (
    BenchmarkRun,
    DmaZone,
    InspectionQueueItem,
    LeakIncident,
    PipeSegment,
    TelemetryReading,
)

DEFAULT_ARTIFACTS_DIR = REPO_ROOT / "artifacts"
FALLBACK_FRONTEND_DATA_DIR = REPO_ROOT / "frontend" / "public" / "data"


def resolve_artifacts_dir(artifacts_dir: Path | None = None) -> Path:
    """Resolve directory containing benchmark_report.json and demo_bundle.json."""
    candidates: list[Path] = []
    if artifacts_dir is not None:
        candidates.append(Path(artifacts_dir))
    candidates.extend([DEFAULT_ARTIFACTS_DIR, FALLBACK_FRONTEND_DATA_DIR])

    for cand in candidates:
        if (cand / "benchmark_report.json").exists() and (cand / "demo_bundle.json").exists():
            return cand

    checked = ", ".join(str(c) for c in candidates)
    raise FileNotFoundError(
        f"Missing computed artifacts (checked: {checked}). "
        'Run `".venv/bin/python" -m benchmarks.train_and_evaluate` first.'
    )


def load_artifact_pair(
    artifacts_dir: Path | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Read real computed benchmark_report.json and demo_bundle.json from disk."""
    resolved_dir = resolve_artifacts_dir(artifacts_dir)
    report = json.loads((resolved_dir / "benchmark_report.json").read_text(encoding="utf-8"))
    bundle = json.loads((resolved_dir / "demo_bundle.json").read_text(encoding="utf-8"))
    return report, bundle


def seed_database(
    db: Session,
    artifacts_dir: Path | None = None,
    force: bool = False,
) -> dict[str, int]:
    """Populate all 6 relational tables from real WNTR artifacts if empty (or force=True)."""
    existing_zones = db.scalar(select(func.count()).select_from(DmaZone)) or 0
    existing_runs = db.scalar(select(func.count()).select_from(BenchmarkRun)) or 0
    if existing_zones > 0 and existing_runs > 0 and not force:
        return get_table_counts(db)

    if force:
        db.query(TelemetryReading).delete()
        db.query(InspectionQueueItem).delete()
        db.query(LeakIncident).delete()
        db.query(PipeSegment).delete()
        db.query(DmaZone).delete()
        db.query(BenchmarkRun).delete()
        db.commit()

    report, bundle = load_artifact_pair(artifacts_dir)
    fsm_summary = bundle.get("phase_fsm_summary", {})

    # 1. Seed dma_zones
    for dma_id, z in bundle["dma_zones"].items():
        fs = fsm_summary.get(dma_id, {})
        db.add(
            DmaZone(
                dma_id=dma_id,
                name=z["name"],
                prv_id=z["prv_id"],
                prv_setpoint_m=float(z["prv_setpoint_m"]),
                favad_n1=float(z["favad_n1"]),
                num_households=int(z["num_households"]),
                nominal_start_min=int(z["nominal_start_min"]),
                nominal_duration_min=int(z["nominal_duration_min"]),
                critical_tail_node_id=z["critical_tail_node_id"],
                sensor_node_ids_json=json.dumps(z["sensor_node_ids"]),
                area_to_pipes_json=json.dumps(z["area_to_pipes"]),
                cycles_detected=int(fs.get("cycles_detected", 0)),
                mean_pressurized_min=float(fs.get("mean_pressurized_min", 0.0)),
                mean_low_pressure_drain_min=float(fs.get("mean_low_pressure_drain_min", 0.0)),
                total_low_pressure_drain_min=float(fs.get("total_low_pressure_drain_min", 0.0)),
            )
        )
    db.flush()

    # 2. Seed pipe_segments
    for feat in bundle["network_geojson"]["features"]:
        props = feat["properties"]
        if props.get("feature_kind") != "pipe":
            continue
        coords = feat["geometry"]["coordinates"]
        start_lon, start_lat = float(coords[0][0]), float(coords[0][1])
        end_lon, end_lat = float(coords[1][0]), float(coords[1][1])
        mid_lat, mid_lon = float(props["midpoint_latlon"][0]), float(props["midpoint_latlon"][1])
        db.add(
            PipeSegment(
                pipe_id=props["pipe_id"],
                dma_id=props["dma_id"],
                area_id=props["area_id"],
                start_node=props["start_node"],
                end_node=props["end_node"],
                length_m=float(props["length_m"]),
                diameter_mm=float(props["diameter_mm"]),
                roughness=float(props["roughness"]),
                material=str(props["material"]),
                favad_n1=float(props["favad_n1"]),
                start_lat=start_lat,
                start_lon=start_lon,
                end_lat=end_lat,
                end_lon=end_lon,
                midpoint_lat=mid_lat,
                midpoint_lon=mid_lon,
                geometry_json=json.dumps(feat),
            )
        )

    # Map localized event details & waveform metadata by (dma_id, day_index)
    loc_by_key = {
        (ev["dma_id"], int(ev["day_index"])): ev
        for ev in bundle.get("localized_events", [])
    }
    wf_by_key = {
        (wf["dma_id"], int(wf["day_index"])): wf
        for wf in bundle.get("test_cycle_waveforms", [])
    }

    # 3. Seed leak_incidents (all 15 unseen test DMA-cycles with MNF vs PRAVAH outcomes)
    for rec in bundle.get("mnf_vs_pravah_test_cycles", []):
        key = (rec["dma_id"], int(rec["day_index"]))
        loc = loc_by_key.get(key, {})
        wf = wf_by_key.get(key, {})
        db.add(
            LeakIncident(
                dma_id=rec["dma_id"],
                day_index=int(rec["day_index"]),
                has_leak=bool(rec["has_leak"]),
                leak_severity=str(rec["leak_severity"]),
                depletion_factor=float(wf.get("depletion_factor", 1.0)),
                drift_open_min=int(wf.get("drift_open_min", 0)),
                true_area_id=str(rec["true_area_id"]),
                true_pipe_id=str(rec["true_pipe_id"]),
                true_leak_rate_lph=float(rec["true_leak_rate_lph"]),
                true_leak_volume_l_day=float(rec["true_leak_volume_l_day"]),
                mnf_lps=float(rec["mnf_lps"]),
                mnf_z_score=float(rec["mnf_z_score"]),
                mnf_pred_leak=bool(rec["mnf_pred_leak"]),
                mnf_est_leak_volume_l_day=float(rec["mnf_est_leak_volume_l_day"]),
                pravah_pred_leak=bool(rec["pravah_pred_leak"]),
                pravah_confidence=float(rec["pravah_confidence"]),
                pravah_cusum_peak=float(rec["pravah_cusum_peak"]),
                pravah_excess_flow_lps=float(rec["pravah_excess_flow_lps"]),
                top1_area_id=str(rec["pravah_top1_area_id"]),
                top2_area_id=str(rec["pravah_top2_area_id"]),
                top1_pipe_id=str(rec["pravah_top1_pipe_id"]),
                top2_pipe_id=str(rec["pravah_top2_pipe_id"]),
                top1_cosine=float(rec["pravah_top1_cosine"]),
                est_leak_rate_lph=float(rec["pravah_est_leak_rate_lph"]),
                est_leak_volume_l_day=float(rec["pravah_est_leak_volume_l_day"]),
                est_nrw_percent=float(rec["pravah_est_nrw_percent"]),
                ranked_areas_json=json.dumps(loc.get("ranked_areas", [])),
                ranked_pipes_json=json.dumps(loc.get("ranked_pipes", [])),
                sensor_pressure_drops_json=json.dumps(
                    loc.get("sensor_pressure_drops_m", wf.get("sensor_pressure_drops_m", {}))
                ),
                cycle_summary_json=json.dumps(wf.get("cycle_summary", {})),
            )
        )

    # 4. Seed telemetry_readings (all 5-min timesteps across unseen test cycle waveforms)
    telemetry_batch: list[TelemetryReading] = []
    for wf in bundle.get("test_cycle_waveforms", []):
        dma_id = wf["dma_id"]
        day_index = int(wf["day_index"])
        timestamps = wf["timestamps"]
        phases = wf["phases"]
        flows = wf["flow_inlet_lps"]
        inlet_ps = wf["inlet_pressure_m"]
        tail_ps = wf["tail_pressure_m"]
        baselines = wf["pravah_baseline_lps"]
        cusums = wf["cusum_trace"]
        for i in range(len(timestamps)):
            telemetry_batch.append(
                TelemetryReading(
                    dma_id=dma_id,
                    day_index=day_index,
                    timestamp=timestamps[i],
                    phase=phases[i],
                    flow_inlet_lps=float(flows[i]),
                    inlet_pressure_m=float(inlet_ps[i]),
                    tail_pressure_m=float(tail_ps[i]),
                    pravah_baseline_lps=(
                        float(baselines[i]) if baselines[i] is not None else None
                    ),
                    cusum_value=float(cusums[i]) if cusums[i] is not None else None,
                    source="wntr_simulation",
                )
            )
    db.add_all(telemetry_batch)

    # 5. Seed inspection_queue (Bonus 1 ranked dispatch list)
    for item in bundle.get("ranked_inspection_list", []):
        latlon = item.get("top1_pipe_latlon", [18.5204, 73.8567])
        db.add(
            InspectionQueueItem(
                rank=int(item["rank"]),
                dma_id=item["dma_id"],
                dma_name=item["dma_name"],
                day_index=int(item["day_index"]),
                priority_tier=item["priority_tier"],
                severity_score=float(item["severity_score"]),
                leak_confidence=float(item["leak_confidence"]),
                est_leak_volume_l_day=float(item["est_leak_volume_l_day"]),
                est_leak_rate_lph=float(item["est_leak_rate_lph"]),
                est_nrw_percent=float(item["est_nrw_percent"]),
                top1_suspect_area=item["top1_suspect_area"],
                top2_suspect_area=item["top2_suspect_area"],
                top1_area_cosine=float(item["top1_area_cosine"]),
                top2_area_cosine=float(item["top2_area_cosine"]),
                top1_suspect_pipe=item["top1_suspect_pipe"],
                top2_suspect_pipe=item["top2_suspect_pipe"],
                top1_lat=float(latlon[0]),
                top1_lon=float(latlon[1]),
                recommended_action=item["recommended_action"],
                status="PENDING_DISPATCH",
            )
        )

    # 6. Seed benchmark_runs
    comp = report["unseen_test_comparison_days_17_21"]
    mnf_c = comp["conventional_single_day_mnf"]
    prv_c = comp["pravah_engine"]
    ds_sum = report["dataset_summary"]
    db.add(
        BenchmarkRun(
            run_key="incursion_2027_sc3_latest",
            generated_at_utc=report["generated_at_utc"],
            simulator_source=str(ds_sum.get("source", "wntr_epanet_2_2_pdd")),
            sparse_sensor_ratio=float(ds_sum["sparse_sensor_ratio"]),
            strict_chronological_verified=bool(ds_sum["strict_chronological_verified"]),
            mnf_precision=float(mnf_c["detection_precision"]),
            mnf_recall=float(mnf_c["detection_recall"]),
            mnf_f1=float(mnf_c["f1_score"]),
            mnf_mae_l_day=float(mnf_c["water_loss_error"]["leak_events_mae_l_day"]),
            mnf_mape_pct=float(mnf_c["water_loss_error"]["leak_events_mape_pct"]),
            pravah_precision=float(prv_c["detection_precision"]),
            pravah_recall=float(prv_c["detection_recall"]),
            pravah_f1=float(prv_c["f1_score"]),
            pravah_area_top1=float(prv_c["localization"]["area_top1_accuracy"]),
            pravah_area_top2=float(prv_c["localization"]["area_top2_accuracy"]),
            pravah_pipe_top1=float(prv_c["localization"]["pipe_top1_accuracy"]),
            pravah_pipe_top2=float(prv_c["localization"]["pipe_top2_accuracy"]),
            pravah_mae_l_day=float(prv_c["water_loss_error"]["leak_events_mae_l_day"]),
            pravah_mape_pct=float(prv_c["water_loss_error"]["leak_events_mape_pct"]),
            dataset_summary_json=json.dumps(ds_sum),
            comparison_json=json.dumps(comp),
            feature_importances_json=json.dumps(report["xgboost_feature_importances"]),
            prv_recommendations_json=json.dumps(report["bonus_2_prv_pressure_advisor"]),
            noise_sensitivity_json=json.dumps(report["bonus_3_noise_dropout_sensitivity"]),
            network_geojson_json=json.dumps(bundle["network_geojson"]),
        )
    )

    db.commit()
    return get_table_counts(db)


def get_table_counts(db: Session) -> dict[str, int]:
    """Return row counts across all 6 normalized tables."""
    return {
        "dma_zones": int(db.scalar(select(func.count()).select_from(DmaZone)) or 0),
        "pipe_segments": int(db.scalar(select(func.count()).select_from(PipeSegment)) or 0),
        "telemetry_readings": int(
            db.scalar(select(func.count()).select_from(TelemetryReading)) or 0
        ),
        "leak_incidents": int(db.scalar(select(func.count()).select_from(LeakIncident)) or 0),
        "inspection_queue": int(
            db.scalar(select(func.count()).select_from(InspectionQueueItem)) or 0
        ),
        "benchmark_runs": int(db.scalar(select(func.count()).select_from(BenchmarkRun)) or 0),
    }


if __name__ == "__main__":
    init_db()
    with SessionLocal() as session:
        counts = seed_database(session, force=True)
        print("PRAVAH database seeded:", counts)
