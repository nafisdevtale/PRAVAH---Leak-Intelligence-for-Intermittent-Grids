# PRAVAH Optional Hardware-in-the-Loop (HIL) Manifold

## Scope & Benchmarking Policy

All Round 2 evaluation benchmarks, detection metrics, localization scores, water-loss error calculations, and noise/dropout sensitivity curves in PRAVAH are generated **100% from simulated hydraulic networks** (`wntr` / EPANET 2.2 Pressure-Driven Demand mode) or organizer-provided SC-3 datasets via `simulator/data_adapter.py`.

The optional physical manifold described below is reserved strictly for **offline finale hardware-in-the-loop (HIL) validation** and live demonstration—it is **not** used to generate or alter any Round 2 benchmark numbers.

## Target Hardware Manifold (Optional Finale Demo)

- **Microcontroller**: ESP32-DevKitC (Wi-Fi telemetry publisher)
- **Flow Instrumentation**: `2x YF-S201` Hall-effect inline flow sensors (inlet flow meter + branch/leak bypass meter for ground-truth verification)
- **Pressure Instrumentation**: `1x` 0–0.5 MPa analog pressure transducer (12-bit ADC / ADS1115 calibrated to meters of water head)
- **Actuation**: Manual or solenoid valve cycling to emulate intermittent supply windows (`OFF_EMPTY -> FILLING_SURGE -> PRESSURIZED -> DRAINING`)

## Unified Telemetry Ingestion Contract

When connected during offline finale HIL testing, the ESP32 streams JSON packets directly to the PRAVAH backend endpoint `POST /api/v1/telemetry` using the exact same telemetry schema as the simulated adapter:

```json
{
  "device_id": "esp32-hil-manifold-01",
  "dma_id": "DMA-1",
  "timestamp": "2027-01-22T06:15:00Z",
  "flow_inlet_lps": 14.82,
  "node_pressures_m": {
    "DMA1_INLET": 29.6,
    "DMA1_J4": 24.1,
    "DMA1_J8": 19.8,
    "DMA1_J11": 16.4,
    "DMA1_J13": 14.9
  },
  "valve_state": "OPEN",
  "source": "esp32_hil"
}
```
