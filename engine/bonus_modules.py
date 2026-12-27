"""SC-3 Bonus Deliverables for PRAVAH.

Implements all three operational bonus modules cleanly:
  1. Ranked Inspection List: prioritizes detected zones & Top-1/Top-2 suspect
     areas by estimated liters/day lost, leak confidence, and severity score.
  2. PRV Pressure-Management Advisor: applies FAVAD leakage physics (Q ∝ P^N1)
     to compute safe zone inlet PRV pressure reductions that minimize leak
     outflow while strictly preserving minimum tail-end service pressure (>= 12 m).
  3. Sensor Noise & Missing-Data Sensitivity Harness: evaluates the frozen
     PRAVAH pipeline across Gaussian sensor noise (2%, 5%, 10%, 15%) and random
     telemetry dropouts (5%, 15%, 30%) with rolling-median smoothing, short-gap
     interpolation, and confidence degradation warnings.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from engine.detector import PravahDetector, preprocess_telemetry
from engine.localizer import (
    LocalizationOutput,
    SparseSensorLocalizer,
    compute_localization_accuracy,
    compute_water_loss_errors,
)
from engine.phase_fsm import FSMResult, PhaseFSM
from simulator.data_adapter import IntermittentNetworkDataset


def build_ranked_inspection_list(
    eval_df: pd.DataFrame,
    loc_map: dict[tuple[str, int], LocalizationOutput],
    dataset: IntermittentNetworkDataset,
) -> list[dict[str, Any]]:
    """Rank detected leak events for field crew dispatch by loss, confidence, and severity."""
    alerts = eval_df[eval_df["pred_leak"]].copy()
    if len(alerts) == 0:
        return []

    max_vol = max(float(alerts["est_leak_volume_l_day"].max()), 1.0)
    items: list[dict[str, Any]] = []

    for _, row in alerts.iterrows():
        dma_id = str(row["dma_id"])
        day_idx = int(row["day_index"])
        key = (dma_id, day_idx)
        loc = loc_map[key]
        zone = dataset.dma_zones[dma_id]

        est_vol = float(row["est_leak_volume_l_day"])
        est_lph = float(row["est_leak_rate_lph"])
        est_nrw = float(row["est_nrw_percent"])
        conf = float(row["leak_confidence"])

        # Transparent composite priority / severity score (0 - 100)
        vol_norm = min(1.0, est_vol / max_vol)
        nrw_norm = min(1.0, est_nrw / 25.0)
        cusum_norm = min(1.0, float(row["cusum_peak"]) / 40.0)
        severity_score = round(
            100.0 * (0.45 * vol_norm + 0.30 * conf + 0.15 * nrw_norm + 0.10 * cusum_norm),
            2,
        )

        if severity_score >= 78.0 or est_vol >= 42_000.0:
            priority_tier = "CRITICAL"
            action = "Dispatch acoustic correlator crew immediately during next supply window."
        elif severity_score >= 58.0 or est_vol >= 25_000.0:
            priority_tier = "HIGH"
            action = "Schedule step-test and valve-sounding inspection within 24 hours."
        else:
            priority_tier = "MEDIUM"
            action = "Verify with portable pressure logger and monitor next supply cycle."

        top1_pipe_info = dataset.pipe_segments[loc.top1_pipe_id]
        items.append(
            {
                "dma_id": dma_id,
                "dma_name": zone.name,
                "day_index": day_idx,
                "priority_tier": priority_tier,
                "severity_score": severity_score,
                "leak_confidence": round(conf, 4),
                "est_leak_volume_l_day": round(est_vol, 2),
                "est_leak_rate_lph": round(est_lph, 2),
                "est_nrw_percent": round(est_nrw, 2),
                "top1_suspect_area": loc.top1_area_id,
                "top2_suspect_area": loc.top2_area_id,
                "top1_area_cosine": round(loc.top1_area_score, 4),
                "top2_area_cosine": round(loc.top2_area_score, 4),
                "top1_suspect_pipe": loc.top1_pipe_id,
                "top2_suspect_pipe": loc.top2_pipe_id,
                "top1_pipe_latlon": list(top1_pipe_info.midpoint_latlon),
                "recommended_action": action,
            }
        )

    items.sort(
        key=lambda x: (x["severity_score"], x["est_leak_volume_l_day"], x["leak_confidence"]),
        reverse=True,
    )
    for rank, item in enumerate(items, start=1):
        item["rank"] = rank
    return items


def compute_prv_recommendations(
    dataset: IntermittentNetworkDataset,
    fsm_results: dict[str, FSMResult],
    eval_df: pd.DataFrame,
    pres_clean: pd.DataFrame,
    min_service_pressure_m: float = 12.0,
    safety_margin_m: float = 2.0,
) -> list[dict[str, Any]]:
    """Compute FAVAD pressure-management PRV setpoint reductions per DMA.

    Uses Q_leak ∝ P^N1 (FAVAD) while enforcing critical tail-end pressure >= 12.0 m
    (plus a 2.0 m engineering safety margin against peak-demand headloss spikes).
    """
    recommendations: list[dict[str, Any]] = []

    for dma_id, zone in dataset.dma_zones.items():
        tail_node = zone.critical_tail_node_id
        inlet_node = zone.inlet_node_id
        fsm_res = fsm_results[dma_id]

        # Inspect pressurized telemetry on the test split (or latest 5 cycles)
        test_days = set(
            eval_df.loc[eval_df["dma_id"] == dma_id, "day_index"].astype(int).tolist()
        )
        press_idx: list[int] = []
        for cyc in fsm_res.cycles:
            if not test_days or cyc.day_index in test_days:
                press_idx.extend(cyc.pressurized_indices)

        if not press_idx:
            for cyc in fsm_res.cycles:
                press_idx.extend(cyc.pressurized_indices)

        p_in_vals = pres_clean[inlet_node].iloc[press_idx].to_numpy(dtype=float)
        p_tail_vals = pres_clean[tail_node].iloc[press_idx].to_numpy(dtype=float)
        # Observed pressure across all sparse interior sensors for mean zone pressure
        interior_pressures = np.concatenate(
            [
                pres_clean[s].iloc[press_idx].to_numpy(dtype=float)
                for s in zone.sensor_node_ids
            ]
        )

        current_setpoint = float(zone.prv_setpoint_m)
        mean_inlet_p = float(np.mean(p_in_vals))
        mean_zone_p = float(np.mean(interior_pressures))
        # Use 5th percentile of pressurized tail-end pressure (captures peak-demand worst case)
        min_obs_tail_p = float(np.percentile(p_tail_vals, 5))

        # Safe head reduction preserving tail-end >= min_service_pressure_m + safety_margin_m
        target_tail_floor = min_service_pressure_m + safety_margin_m
        safe_reduction_m = max(0.0, min_obs_tail_p - target_tail_floor)
        # Cap reduction at 35% of current setpoint for operational stability
        safe_reduction_m = min(safe_reduction_m, 0.35 * current_setpoint)
        recommended_setpoint = round(current_setpoint - safe_reduction_m, 2)

        # In a PRV-fed zone, reducing PRV head by ΔP shifts downstream pressurized head
        # downward by ~ΔP (slightly less than ΔP because reduced leak flow lowers headloss,
        # making this estimate conservative and strictly safe for tail-end pressure!)
        projected_min_tail_p = round(min_obs_tail_p - safe_reduction_m, 2)
        projected_mean_zone_p = max(min_service_pressure_m, mean_zone_p - safe_reduction_m)

        # FAVAD leakage reduction: Q_new / Q_old = (P_new / P_old)^N1
        n1 = float(zone.favad_n1)
        pressure_ratio = projected_mean_zone_p / max(mean_zone_p, 1.0)
        leak_reduction_frac = max(0.0, 1.0 - (pressure_ratio ** n1))
        leak_reduction_pct = round(100.0 * leak_reduction_frac, 2)

        # Active estimated daily water loss in this DMA on evaluated cycles
        dma_alerts = eval_df[
            (eval_df["dma_id"] == dma_id) & (eval_df["pred_leak"])
        ]
        if len(dma_alerts) > 0:
            active_est_loss_l_day = float(dma_alerts["est_leak_volume_l_day"].mean())
        else:
            # Even without active burst, background leakage estimate (~3% of daily inflow)
            dma_all = eval_df[eval_df["dma_id"] == dma_id]
            active_est_loss_l_day = (
                0.03 * float(dma_all["total_inflow_l_day"].mean())
                if len(dma_all) > 0
                else 0.0
            )

        saved_l_day = round(active_est_loss_l_day * leak_reduction_frac, 2)
        saved_m3_month = round((saved_l_day * 30.0) / 1000.0, 2)

        recommendations.append(
            {
                "dma_id": dma_id,
                "dma_name": zone.name,
                "prv_id": zone.prv_id,
                "critical_tail_node": tail_node,
                "favad_n1": n1,
                "current_prv_setpoint_m": round(current_setpoint, 2),
                "recommended_prv_setpoint_m": recommended_setpoint,
                "pressure_reduction_m": round(safe_reduction_m, 2),
                "observed_mean_inlet_pressure_m": round(mean_inlet_p, 2),
                "observed_min_tail_pressure_m": round(min_obs_tail_p, 2),
                "projected_min_tail_pressure_m": projected_min_tail_p,
                "min_service_pressure_constraint_m": float(min_service_pressure_m),
                "constraint_satisfied": bool(
                    projected_min_tail_p >= min_service_pressure_m
                ),
                "favad_leak_reduction_pct": leak_reduction_pct,
                "baseline_est_leak_l_day": round(active_est_loss_l_day, 2),
                "estimated_water_saved_l_day": saved_l_day,
                "estimated_water_saved_m3_month": saved_m3_month,
            }
        )

    return recommendations


def inject_noise_and_dropouts(
    dataset: IntermittentNetworkDataset,
    noise_pct: float = 0.0,
    dropout_pct: float = 0.0,
    seed: int = 101,
    only_test_split: bool = True,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Perturb telemetry with Gaussian sensor noise and random NaN dropouts.

    By default perturbs ONLY the unseen test split (Days 17-21) so the trained
    PRAVAH model is evaluated strictly on noisy/incomplete unseen operational data.
    """
    rng = np.random.default_rng(seed)
    flow_noisy = dataset.flow_inlet.astype(float).copy()
    pres_noisy = dataset.node_pressures.astype(float).copy()

    if only_test_split:
        test_start, test_end = dataset.get_split_bounds()["test"]
        mask = (dataset.timestamps >= test_start) & (dataset.timestamps <= test_end)
        target_positions = np.where(mask)[0]
    else:
        target_positions = np.arange(len(dataset.timestamps))

    if noise_pct > 0.0:
        for col in flow_noisy.columns:
            vals = flow_noisy[col].to_numpy(dtype=float, copy=True)
            sub = vals[target_positions]
            active = sub > 0.2
            sigma = np.maximum(sub * noise_pct, 0.05)
            perturbed = np.where(
                active, np.maximum(0.0, sub + rng.normal(0.0, sigma)), sub
            )
            vals[target_positions] = perturbed
            flow_noisy[col] = vals

        for col in pres_noisy.columns:
            vals = pres_noisy[col].to_numpy(dtype=float, copy=True)
            sub = vals[target_positions]
            active = sub > 0.5
            sigma = np.maximum(sub * (noise_pct * 0.20), 0.05)
            perturbed = np.where(
                active, np.maximum(0.0, sub + rng.normal(0.0, sigma)), sub
            )
            vals[target_positions] = perturbed
            pres_noisy[col] = vals

    if dropout_pct > 0.0:
        for col in flow_noisy.columns:
            vals = flow_noisy[col].to_numpy(dtype=float, copy=True)
            drop_mask = rng.random(len(target_positions)) < dropout_pct
            vals[target_positions[drop_mask]] = np.nan
            flow_noisy[col] = vals

        for col in pres_noisy.columns:
            vals = pres_noisy[col].to_numpy(dtype=float, copy=True)
            drop_mask = rng.random(len(target_positions)) < dropout_pct
            vals[target_positions[drop_mask]] = np.nan
            pres_noisy[col] = vals

    return flow_noisy, pres_noisy


def evaluate_perturbed_scenario(
    dataset: IntermittentNetworkDataset,
    detector: PravahDetector,
    localizer: SparseSensorLocalizer,
    fsm: PhaseFSM,
    noise_pct: float,
    dropout_pct: float,
    label: str,
    seed: int = 101,
) -> dict[str, Any]:
    """Run the frozen trained PRAVAH pipeline under a noise/dropout scenario on Test."""
    flow_raw, pres_raw = inject_noise_and_dropouts(
        dataset=dataset,
        noise_pct=noise_pct,
        dropout_pct=dropout_pct,
        seed=seed,
        only_test_split=True,
    )

    # Use stronger median smoothing when noise is elevated; always zero NaNs after preprocessing
    med_window = 5 if (noise_pct >= 0.10 or dropout_pct >= 0.25) else 3
    flow_clean, pres_clean, quality_report = preprocess_telemetry(
        flow_raw, pres_raw, rolling_median_window=med_window, max_interp_gap=16
    )

    # Compute quality stats specifically over the unseen test split
    test_start, test_end = dataset.get_split_bounds()["test"]
    test_mask = (dataset.timestamps >= test_start) & (dataset.timestamps <= test_end)
    _, _, test_quality = preprocess_telemetry(
        flow_raw.loc[test_mask],
        pres_raw.loc[test_mask],
        rolling_median_window=med_window,
        max_interp_gap=16,
    )

    nan_after_clean = int(flow_clean.isna().sum().sum() + pres_clean.isna().sum().sum())

    # Re-run PhaseFSM on the cleaned perturbed telemetry (100% realistic live execution!)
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

    feat_df, diagnostics = detector.extract_cycle_features(
        dataset, fsm_results, flow_clean, pres_clean
    )
    test_feat = feat_df[feat_df["split"] == "test"].copy()
    test_pred = detector.predict(
        test_feat,
        confidence_degradation_factor=test_quality["confidence_degradation_factor"],
    )
    test_eval, loc_map = localizer.localize_predictions(
        dataset, test_pred, diagnostics, pres_clean
    )

    y_true = test_eval["has_leak"].to_numpy(dtype=bool)
    y_pred = test_eval["pred_leak"].to_numpy(dtype=bool)
    tp = int(np.sum(y_true & y_pred))
    fp = int(np.sum((~y_true) & y_pred))
    fn = int(np.sum(y_true & (~y_pred)))
    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0

    loc_metrics = compute_localization_accuracy(test_eval, loc_map)
    loss_metrics = compute_water_loss_errors(test_eval)

    return {
        "scenario": label,
        "noise_pct": round(noise_pct * 100.0, 1),
        "dropout_pct": round(dropout_pct * 100.0, 1),
        "detection_precision": round(prec, 4),
        "detection_recall": round(rec, 4),
        "f1_score": round(f1, 4),
        "localization_top1_accuracy": loc_metrics["area_top1_accuracy"],
        "localization_top2_accuracy": loc_metrics["area_top2_accuracy"],
        "water_loss_mae_l_day": loss_metrics["leak_events_mae_l_day"],
        "water_loss_mape_pct": loss_metrics["leak_events_mape_pct"],
        "nan_count_after_cleaning": nan_after_clean,
        "warning_level": test_quality["warning_level"],
        "confidence_degradation_factor": test_quality["confidence_degradation_factor"],
        "mean_adjusted_confidence": round(
            float(test_eval["leak_confidence"].mean()), 4
        ),
        "warnings": test_quality["warnings"],
    }


def run_noise_dropout_sensitivity(
    dataset: IntermittentNetworkDataset,
    detector: PravahDetector,
    localizer: SparseSensorLocalizer,
    fsm: PhaseFSM,
    seed: int = 101,
) -> dict[str, list[dict[str, Any]]]:
    """Run full SC-3 bonus sensitivity sweep across noise (2-15%) and dropouts (5-30%)."""
    noise_sweep: list[dict[str, Any]] = []
    for idx, n_pct in enumerate((0.0, 0.02, 0.05, 0.10, 0.15)):
        label = "Baseline (0% extra noise)" if n_pct == 0.0 else f"Gaussian Noise {int(n_pct * 100)}%"
        noise_sweep.append(
            evaluate_perturbed_scenario(
                dataset=dataset,
                detector=detector,
                localizer=localizer,
                fsm=fsm,
                noise_pct=n_pct,
                dropout_pct=0.0,
                label=label,
                seed=seed + idx * 17,
            )
        )

    dropout_sweep: list[dict[str, Any]] = []
    for idx, d_pct in enumerate((0.0, 0.05, 0.15, 0.30)):
        label = "Baseline (0% dropout)" if d_pct == 0.0 else f"Random Dropout {int(d_pct * 100)}%"
        dropout_sweep.append(
            evaluate_perturbed_scenario(
                dataset=dataset,
                detector=detector,
                localizer=localizer,
                fsm=fsm,
                noise_pct=0.0,
                dropout_pct=d_pct,
                label=label,
                seed=seed + 200 + idx * 23,
            )
        )

    combined_stress = [
        evaluate_perturbed_scenario(
            dataset=dataset,
            detector=detector,
            localizer=localizer,
            fsm=fsm,
            noise_pct=0.10,
            dropout_pct=0.15,
            label="Combined 10% Noise + 15% Dropout",
            seed=seed + 500,
        )
    ]

    return {
        "gaussian_noise_sweep": noise_sweep,
        "missing_data_dropout_sweep": dropout_sweep,
        "combined_stress": combined_stress,
    }
