"""Unified data adapter for PRAVAH intermittent water supply datasets.

Provides a single canonical schema (`IntermittentNetworkDataset`) capable of
ingesting either:
  1. Our built-in WNTR / EPANET 2.2 Pressure-Driven Demand (PDD) multi-DMA
     intermittent network simulator, or
  2. An organizer-provided SC-3 tabular dataset (CSV + metadata JSON), or
  3. An organizer-provided EPANET `.inp` hydraulic model.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
from pathlib import Path
from typing import Any

import networkx as nx
import numpy as np
import pandas as pd
import wntr


@dataclass(frozen=True)
class DMAZoneConfig:
    """Configuration and instrumentation metadata for a District Metered Area."""

    dma_id: str
    name: str
    inlet_pipe_id: str
    prv_id: str
    inlet_node_id: str
    reservoir_id: str
    node_ids: list[str]
    pipe_ids: list[str]
    sensor_node_ids: list[str]
    critical_tail_node_id: str
    area_to_pipes: dict[str, list[str]]
    nominal_start_min: int
    nominal_duration_min: int
    prv_setpoint_m: float
    min_service_pressure_m: float = 12.0
    favad_n1: float = 1.05
    num_households: int = 450


@dataclass(frozen=True)
class PipeSegmentInfo:
    """Hydraulic and spatial properties of a candidate pipe segment."""

    pipe_id: str
    dma_id: str
    area_id: str
    start_node: str
    end_node: str
    length_m: float
    diameter_m: float
    roughness: float
    material: str
    favad_n1: float
    start_xy: tuple[float, float]
    end_xy: tuple[float, float]
    midpoint_xy: tuple[float, float]
    start_latlon: tuple[float, float]
    end_latlon: tuple[float, float]
    midpoint_latlon: tuple[float, float]


@dataclass(frozen=True)
class NodeInfo:
    """Spatial, hydraulic, and sensor properties of a network node."""

    node_id: str
    dma_id: str
    node_type: str  # "junction", "inlet", "reservoir"
    elevation_m: float
    xy: tuple[float, float]
    latlon: tuple[float, float]
    is_pressure_sensor: bool
    is_inlet: bool
    is_critical_tail: bool
    base_demand_lps: float = 0.0


@dataclass
class SensitivityMatrix:
    """WNTR-derived nodal pressure-drop sensitivity matrix for one DMA.

    Attributes:
        dma_id: DMA identifier.
        sensor_node_ids: Ordered sparse pressure sensor node IDs (length S).
        candidate_pipe_ids: Ordered candidate pipe IDs (length P).
        pipe_to_area: Mapping from each candidate pipe ID to its hydraulic sub-area ID.
        matrix: Array of shape (P, S) where entry [p, s] is the positive pressure drop
            (meters of head) at sensor s under a unit leak perturbation on pipe p.
        unit_leak_flow_lps: Array of shape (P,) giving the exact simulated leak flow
            (L/s) produced during each perturbation run.
        reference_pressures_m: Baseline pressurized-state sensor pressures (length S).
    """

    dma_id: str
    sensor_node_ids: list[str]
    candidate_pipe_ids: list[str]
    pipe_to_area: dict[str, str]
    matrix: np.ndarray
    unit_leak_flow_lps: np.ndarray
    reference_pressures_m: np.ndarray

    def normalized_pipe_vectors(self) -> np.ndarray:
        """Return L2-normalized sensitivity vectors of shape (P, S)."""
        norms = np.linalg.norm(self.matrix, axis=1, keepdims=True)
        safe_norms = np.where(norms > 1e-12, norms, 1.0)
        return self.matrix / safe_norms

    def area_sensitivity_matrix(self) -> tuple[list[str], np.ndarray]:
        """Compute area-level mean pressure-drop signatures across constituent pipes."""
        area_ids = sorted(set(self.pipe_to_area.values()))
        area_rows: list[np.ndarray] = []
        for area_id in area_ids:
            indices = [
                i for i, pid in enumerate(self.candidate_pipe_ids)
                if self.pipe_to_area[pid] == area_id
            ]
            # Average per-unit-flow normalized signatures so large/small pipes weigh cleanly
            unit_scaled = self.matrix[indices] / np.maximum(
                self.unit_leak_flow_lps[indices, None], 1e-6
            )
            area_rows.append(np.mean(unit_scaled, axis=0))
        return area_ids, np.vstack(area_rows)


@dataclass
class IntermittentNetworkDataset:
    """Unified schema consumed by PRAVAH detection, localization, and benchmark modules."""

    timestamps: pd.DatetimeIndex
    dma_zones: dict[str, DMAZoneConfig]
    pipe_segments: dict[str, PipeSegmentInfo]
    node_metadata: dict[str, NodeInfo]
    supply_schedule: pd.DataFrame
    flow_inlet: pd.DataFrame
    node_pressures: pd.DataFrame
    ground_truth_leaks: pd.DataFrame
    true_leak_flow_lps: pd.DataFrame
    sensitivity_matrices: dict[str, SensitivityMatrix]
    metadata: dict[str, Any] = field(default_factory=dict)

    def get_split_bounds(self) -> dict[str, tuple[pd.Timestamp, pd.Timestamp]]:
        """Return strict chronological (start, end) timestamp bounds for train/val/test."""
        bounds: dict[str, tuple[pd.Timestamp, pd.Timestamp]] = {}
        day_start_map: dict[int, pd.Timestamp] = {}
        day_end_map: dict[int, pd.Timestamp] = {}

        base_date = self.timestamps[0].normalize()
        for day_idx in sorted(self.supply_schedule["day_index"].unique()):
            d_start = base_date + pd.Timedelta(days=int(day_idx) - 1)
            d_end = d_start + pd.Timedelta(days=1) - pd.Timedelta(seconds=1)
            mask = (self.timestamps >= d_start) & (self.timestamps <= d_end)
            ts_slice = self.timestamps[mask]
            if len(ts_slice) > 0:
                day_start_map[int(day_idx)] = ts_slice.min()
                day_end_map[int(day_idx)] = ts_slice.max()

        for split_name in ("train", "val", "test"):
            split_days = sorted(
                self.supply_schedule.loc[
                    self.supply_schedule["split"] == split_name, "day_index"
                ].unique()
            )
            if not split_days:
                raise ValueError(f"Split '{split_name}' has no days in supply_schedule.")
            bounds[split_name] = (
                day_start_map[int(split_days[0])],
                day_end_map[int(split_days[-1])],
            )

        if not (bounds["train"][1] < bounds["val"][0] and bounds["val"][1] < bounds["test"][0]):
            raise ValueError(f"Chronological split violation detected: {bounds}")
        return bounds

    def get_sparse_sensor_ratio(self) -> float:
        """Return fraction of demand junctions equipped with pressure loggers."""
        junctions = [n for n in self.node_metadata.values() if n.node_type == "junction"]
        if not junctions:
            return 0.0
        sensors = [n for n in junctions if n.is_pressure_sensor]
        return len(sensors) / len(junctions)

    def save(self, cache_dir: Path) -> None:
        """Persist dataset to disk in transparent JSON/CSV/NPZ format."""
        cache_dir = Path(cache_dir)
        cache_dir.mkdir(parents=True, exist_ok=True)

        self.flow_inlet.to_csv(cache_dir / "flow_inlet.csv", index_label="timestamp")
        self.node_pressures.to_csv(cache_dir / "node_pressures.csv", index_label="timestamp")
        self.true_leak_flow_lps.to_csv(
            cache_dir / "true_leak_flow_lps.csv", index_label="timestamp"
        )
        self.supply_schedule.to_csv(cache_dir / "supply_schedule.csv", index=False)
        self.ground_truth_leaks.to_csv(cache_dir / "ground_truth_leaks.csv", index=False)

        meta_payload = {
            "dma_zones": {k: asdict(v) for k, v in self.dma_zones.items()},
            "pipe_segments": {k: asdict(v) for k, v in self.pipe_segments.items()},
            "node_metadata": {k: asdict(v) for k, v in self.node_metadata.items()},
            "sensitivity_meta": {
                dma_id: {
                    "dma_id": sm.dma_id,
                    "sensor_node_ids": sm.sensor_node_ids,
                    "candidate_pipe_ids": sm.candidate_pipe_ids,
                    "pipe_to_area": sm.pipe_to_area,
                }
                for dma_id, sm in self.sensitivity_matrices.items()
            },
            "metadata": self.metadata,
        }
        (cache_dir / "network_meta.json").write_text(
            json.dumps(meta_payload, indent=2), encoding="utf-8"
        )

        npz_arrays: dict[str, np.ndarray] = {}
        for dma_id, sm in self.sensitivity_matrices.items():
            key_prefix = dma_id.replace("-", "_")
            npz_arrays[f"{key_prefix}__matrix"] = sm.matrix
            npz_arrays[f"{key_prefix}__unit_leak_flow_lps"] = sm.unit_leak_flow_lps
            npz_arrays[f"{key_prefix}__reference_pressures_m"] = sm.reference_pressures_m
        np.savez_compressed(cache_dir / "sensitivity_matrices.npz", **npz_arrays)

    @classmethod
    def load(cls, cache_dir: Path) -> IntermittentNetworkDataset:
        """Load dataset previously saved by `save()`."""
        cache_dir = Path(cache_dir)
        meta_payload = json.loads(
            (cache_dir / "network_meta.json").read_text(encoding="utf-8")
        )

        flow_inlet = pd.read_csv(
            cache_dir / "flow_inlet.csv", index_col="timestamp", parse_dates=True
        )
        node_pressures = pd.read_csv(
            cache_dir / "node_pressures.csv", index_col="timestamp", parse_dates=True
        )
        true_leak_flow_lps = pd.read_csv(
            cache_dir / "true_leak_flow_lps.csv", index_col="timestamp", parse_dates=True
        )
        supply_schedule = pd.read_csv(
            cache_dir / "supply_schedule.csv",
            parse_dates=["nominal_open_time", "actual_open_time", "actual_close_time"],
        )
        for str_col in ("leak_pipe_id", "leak_area_id", "leak_severity"):
            if str_col in supply_schedule.columns:
                supply_schedule[str_col] = supply_schedule[str_col].fillna("").astype(str)
        ground_truth_leaks = pd.read_csv(
            cache_dir / "ground_truth_leaks.csv",
            parse_dates=["start_time", "end_time"],
        )

        dma_zones = {
            k: DMAZoneConfig(**v) for k, v in meta_payload["dma_zones"].items()
        }
        pipe_segments = {
            k: PipeSegmentInfo(
                **{
                    **v,
                    "start_xy": tuple(v["start_xy"]),
                    "end_xy": tuple(v["end_xy"]),
                    "midpoint_xy": tuple(v["midpoint_xy"]),
                    "start_latlon": tuple(v["start_latlon"]),
                    "end_latlon": tuple(v["end_latlon"]),
                    "midpoint_latlon": tuple(v["midpoint_latlon"]),
                }
            )
            for k, v in meta_payload["pipe_segments"].items()
        }
        node_metadata = {
            k: NodeInfo(
                **{
                    **v,
                    "xy": tuple(v["xy"]),
                    "latlon": tuple(v["latlon"]),
                }
            )
            for k, v in meta_payload["node_metadata"].items()
        }

        npz_data = np.load(cache_dir / "sensitivity_matrices.npz")
        sensitivity_matrices: dict[str, SensitivityMatrix] = {}
        for dma_id, sm_meta in meta_payload["sensitivity_meta"].items():
            key_prefix = dma_id.replace("-", "_")
            sensitivity_matrices[dma_id] = SensitivityMatrix(
                dma_id=sm_meta["dma_id"],
                sensor_node_ids=list(sm_meta["sensor_node_ids"]),
                candidate_pipe_ids=list(sm_meta["candidate_pipe_ids"]),
                pipe_to_area=dict(sm_meta["pipe_to_area"]),
                matrix=np.asarray(npz_data[f"{key_prefix}__matrix"], dtype=float),
                unit_leak_flow_lps=np.asarray(
                    npz_data[f"{key_prefix}__unit_leak_flow_lps"], dtype=float
                ),
                reference_pressures_m=np.asarray(
                    npz_data[f"{key_prefix}__reference_pressures_m"], dtype=float
                ),
            )

        return cls(
            timestamps=pd.DatetimeIndex(flow_inlet.index),
            dma_zones=dma_zones,
            pipe_segments=pipe_segments,
            node_metadata=node_metadata,
            supply_schedule=supply_schedule,
            flow_inlet=flow_inlet,
            node_pressures=node_pressures,
            ground_truth_leaks=ground_truth_leaks,
            true_leak_flow_lps=true_leak_flow_lps,
            sensitivity_matrices=sensitivity_matrices,
            metadata=meta_payload.get("metadata", {}),
        )


class DataAdapter:
    """Factory adapter supporting WNTR simulator, tabular SC-3 datasets, and EPANET INP."""

    @staticmethod
    def from_wntr_simulator(
        cache_dir: str | Path = "data/simulated",
        regenerate: bool = False,
        seed: int = 42,
        num_days: int = 21,
    ) -> IntermittentNetworkDataset:
        """Load cached WNTR dataset or generate a fresh 21-day simulation."""
        from simulator.intermittent_network import generate_intermittent_dataset

        cache_path = Path(cache_dir)
        required_files = [
            "network_meta.json",
            "flow_inlet.csv",
            "node_pressures.csv",
            "supply_schedule.csv",
            "ground_truth_leaks.csv",
            "true_leak_flow_lps.csv",
            "sensitivity_matrices.npz",
        ]
        if not regenerate and all((cache_path / f).exists() for f in required_files):
            dataset = IntermittentNetworkDataset.load(cache_path)
            if dataset.metadata.get("schema_version") == "1.0" and dataset.metadata.get(
                "num_days"
            ) == num_days:
                return dataset

        dataset = generate_intermittent_dataset(num_days=num_days, seed=seed)
        dataset.save(cache_path)
        return dataset

    @staticmethod
    def from_tabular_dataset(data_dir: str | Path) -> IntermittentNetworkDataset:
        """Ingest an organizer-provided SC-3 tabular dataset into the unified schema.

        Expected files inside `data_dir`:
            - `flow_inlet.csv` (index column `timestamp`, one column per DMA in L/s)
            - `node_pressures.csv` (index column `timestamp`, one column per logger in m)
            - `supply_schedule.csv` (columns: day_index, split, dma_id, nominal_open_time,
              actual_open_time, actual_close_time, ...)
            - `network_meta.json` (DMA zone definitions, pipe segments, node metadata)
            - optional `ground_truth_leaks.csv`
            - optional `true_leak_flow_lps.csv`
            - optional `sensitivity_matrices.npz`
        """
        path = Path(data_dir)
        if not (path / "network_meta.json").exists():
            raise FileNotFoundError(
                f"Organizer tabular dataset missing network_meta.json in {path}"
            )
        if (path / "sensitivity_matrices.npz").exists() and (
            path / "true_leak_flow_lps.csv"
        ).exists():
            return IntermittentNetworkDataset.load(path)

        # Graceful ingestion when organizer provides telemetry without precomputed sensitivity
        meta_payload = json.loads(
            (path / "network_meta.json").read_text(encoding="utf-8")
        )
        flow_inlet = pd.read_csv(
            path / "flow_inlet.csv", index_col="timestamp", parse_dates=True
        )
        node_pressures = pd.read_csv(
            path / "node_pressures.csv", index_col="timestamp", parse_dates=True
        )
        supply_schedule = pd.read_csv(
            path / "supply_schedule.csv",
            parse_dates=["nominal_open_time", "actual_open_time", "actual_close_time"],
        )
        gt_path = path / "ground_truth_leaks.csv"
        if gt_path.exists():
            ground_truth_leaks = pd.read_csv(
                gt_path, parse_dates=["start_time", "end_time"]
            )
        else:
            ground_truth_leaks = pd.DataFrame(
                columns=[
                    "event_id",
                    "dma_id",
                    "day_index",
                    "split",
                    "pipe_id",
                    "area_id",
                    "start_time",
                    "end_time",
                    "severity",
                    "true_leak_rate_lph",
                    "true_leak_volume_l_day",
                ]
            )

        true_leak_flow_lps = pd.DataFrame(
            0.0, index=flow_inlet.index, columns=flow_inlet.columns
        )
        dma_zones = {
            k: DMAZoneConfig(**v) for k, v in meta_payload["dma_zones"].items()
        }
        pipe_segments = {
            k: PipeSegmentInfo(
                **{
                    **v,
                    "start_xy": tuple(v["start_xy"]),
                    "end_xy": tuple(v["end_xy"]),
                    "midpoint_xy": tuple(v["midpoint_xy"]),
                    "start_latlon": tuple(v["start_latlon"]),
                    "end_latlon": tuple(v["end_latlon"]),
                    "midpoint_latlon": tuple(v["midpoint_latlon"]),
                }
            )
            for k, v in meta_payload["pipe_segments"].items()
        }
        node_metadata = {
            k: NodeInfo(
                **{
                    **v,
                    "xy": tuple(v["xy"]),
                    "latlon": tuple(v["latlon"]),
                }
            )
            for k, v in meta_payload["node_metadata"].items()
        }

        return IntermittentNetworkDataset(
            timestamps=pd.DatetimeIndex(flow_inlet.index),
            dma_zones=dma_zones,
            pipe_segments=pipe_segments,
            node_metadata=node_metadata,
            supply_schedule=supply_schedule,
            flow_inlet=flow_inlet,
            node_pressures=node_pressures,
            ground_truth_leaks=ground_truth_leaks,
            true_leak_flow_lps=true_leak_flow_lps,
            sensitivity_matrices={},
            metadata={
                **meta_payload.get("metadata", {}),
                "source": "organizer_tabular",
            },
        )

    @staticmethod
    def from_epanet_inp(
        inp_path: str | Path,
        sensor_fraction: float = 0.30,
        dma_id: str = "DMA-1",
    ) -> dict[str, Any]:
        """Parse an external EPANET `.inp` network into PRAVAH graph metadata.

        Returns a topology dictionary (`wn`, `graph`, `dma_zone`, `pipe_segments`,
        `node_metadata`) ready for perturbation sensitivity computation and PDD runs.
        """
        wn = wntr.network.WaterNetworkModel(str(inp_path))
        wn.options.hydraulic.demand_model = "PDD"
        graph = wn.to_graph().to_undirected()

        junction_names = list(wn.junction_name_list)
        if not junction_names:
            raise ValueError(f"EPANET model {inp_path} contains no junctions.")

        # Select well-spread sparse pressure sensors via graph shortest-path farthest-first
        num_sensors = max(2, int(round(len(junction_names) * sensor_fraction)))
        reservoir_names = list(wn.reservoir_name_list) or list(wn.tank_name_list)
        inlet_node = reservoir_names[0] if reservoir_names else junction_names[0]

        distances = nx.single_source_shortest_path_length(graph, inlet_node)
        farthest = max(junction_names, key=lambda n: distances.get(n, 0))
        selected_sensors = [farthest]
        while len(selected_sensors) < min(num_sensors, len(junction_names)):
            best_node = None
            best_min_dist = -1
            for cand in junction_names:
                if cand in selected_sensors:
                    continue
                d_min = min(
                    nx.shortest_path_length(graph, cand, s)
                    if nx.has_path(graph, cand, s)
                    else 0
                    for s in selected_sensors
                )
                if d_min > best_min_dist:
                    best_min_dist = d_min
                    best_node = cand
            if best_node is None:
                break
            selected_sensors.append(best_node)

        pipe_segments: dict[str, PipeSegmentInfo] = {}
        area_to_pipes: dict[str, list[str]] = {}
        for idx, pname in enumerate(wn.pipe_name_list):
            pipe = wn.get_link(pname)
            s_node = wn.get_node(pipe.start_node_name)
            e_node = wn.get_node(pipe.end_node_name)
            s_xy = (float(s_node.coordinates[0]), float(s_node.coordinates[1]))
            e_xy = (float(e_node.coordinates[0]), float(e_node.coordinates[1]))
            m_xy = ((s_xy[0] + e_xy[0]) / 2.0, (s_xy[1] + e_xy[1]) / 2.0)
            area_id = f"{dma_id}-A{(idx % max(1, len(selected_sensors))) + 1}"
            area_to_pipes.setdefault(area_id, []).append(pname)
            pipe_segments[pname] = PipeSegmentInfo(
                pipe_id=pname,
                dma_id=dma_id,
                area_id=area_id,
                start_node=pipe.start_node_name,
                end_node=pipe.end_node_name,
                length_m=float(pipe.length),
                diameter_m=float(pipe.diameter),
                roughness=float(pipe.roughness),
                material="MIXED",
                favad_n1=1.05,
                start_xy=s_xy,
                end_xy=e_xy,
                midpoint_xy=m_xy,
                start_latlon=s_xy,
                end_latlon=e_xy,
                midpoint_latlon=m_xy,
            )

        node_metadata: dict[str, NodeInfo] = {}
        for jname in junction_names:
            j = wn.get_node(jname)
            xy = (float(j.coordinates[0]), float(j.coordinates[1]))
            node_metadata[jname] = NodeInfo(
                node_id=jname,
                dma_id=dma_id,
                node_type="junction",
                elevation_m=float(j.elevation),
                xy=xy,
                latlon=xy,
                is_pressure_sensor=jname in selected_sensors,
                is_inlet=False,
                is_critical_tail=(jname == farthest),
                base_demand_lps=float(j.base_demand * 1000.0),
            )

        return {
            "wn": wn,
            "graph": graph,
            "pipe_segments": pipe_segments,
            "node_metadata": node_metadata,
            "sensor_node_ids": selected_sensors,
            "critical_tail_node_id": farthest,
            "area_to_pipes": area_to_pipes,
        }
