"""FastAPI REST & WebSocket backend for PRAVAH — Leak Intelligence for Intermittent Grids.

Provides:
  - Automatic 6-table SQLAlchemy 2.0 schema creation & idempotent seeding on startup
  - REST endpoints for overview KPIs, geospatial topology, cycle telemetry + 4-phase FSM,
    ranked inspection queue, FAVAD PRV advisor + live what-if simulation, noise/dropout
    stress matrix, and unified live telemetry ingestion (SCADA / optional ESP32 HIL)
  - WebSocket endpoint (`WS /ws/live/{dma_id}`) for step-by-step supply-cycle replay
"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import json
import os
import threading
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import asc, select
from sqlalchemy.orm import Session

from backend.database import SessionLocal, engine, get_db, init_db
from backend.models import (
    BenchmarkRun,
    DmaZone,
    InspectionQueueItem,
    LeakIncident,
    PipeSegment,
    TelemetryReading,
)
from backend.seed import get_table_counts, seed_database


_seed_lock = threading.Lock()
_seeded_engine_ids: set[int] = set()


def ensure_seeded() -> None:
    """Create tables and seed idempotently once per active DB engine (serverless-safe)."""
    active_engine = engine
    eng_id = id(active_engine)
    if eng_id in _seeded_engine_ids:
        return
    with _seed_lock:
        if eng_id in _seeded_engine_ids:
            return
        init_db(active_engine)
        with SessionLocal() as db:
            seed_database(db, force=False)
        _seeded_engine_ids.add(eng_id)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize 6 relational tables and seed from real WNTR artifacts if empty."""
    ensure_seeded()
    yield


app = FastAPI(
    title="PRAVAH — Leak Intelligence for Intermittent Grids API",
    version="2.0.0",
    description=(
        "Hydraulic leak detection, sparse-sensor localization, FAVAD pressure management, "
        "and real-time telemetry ingestion API for INCURSION 2027 (SC-3)."
    ),
    lifespan=lifespan,
)


@app.middleware("http")
async def lazy_seed_middleware(request: Request, call_next):
    """Guarantee DB tables are created & seeded on serverless cold starts even without lifespan."""
    if request.url.path.startswith("/api/"):
        ensure_seeded()
    return await call_next(request)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Pydantic Request / Response Schemas
# ---------------------------------------------------------------------------


class PrvSimulateRequest(BaseModel):
    dma_id: str = Field(..., examples=["DMA-1"])
    target_prv_setpoint_m: float = Field(..., ge=10.0, le=50.0, examples=[24.5])
    min_service_pressure_m: float = Field(default=12.0, ge=5.0, le=25.0)


class TelemetryIngestRequest(BaseModel):
    device_id: str = Field(default="scada-gateway-01", max_length=64)
    dma_id: str = Field(..., examples=["DMA-1"])
    timestamp: str = Field(..., examples=["2027-01-22T06:15:00Z"])
    flow_inlet_lps: float = Field(..., ge=0.0, le=500.0)
    node_pressures_m: dict[str, float] = Field(default_factory=dict)
    valve_state: str = Field(default="OPEN", max_length=24)
    source: str = Field(default="scada_api", max_length=32)
    day_index: int = Field(default=22, ge=1, le=3650)


# ---------------------------------------------------------------------------
# Helper queries
# ---------------------------------------------------------------------------


def _latest_benchmark(db: Session) -> BenchmarkRun:
    run = db.scalar(select(BenchmarkRun).order_by(BenchmarkRun.id.desc()))
    if run is None:
        raise HTTPException(status_code=503, detail="Benchmark artifacts have not been seeded.")
    return run


def _get_dma_or_404(db: Session, dma_id: str) -> DmaZone:
    zone = db.get(DmaZone, dma_id)
    if zone is None:
        raise HTTPException(status_code=404, detail=f"Unknown DMA zone: {dma_id}")
    return zone


# ---------------------------------------------------------------------------
# REST Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/v1/health")
def get_health(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Return DB dialect, seeded row counts across all 6 tables, and model status."""
    counts = get_table_counts(db)
    run = db.scalar(select(BenchmarkRun).order_by(BenchmarkRun.id.desc()))
    dialect = engine.dialect.name
    is_pg = "postgres" in dialect
    db_file = None if is_pg else str(engine.url.database)
    return {
        "status": "ok",
        "service": "pravah-api",
        "runtime_env": "vercel" if os.getenv("VERCEL") else "local",
        "db_dialect": dialect,
        "database_mode": (
            "postgresql"
            if is_pg
            else ("sqlite_vercel_tmp" if db_file and "/tmp/" in db_file else "sqlite_local")
        ),
        "sqlite_path": db_file,
        "table_counts": counts,
        "tables_verified": len(counts) == 6 and all(v > 0 for v in counts.values()),
        "model_status": {
            "engine": "PRAVAH (4-Phase FSM + Tank-Fill Decomposition + CUSUM + XGBoost)",
            "chronological_verified": bool(run.strict_chronological_verified) if run else False,
            "generated_at_utc": run.generated_at_utc if run else None,
            "test_precision": run.pravah_precision if run else None,
            "test_recall": run.pravah_recall if run else None,
        },
    }


@app.get("/api/v1/overview")
def get_overview(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Return headline KPIs, MNF vs. PRAVAH comparison, DMA summaries, and split audit."""
    run = _latest_benchmark(db)
    zones = db.scalars(select(DmaZone).order_by(asc(DmaZone.dma_id))).all()
    incidents = db.scalars(
        select(LeakIncident).order_by(asc(LeakIncident.day_index), asc(LeakIncident.dma_id))
    ).all()
    prv_recs = json.loads(run.prv_recommendations_json)

    total_est_loss_l_day = sum(
        float(inc.est_leak_volume_l_day) for inc in incidents if inc.pravah_pred_leak
    )
    total_prv_saved_l_day = sum(float(r["estimated_water_saved_l_day"]) for r in prv_recs)
    total_prv_saved_m3_mo = sum(float(r["estimated_water_saved_m3_month"]) for r in prv_recs)

    return {
        "project": "PRAVAH — Leak Intelligence for Intermittent Grids",
        "generated_at_utc": run.generated_at_utc,
        "dataset_summary": json.loads(run.dataset_summary_json),
        "headline_kpis": {
            "pravah_precision": run.pravah_precision,
            "pravah_recall": run.pravah_recall,
            "pravah_f1": run.pravah_f1,
            "mnf_precision": run.mnf_precision,
            "mnf_recall": run.mnf_recall,
            "mnf_f1": run.mnf_f1,
            "area_top1_accuracy": run.pravah_area_top1,
            "area_top2_accuracy": run.pravah_area_top2,
            "pipe_top1_accuracy": run.pravah_pipe_top1,
            "pipe_top2_accuracy": run.pravah_pipe_top2,
            "pravah_mae_l_day": run.pravah_mae_l_day,
            "pravah_mape_pct": run.pravah_mape_pct,
            "mnf_mae_l_day": run.mnf_mae_l_day,
            "mnf_mape_pct": run.mnf_mape_pct,
            "detected_test_leaks": sum(1 for inc in incidents if inc.pravah_pred_leak),
            "mnf_false_positives": sum(
                1 for inc in incidents if inc.mnf_pred_leak and not inc.has_leak
            ),
            "pravah_false_positives": sum(
                1 for inc in incidents if inc.pravah_pred_leak and not inc.has_leak
            ),
            "total_detected_loss_l_day": round(total_est_loss_l_day, 2),
            "total_prv_water_saved_l_day": round(total_prv_saved_l_day, 2),
            "total_prv_water_saved_m3_month": round(total_prv_saved_m3_mo, 2),
        },
        "benchmark_comparison": json.loads(run.comparison_json),
        "xgboost_feature_importances": json.loads(run.feature_importances_json),
        "dma_zones": [
            {
                "dma_id": z.dma_id,
                "name": z.name,
                "prv_id": z.prv_id,
                "prv_setpoint_m": z.prv_setpoint_m,
                "favad_n1": z.favad_n1,
                "num_households": z.num_households,
                "nominal_start_min": z.nominal_start_min,
                "nominal_duration_min": z.nominal_duration_min,
                "critical_tail_node_id": z.critical_tail_node_id,
                "sensor_node_ids": json.loads(z.sensor_node_ids_json),
                "area_to_pipes": json.loads(z.area_to_pipes_json),
                "cycles_detected": z.cycles_detected,
                "mean_pressurized_min": z.mean_pressurized_min,
                "mean_low_pressure_drain_min": z.mean_low_pressure_drain_min,
                "total_low_pressure_drain_min": z.total_low_pressure_drain_min,
            }
            for z in zones
        ],
        "test_cycles": [
            {
                "day_index": inc.day_index,
                "dma_id": inc.dma_id,
                "has_leak": inc.has_leak,
                "leak_severity": inc.leak_severity,
                "depletion_factor": inc.depletion_factor,
                "drift_open_min": inc.drift_open_min,
                "true_area_id": inc.true_area_id,
                "true_pipe_id": inc.true_pipe_id,
                "true_leak_volume_l_day": inc.true_leak_volume_l_day,
                "mnf_lps": inc.mnf_lps,
                "mnf_z_score": inc.mnf_z_score,
                "mnf_pred_leak": inc.mnf_pred_leak,
                "mnf_est_leak_volume_l_day": inc.mnf_est_leak_volume_l_day,
                "pravah_pred_leak": inc.pravah_pred_leak,
                "pravah_confidence": inc.pravah_confidence,
                "pravah_cusum_peak": inc.pravah_cusum_peak,
                "pravah_excess_flow_lps": inc.pravah_excess_flow_lps,
                "pravah_top1_area_id": inc.top1_area_id,
                "pravah_top2_area_id": inc.top2_area_id,
                "pravah_top1_pipe_id": inc.top1_pipe_id,
                "pravah_top2_pipe_id": inc.top2_pipe_id,
                "pravah_top1_cosine": inc.top1_cosine,
                "pravah_est_leak_rate_lph": inc.est_leak_rate_lph,
                "pravah_est_leak_volume_l_day": inc.est_leak_volume_l_day,
                "pravah_est_nrw_percent": inc.est_nrw_percent,
            }
            for inc in incidents
        ],
    }


@app.get("/api/v1/topology")
def get_topology(
    dma_id: str | None = Query(default=None),
    day_index: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Return geospatial network topology (nodes, sparse sensors, pipes) and localized overlays."""
    run = _latest_benchmark(db)
    geojson = json.loads(run.network_geojson_json)
    pipes_stmt = select(PipeSegment).order_by(asc(PipeSegment.pipe_id))
    if dma_id:
        _get_dma_or_404(db, dma_id)
        pipes_stmt = pipes_stmt.where(PipeSegment.dma_id == dma_id)
    pipe_rows = db.scalars(pipes_stmt).all()

    inc_stmt = select(LeakIncident).order_by(asc(LeakIncident.day_index), asc(LeakIncident.dma_id))
    if dma_id:
        inc_stmt = inc_stmt.where(LeakIncident.dma_id == dma_id)
    if day_index is not None:
        inc_stmt = inc_stmt.where(LeakIncident.day_index == day_index)
    incidents = db.scalars(inc_stmt).all()

    features = geojson["features"]
    if dma_id:
        features = [f for f in features if f["properties"].get("dma_id") == dma_id]

    return {
        "network_geojson": {"type": "FeatureCollection", "features": features},
        "pipe_count": len(pipe_rows),
        "overlays": [
            {
                "dma_id": inc.dma_id,
                "day_index": inc.day_index,
                "has_leak": inc.has_leak,
                "mnf_pred_leak": inc.mnf_pred_leak,
                "pravah_pred_leak": inc.pravah_pred_leak,
                "pravah_confidence": inc.pravah_confidence,
                "top1_area_id": inc.top1_area_id,
                "top2_area_id": inc.top2_area_id,
                "top1_pipe_id": inc.top1_pipe_id,
                "top2_pipe_id": inc.top2_pipe_id,
                "top1_cosine": inc.top1_cosine,
                "est_leak_volume_l_day": inc.est_leak_volume_l_day,
                "ranked_areas": json.loads(inc.ranked_areas_json),
                "ranked_pipes": json.loads(inc.ranked_pipes_json),
                "sensor_pressure_drops_m": json.loads(inc.sensor_pressure_drops_json),
            }
            for inc in incidents
        ],
    }


@app.get("/api/v1/cycles/{dma_id}")
def get_dma_cycles(
    dma_id: str,
    day_index: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Return telemetry time series with 4-phase FSM tags, MNF flags, and PRAVAH residuals."""
    zone = _get_dma_or_404(db, dma_id)
    incidents = db.scalars(
        select(LeakIncident)
        .where(LeakIncident.dma_id == dma_id)
        .order_by(asc(LeakIncident.day_index))
    ).all()
    if not incidents:
        raise HTTPException(status_code=404, detail=f"No test cycles stored for {dma_id}")

    available_days = [inc.day_index for inc in incidents]
    selected_day = day_index if day_index is not None else available_days[0]
    incident = next((inc for inc in incidents if inc.day_index == selected_day), None)
    if incident is None:
        raise HTTPException(
            status_code=404,
            detail=f"Day {selected_day} not available for {dma_id}. Available: {available_days}",
        )

    readings = db.scalars(
        select(TelemetryReading)
        .where(
            TelemetryReading.dma_id == dma_id,
            TelemetryReading.day_index == selected_day,
            TelemetryReading.source == "wntr_simulation",
        )
        .order_by(asc(TelemetryReading.timestamp))
    ).all()

    return {
        "dma_id": zone.dma_id,
        "dma_name": zone.name,
        "available_days": available_days,
        "selected_day": selected_day,
        "incident": {
            "day_index": incident.day_index,
            "has_leak": incident.has_leak,
            "leak_severity": incident.leak_severity,
            "depletion_factor": incident.depletion_factor,
            "drift_open_min": incident.drift_open_min,
            "true_area_id": incident.true_area_id,
            "true_pipe_id": incident.true_pipe_id,
            "true_leak_volume_l_day": incident.true_leak_volume_l_day,
            "mnf_lps": incident.mnf_lps,
            "mnf_z_score": incident.mnf_z_score,
            "mnf_pred_leak": incident.mnf_pred_leak,
            "mnf_est_leak_volume_l_day": incident.mnf_est_leak_volume_l_day,
            "pravah_pred_leak": incident.pravah_pred_leak,
            "pravah_confidence": incident.pravah_confidence,
            "pravah_cusum_peak": incident.pravah_cusum_peak,
            "pravah_excess_flow_lps": incident.pravah_excess_flow_lps,
            "top1_area_id": incident.top1_area_id,
            "top2_area_id": incident.top2_area_id,
            "top1_pipe_id": incident.top1_pipe_id,
            "top2_pipe_id": incident.top2_pipe_id,
            "top1_cosine": incident.top1_cosine,
            "est_leak_rate_lph": incident.est_leak_rate_lph,
            "est_leak_volume_l_day": incident.est_leak_volume_l_day,
            "est_nrw_percent": incident.est_nrw_percent,
            "ranked_areas": json.loads(incident.ranked_areas_json),
            "ranked_pipes": json.loads(incident.ranked_pipes_json),
            "sensor_pressure_drops_m": json.loads(incident.sensor_pressure_drops_json),
            "cycle_summary": json.loads(incident.cycle_summary_json),
        },
        "series": [
            {
                "timestamp": r.timestamp,
                "phase": r.phase,
                "flow_inlet_lps": r.flow_inlet_lps,
                "inlet_pressure_m": r.inlet_pressure_m,
                "tail_pressure_m": r.tail_pressure_m,
                "pravah_baseline_lps": r.pravah_baseline_lps,
                "flow_residual_lps": (
                    round(r.flow_inlet_lps - r.pravah_baseline_lps, 3)
                    if r.pravah_baseline_lps is not None
                    else None
                ),
                "cusum_value": r.cusum_value,
            }
            for r in readings
        ],
    }


@app.get("/api/v1/inspection-queue")
def get_inspection_queue(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Return Bonus 1 ranked field-crew dispatch queue."""
    items = db.scalars(
        select(InspectionQueueItem).order_by(asc(InspectionQueueItem.rank))
    ).all()
    return {
        "count": len(items),
        "total_estimated_loss_l_day": round(
            sum(float(i.est_leak_volume_l_day) for i in items), 2
        ),
        "items": [
            {
                "rank": i.rank,
                "dma_id": i.dma_id,
                "dma_name": i.dma_name,
                "day_index": i.day_index,
                "priority_tier": i.priority_tier,
                "severity_score": i.severity_score,
                "leak_confidence": i.leak_confidence,
                "est_leak_volume_l_day": i.est_leak_volume_l_day,
                "est_leak_rate_lph": i.est_leak_rate_lph,
                "est_nrw_percent": i.est_nrw_percent,
                "top1_suspect_area": i.top1_suspect_area,
                "top2_suspect_area": i.top2_suspect_area,
                "top1_area_cosine": i.top1_area_cosine,
                "top2_area_cosine": i.top2_area_cosine,
                "top1_suspect_pipe": i.top1_suspect_pipe,
                "top2_suspect_pipe": i.top2_suspect_pipe,
                "top1_pipe_latlon": [i.top1_lat, i.top1_lon],
                "recommended_action": i.recommended_action,
                "status": i.status,
            }
            for i in items
        ],
    }


@app.get("/api/v1/prv-advisor")
def get_prv_advisor(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Return Bonus 2 FAVAD pressure-management recommendations per DMA."""
    run = _latest_benchmark(db)
    recs = json.loads(run.prv_recommendations_json)
    return {
        "min_service_pressure_constraint_m": 12.0,
        "total_water_saved_l_day": round(
            sum(float(r["estimated_water_saved_l_day"]) for r in recs), 2
        ),
        "total_water_saved_m3_month": round(
            sum(float(r["estimated_water_saved_m3_month"]) for r in recs), 2
        ),
        "recommendations": recs,
    }


@app.post("/api/v1/prv-advisor/simulate")
def simulate_prv_setpoint(
    payload: PrvSimulateRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Compute live FAVAD leak-cut % and projected tail pressure for any user PRV setpoint."""
    run = _latest_benchmark(db)
    recs = json.loads(run.prv_recommendations_json)
    rec = next((r for r in recs if r["dma_id"] == payload.dma_id), None)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"No PRV baseline for DMA: {payload.dma_id}")

    current_sp = float(rec["current_prv_setpoint_m"])
    obs_min_tail = float(rec["observed_min_tail_pressure_m"])
    obs_inlet_p = float(rec["observed_mean_inlet_pressure_m"])
    n1 = float(rec["favad_n1"])
    baseline_loss_l_day = float(rec["baseline_est_leak_l_day"])

    delta_p = current_sp - float(payload.target_prv_setpoint_m)
    projected_min_tail = round(obs_min_tail - delta_p, 2)

    # Recover exact mean zone interior pressure from benchmark FAVAD calibration so
    # optimal PRV setpoint matches benchmarks/train_and_evaluate.py output to the liter.
    rec_frac = min(0.95, max(0.0, float(rec["favad_leak_reduction_pct"]) / 100.0))
    rec_ratio = (1.0 - rec_frac) ** (1.0 / n1) if rec_frac > 1e-6 else 1.0
    rec_dp = float(rec["pressure_reduction_m"])
    if rec_dp > 0.05 and (1.0 - rec_ratio) > 1e-4:
        baseline_zone_p = rec_dp / (1.0 - rec_ratio)
    else:
        baseline_zone_p = max(12.0, 0.5 * (obs_inlet_p + obs_min_tail))

    projected_zone_p = max(1.0, baseline_zone_p - delta_p)
    pressure_ratio = projected_zone_p / max(baseline_zone_p, 1.0)
    leak_change_frac = 1.0 - (pressure_ratio ** n1)
    leak_cut_pct = round(100.0 * leak_change_frac, 2)
    saved_l_day = round(baseline_loss_l_day * leak_change_frac, 2)
    saved_m3_month = round((saved_l_day * 30.0) / 1000.0, 2)

    is_safe = projected_min_tail >= payload.min_service_pressure_m
    if not is_safe:
        safety_status = "UNSAFE_TAIL_PRESSURE_VIOLATION"
        warning = (
            f"Projected tail pressure ({projected_min_tail:.2f} m) falls below "
            f"minimum service standard ({payload.min_service_pressure_m:.1f} m)."
        )
    elif projected_min_tail < payload.min_service_pressure_m + 1.5:
        safety_status = "SAFE_TIGHT_MARGIN"
        warning = (
            f"Tail pressure ({projected_min_tail:.2f} m) meets 12 m floor "
            "but leaves < 1.5 m peak-demand safety buffer."
        )
    else:
        safety_status = "SAFE_OPTIMAL"
        warning = None

    return {
        "dma_id": payload.dma_id,
        "dma_name": rec["dma_name"],
        "prv_id": rec["prv_id"],
        "favad_n1": n1,
        "current_prv_setpoint_m": current_sp,
        "target_prv_setpoint_m": round(float(payload.target_prv_setpoint_m), 2),
        "pressure_reduction_m": round(delta_p, 2),
        "observed_min_tail_pressure_m": obs_min_tail,
        "projected_min_tail_pressure_m": projected_min_tail,
        "min_service_pressure_constraint_m": payload.min_service_pressure_m,
        "constraint_satisfied": is_safe,
        "safety_status": safety_status,
        "warning": warning,
        "favad_leak_reduction_pct": leak_cut_pct,
        "estimated_water_saved_l_day": saved_l_day,
        "estimated_water_saved_m3_month": saved_m3_month,
    }


@app.get("/api/v1/sensitivity")
def get_sensitivity_matrix(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Return Bonus 3 noise and missing-data sensitivity evaluation matrix."""
    run = _latest_benchmark(db)
    return json.loads(run.noise_sensitivity_json)


@app.post("/api/v1/telemetry")
def ingest_telemetry(
    payload: TelemetryIngestRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Unified telemetry ingestion contract for municipal SCADA or optional ESP32 HIL manifold.

    Persists the packet into `telemetry_readings`, runs real-time 4-phase classification,
    and checks inlet flow against the DMA's historical pressurized baseline.
    """
    zone = _get_dma_or_404(db, payload.dma_id)
    inlet_key = f"{zone.dma_id.replace('-', '')}_INLET"
    tail_key = zone.critical_tail_node_id

    if inlet_key in payload.node_pressures_m:
        inlet_p = float(payload.node_pressures_m[inlet_key])
    elif payload.node_pressures_m:
        inlet_p = float(max(payload.node_pressures_m.values()))
    else:
        inlet_p = zone.prv_setpoint_m if payload.valve_state.upper() == "OPEN" else 0.0

    if tail_key in payload.node_pressures_m:
        tail_p = float(payload.node_pressures_m[tail_key])
    elif payload.node_pressures_m:
        tail_p = float(min(payload.node_pressures_m.values()))
    else:
        tail_p = max(0.0, inlet_p - 6.0)

    # Real-time 4-phase hydraulic state determination
    p_nom = float(zone.prv_setpoint_m)
    if payload.valve_state.upper() == "CLOSED" or (
        payload.flow_inlet_lps < 0.8 and inlet_p < 2.0
    ):
        phase = "OFF_EMPTY"
    elif inlet_p >= 0.78 * p_nom:
        # Very high initial flow spike relative to steady pressurized mean signals FILLING_SURGE
        phase = "FILLING_SURGE" if payload.flow_inlet_lps > 22.0 else "PRESSURIZED"
    elif payload.flow_inlet_lps >= 8.0:
        phase = "FILLING_SURGE"
    else:
        phase = "DRAINING"

    # Compute live baseline reference from stored clean pressurized telemetry for this DMA
    clean_baselines = db.scalars(
        select(TelemetryReading.pravah_baseline_lps).where(
            TelemetryReading.dma_id == zone.dma_id,
            TelemetryReading.phase == "PRESSURIZED",
            TelemetryReading.pravah_baseline_lps.is_not(None),
        )
    ).all()
    ref_baseline = (
        float(sum(clean_baselines) / len(clean_baselines))
        if clean_baselines
        else 11.5
    )

    residual_lps = (
        round(payload.flow_inlet_lps - ref_baseline, 3)
        if phase == "PRESSURIZED"
        else 0.0
    )
    anomaly_flag = bool(phase == "PRESSURIZED" and residual_lps >= 2.0)

    reading = TelemetryReading(
        dma_id=zone.dma_id,
        day_index=payload.day_index,
        timestamp=payload.timestamp,
        phase=phase,
        flow_inlet_lps=payload.flow_inlet_lps,
        inlet_pressure_m=inlet_p,
        tail_pressure_m=tail_p,
        pravah_baseline_lps=round(ref_baseline, 3) if phase == "PRESSURIZED" else None,
        cusum_value=round(max(0.0, residual_lps), 3) if phase == "PRESSURIZED" else None,
        node_pressures_json=json.dumps(payload.node_pressures_m),
        source=payload.source,
        device_id=payload.device_id,
    )
    db.add(reading)
    db.commit()
    db.refresh(reading)

    return {
        "status": "ingested",
        "reading_id": reading.id,
        "dma_id": zone.dma_id,
        "device_id": payload.device_id,
        "source": payload.source,
        "timestamp": payload.timestamp,
        "detected_phase": phase,
        "flow_inlet_lps": round(payload.flow_inlet_lps, 3),
        "inlet_pressure_m": round(inlet_p, 3),
        "tail_pressure_m": round(tail_p, 3),
        "reference_pressurized_baseline_lps": round(ref_baseline, 3),
        "estimated_residual_lps": residual_lps,
        "anomaly_flag": anomaly_flag,
    }


# ---------------------------------------------------------------------------
# WebSocket Live Supply-Cycle Replay
# ---------------------------------------------------------------------------


@app.websocket("/ws/live/{dma_id}")
async def websocket_live_replay(
    websocket: WebSocket,
    dma_id: str,
    day_index: int = Query(default=18),
    interval_ms: int = Query(default=200, ge=25, le=2000),
) -> None:
    """Stream one supply cycle step-by-step for real-time operator replay."""
    await websocket.accept()
    with SessionLocal() as db:
        zone = db.get(DmaZone, dma_id)
        if zone is None:
            await websocket.send_json({"error": f"Unknown DMA zone: {dma_id}"})
            await websocket.close(code=1008)
            return

        incident = db.scalar(
            select(LeakIncident).where(
                LeakIncident.dma_id == dma_id,
                LeakIncident.day_index == day_index,
            )
        )
        readings = db.scalars(
            select(TelemetryReading)
            .where(
                TelemetryReading.dma_id == dma_id,
                TelemetryReading.day_index == day_index,
                TelemetryReading.source == "wntr_simulation",
            )
            .order_by(asc(TelemetryReading.timestamp))
        ).all()

    if not readings:
        await websocket.send_json(
            {"error": f"No cycle telemetry found for {dma_id} day {day_index}"}
        )
        await websocket.close(code=1008)
        return

    try:
        total = len(readings)
        for idx, r in enumerate(readings):
            # Reveal PRAVAH detection once CUSUM crosses alarm threshold during PRESSURIZED phase
            live_pravah_alert = bool(
                incident
                and incident.pravah_pred_leak
                and r.cusum_value is not None
                and r.cusum_value >= 4.0
            )
            await websocket.send_json(
                {
                    "step": idx + 1,
                    "total_steps": total,
                    "dma_id": dma_id,
                    "day_index": day_index,
                    "timestamp": r.timestamp,
                    "phase": r.phase,
                    "flow_inlet_lps": r.flow_inlet_lps,
                    "inlet_pressure_m": r.inlet_pressure_m,
                    "tail_pressure_m": r.tail_pressure_m,
                    "pravah_baseline_lps": r.pravah_baseline_lps,
                    "cusum_value": r.cusum_value,
                    "pravah_alert_active": live_pravah_alert,
                    "mnf_pred_leak": bool(incident.mnf_pred_leak) if incident else False,
                    "top1_area_id": incident.top1_area_id if live_pravah_alert and incident else "",
                    "top2_area_id": incident.top2_area_id if live_pravah_alert and incident else "",
                }
            )
            await asyncio.sleep(interval_ms / 1000.0)
        await websocket.send_json({"event": "replay_complete", "total_steps": total})
    except WebSocketDisconnect:
        return
