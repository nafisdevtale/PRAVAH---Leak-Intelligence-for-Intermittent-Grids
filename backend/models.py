"""Normalized 6-table SQLAlchemy 2.0 ORM schema for PRAVAH.

Tables:
  1. dma_zones          - District Metered Area configurations & FSM summaries
  2. pipe_segments      - Hydraulic & geospatial candidate pipe segments
  3. telemetry_readings - Time-series flow/pressure telemetry + 4-phase FSM tags
  4. leak_incidents     - Per-cycle MNF vs. PRAVAH detection & Top-2 localization records
  5. inspection_queue   - Bonus 1 ranked field-crew dispatch queue
  6. benchmark_runs     - SC-3 evaluation metrics, feature importances, PRV & stress tests
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class DmaZone(Base):
    __tablename__ = "dma_zones"

    dma_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    prv_id: Mapped[str] = mapped_column(String(64), nullable=False)
    prv_setpoint_m: Mapped[float] = mapped_column(Float, nullable=False)
    favad_n1: Mapped[float] = mapped_column(Float, nullable=False)
    num_households: Mapped[int] = mapped_column(Integer, nullable=False)
    nominal_start_min: Mapped[int] = mapped_column(Integer, nullable=False)
    nominal_duration_min: Mapped[int] = mapped_column(Integer, nullable=False)
    critical_tail_node_id: Mapped[str] = mapped_column(String(64), nullable=False)
    sensor_node_ids_json: Mapped[str] = mapped_column(Text, nullable=False)
    area_to_pipes_json: Mapped[str] = mapped_column(Text, nullable=False)
    cycles_detected: Mapped[int] = mapped_column(Integer, default=0)
    mean_pressurized_min: Mapped[float] = mapped_column(Float, default=0.0)
    mean_low_pressure_drain_min: Mapped[float] = mapped_column(Float, default=0.0)
    total_low_pressure_drain_min: Mapped[float] = mapped_column(Float, default=0.0)

    pipes: Mapped[list[PipeSegment]] = relationship(back_populates="dma_zone")


class PipeSegment(Base):
    __tablename__ = "pipe_segments"

    pipe_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    dma_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("dma_zones.dma_id"), index=True, nullable=False
    )
    area_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    start_node: Mapped[str] = mapped_column(String(64), nullable=False)
    end_node: Mapped[str] = mapped_column(String(64), nullable=False)
    length_m: Mapped[float] = mapped_column(Float, nullable=False)
    diameter_mm: Mapped[float] = mapped_column(Float, nullable=False)
    roughness: Mapped[float] = mapped_column(Float, nullable=False)
    material: Mapped[str] = mapped_column(String(32), nullable=False)
    favad_n1: Mapped[float] = mapped_column(Float, nullable=False)
    start_lat: Mapped[float] = mapped_column(Float, nullable=False)
    start_lon: Mapped[float] = mapped_column(Float, nullable=False)
    end_lat: Mapped[float] = mapped_column(Float, nullable=False)
    end_lon: Mapped[float] = mapped_column(Float, nullable=False)
    midpoint_lat: Mapped[float] = mapped_column(Float, nullable=False)
    midpoint_lon: Mapped[float] = mapped_column(Float, nullable=False)
    geometry_json: Mapped[str] = mapped_column(Text, nullable=False)

    dma_zone: Mapped[DmaZone] = relationship(back_populates="pipes")


class TelemetryReading(Base):
    __tablename__ = "telemetry_readings"
    __table_args__ = (
        Index("ix_telemetry_dma_day_ts", "dma_id", "day_index", "timestamp"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dma_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("dma_zones.dma_id"), index=True, nullable=False
    )
    day_index: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    timestamp: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    phase: Mapped[str] = mapped_column(String(32), nullable=False)
    flow_inlet_lps: Mapped[float] = mapped_column(Float, nullable=False)
    inlet_pressure_m: Mapped[float] = mapped_column(Float, nullable=False)
    tail_pressure_m: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_baseline_lps: Mapped[float | None] = mapped_column(Float, nullable=True)
    cusum_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    node_pressures_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(String(32), default="wntr_simulation", nullable=False)
    device_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class LeakIncident(Base):
    __tablename__ = "leak_incidents"
    __table_args__ = (
        Index("ix_leak_incidents_dma_day", "dma_id", "day_index", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dma_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("dma_zones.dma_id"), index=True, nullable=False
    )
    day_index: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    has_leak: Mapped[bool] = mapped_column(Boolean, nullable=False)
    leak_severity: Mapped[str] = mapped_column(String(32), nullable=False)
    depletion_factor: Mapped[float] = mapped_column(Float, default=1.0)
    drift_open_min: Mapped[int] = mapped_column(Integer, default=0)
    true_area_id: Mapped[str] = mapped_column(String(64), default="")
    true_pipe_id: Mapped[str] = mapped_column(String(64), default="")
    true_leak_rate_lph: Mapped[float] = mapped_column(Float, default=0.0)
    true_leak_volume_l_day: Mapped[float] = mapped_column(Float, default=0.0)
    mnf_lps: Mapped[float] = mapped_column(Float, default=0.0)
    mnf_z_score: Mapped[float] = mapped_column(Float, default=0.0)
    mnf_pred_leak: Mapped[bool] = mapped_column(Boolean, default=False)
    mnf_est_leak_volume_l_day: Mapped[float] = mapped_column(Float, default=0.0)
    pravah_pred_leak: Mapped[bool] = mapped_column(Boolean, default=False)
    pravah_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    pravah_cusum_peak: Mapped[float] = mapped_column(Float, default=0.0)
    pravah_excess_flow_lps: Mapped[float] = mapped_column(Float, default=0.0)
    top1_area_id: Mapped[str] = mapped_column(String(64), default="")
    top2_area_id: Mapped[str] = mapped_column(String(64), default="")
    top1_pipe_id: Mapped[str] = mapped_column(String(64), default="")
    top2_pipe_id: Mapped[str] = mapped_column(String(64), default="")
    top1_cosine: Mapped[float] = mapped_column(Float, default=0.0)
    est_leak_rate_lph: Mapped[float] = mapped_column(Float, default=0.0)
    est_leak_volume_l_day: Mapped[float] = mapped_column(Float, default=0.0)
    est_nrw_percent: Mapped[float] = mapped_column(Float, default=0.0)
    ranked_areas_json: Mapped[str] = mapped_column(Text, default="[]")
    ranked_pipes_json: Mapped[str] = mapped_column(Text, default="[]")
    sensor_pressure_drops_json: Mapped[str] = mapped_column(Text, default="{}")
    cycle_summary_json: Mapped[str] = mapped_column(Text, default="{}")


class InspectionQueueItem(Base):
    __tablename__ = "inspection_queue"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    rank: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    dma_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("dma_zones.dma_id"), index=True, nullable=False
    )
    dma_name: Mapped[str] = mapped_column(String(120), nullable=False)
    day_index: Mapped[int] = mapped_column(Integer, nullable=False)
    priority_tier: Mapped[str] = mapped_column(String(32), nullable=False)
    severity_score: Mapped[float] = mapped_column(Float, nullable=False)
    leak_confidence: Mapped[float] = mapped_column(Float, nullable=False)
    est_leak_volume_l_day: Mapped[float] = mapped_column(Float, nullable=False)
    est_leak_rate_lph: Mapped[float] = mapped_column(Float, nullable=False)
    est_nrw_percent: Mapped[float] = mapped_column(Float, nullable=False)
    top1_suspect_area: Mapped[str] = mapped_column(String(64), nullable=False)
    top2_suspect_area: Mapped[str] = mapped_column(String(64), nullable=False)
    top1_area_cosine: Mapped[float] = mapped_column(Float, nullable=False)
    top2_area_cosine: Mapped[float] = mapped_column(Float, nullable=False)
    top1_suspect_pipe: Mapped[str] = mapped_column(String(64), nullable=False)
    top2_suspect_pipe: Mapped[str] = mapped_column(String(64), nullable=False)
    top1_lat: Mapped[float] = mapped_column(Float, nullable=False)
    top1_lon: Mapped[float] = mapped_column(Float, nullable=False)
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="PENDING_DISPATCH", nullable=False)


class BenchmarkRun(Base):
    __tablename__ = "benchmark_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    generated_at_utc: Mapped[str] = mapped_column(String(64), nullable=False)
    simulator_source: Mapped[str] = mapped_column(String(64), nullable=False)
    sparse_sensor_ratio: Mapped[float] = mapped_column(Float, nullable=False)
    strict_chronological_verified: Mapped[bool] = mapped_column(Boolean, nullable=False)
    mnf_precision: Mapped[float] = mapped_column(Float, nullable=False)
    mnf_recall: Mapped[float] = mapped_column(Float, nullable=False)
    mnf_f1: Mapped[float] = mapped_column(Float, nullable=False)
    mnf_mae_l_day: Mapped[float] = mapped_column(Float, nullable=False)
    mnf_mape_pct: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_precision: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_recall: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_f1: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_area_top1: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_area_top2: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_pipe_top1: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_pipe_top2: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_mae_l_day: Mapped[float] = mapped_column(Float, nullable=False)
    pravah_mape_pct: Mapped[float] = mapped_column(Float, nullable=False)
    dataset_summary_json: Mapped[str] = mapped_column(Text, nullable=False)
    comparison_json: Mapped[str] = mapped_column(Text, nullable=False)
    feature_importances_json: Mapped[str] = mapped_column(Text, nullable=False)
    prv_recommendations_json: Mapped[str] = mapped_column(Text, nullable=False)
    noise_sensitivity_json: Mapped[str] = mapped_column(Text, nullable=False)
    network_geojson_json: Mapped[str] = mapped_column(Text, nullable=False)
