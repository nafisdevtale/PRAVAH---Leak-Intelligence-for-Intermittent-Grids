import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { Grid3X3, Map as MapIcon } from 'lucide-react'
import type { NetworkGeoJson } from '../types/pravah'

interface NetworkMapProps {
  geojson: NetworkGeoJson
  selectedDma: string
  fitAllTrigger: number
  leakActive: boolean
  top1AreaId: string
  top2AreaId: string
  top1PipeId: string
  top2PipeId: string
  sensorDrops: Record<string, number>
  onSelectDma?: (dmaId: string) => void
}

type BasemapMode = 'streets' | 'grid'

export function NetworkMap({
  geojson,
  selectedDma,
  fitAllTrigger,
  leakActive,
  top1AreaId,
  top2AreaId,
  top1PipeId,
  top2PipeId,
  sensorDrops,
  onSelectDma,
}: NetworkMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const layerGroupRef = useRef<L.LayerGroup | null>(null)
  const lastDmaRef = useRef<string | null>(null)
  const [basemapMode, setBasemapMode] = useState<BasemapMode>('streets')

  // Initialize Leaflet map once with keyless OpenStreetMap tiles (dark-filtered via CSS on .leaflet-tile-pane)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: [18.525, 73.864],
      zoom: 14,
      zoomControl: true,
      preferCanvas: false,
    })

    const osmLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      crossOrigin: true,
    })
    osmLayer.addTo(map)

    tileLayerRef.current = osmLayer
    layerGroupRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      tileLayerRef.current = null
      layerGroupRef.current = null
      lastDmaRef.current = null
    }
  }, [])

  // Toggle between keyless dark-filtered OSM Streets and pure engineering Grid schematic
  useEffect(() => {
    const map = mapRef.current
    const tileLayer = tileLayerRef.current
    if (!map || !tileLayer) return

    if (basemapMode === 'streets') {
      if (!map.hasLayer(tileLayer)) {
        tileLayer.addTo(map)
      }
    } else if (map.hasLayer(tileLayer)) {
      map.removeLayer(tileLayer)
    }
  }, [basemapMode])

  // Render hydraulic pipes, sparse sensors, and Top-1 / Top-2 overlays
  useEffect(() => {
    const map = mapRef.current
    const group = layerGroupRef.current
    if (!map || !group) return

    group.clearLayers()

    const dmaPoints: L.LatLngExpression[] = []

    const pipeFeatures = geojson.features.filter((f) => f.geometry.type === 'LineString')
    const nodeFeatures = geojson.features.filter((f) => f.geometry.type === 'Point')

    // Draw pipes first so nodes sit crisply above segments
    for (const feat of pipeFeatures) {
      if (feat.geometry.type !== 'LineString') continue
      const props = feat.properties
      const dmaId = String(props.dma_id ?? '')
      const pipeId = String(props.pipe_id ?? '')
      const areaId = String(props.area_id ?? '')
      const isFeeder = props.feature_kind === 'feeder_pipe'
      const isSelectedDma = dmaId === selectedDma

      const latlngs: [number, number][] = feat.geometry.coordinates.map(([lon, lat]) => [lat, lon])
      if (isSelectedDma) {
        latlngs.forEach((pt) => dmaPoints.push(pt))
      }

      const isTop1Area = leakActive && isSelectedDma && top1AreaId !== '' && areaId === top1AreaId
      const isTop2Area = leakActive && isSelectedDma && top2AreaId !== '' && areaId === top2AreaId
      const isTop1Pipe = leakActive && isSelectedDma && pipeId === top1PipeId
      const isTop2Pipe = leakActive && isSelectedDma && pipeId === top2PipeId

      let color = isSelectedDma ? '#2B7FA0' : '#24334F'
      let weight = isFeeder ? 4 : isSelectedDma ? 3.5 : 2.2
      let opacity = isSelectedDma ? 0.92 : 0.55
      let dashArray: string | undefined = isFeeder ? '6 4' : undefined
      let className = ''

      if (isTop1Area) {
        color = '#D9402B'
        weight = isTop1Pipe ? 7 : 5.5
        opacity = 1.0
        className = 'pipe-top1-pulse'
      } else if (isTop2Area) {
        color = '#C9A227'
        weight = isTop2Pipe ? 5.5 : 4.5
        opacity = 0.95
        className = 'pipe-top2-highlight'
      }

      const poly = L.polyline(latlngs, {
        color,
        weight,
        opacity,
        dashArray,
        className,
        lineCap: 'round',
      })

      const statusLabel = isTop1Area
        ? `<div style="color:#F87171;font-weight:700;margin-top:4px;">TOP-1 SUSPECT AREA${isTop1Pipe ? ' · PRIMARY PIPE' : ''}</div>`
        : isTop2Area
          ? `<div style="color:#F5C443;font-weight:700;margin-top:4px;">TOP-2 SUSPECT AREA</div>`
          : ''

      poly.bindTooltip(
        `<div style="font-family:Inter,sans-serif;">
          <div style="font-weight:700;color:#F8FAFC;">${pipeId} <span style="color:#94A3B8;font-weight:500;">(${dmaId})</span></div>
          <div style="color:#CBD5E1;font-size:11px;">Sector: ${areaId}</div>
          ${
            !isFeeder
              ? `<div style="color:#94A3B8;font-size:11px;font-family:JetBrains Mono,monospace;">Ø ${String(props.diameter_mm)} mm · ${String(props.length_m)} m · ${String(props.material)}</div>`
              : `<div style="color:#94A3B8;font-size:11px;">DMA Metered Inlet Feeder</div>`
          }
          ${statusLabel}
        </div>`,
        { sticky: true }
      )

      if (onSelectDma && !isSelectedDma) {
        poly.on('click', () => onSelectDma(dmaId))
      }
      poly.addTo(group)
    }

    // Draw nodes: unmonitored junctions vs 12 sparse pressure loggers vs inlets
    for (const feat of nodeFeatures) {
      if (feat.geometry.type !== 'Point') continue
      const props = feat.properties
      const [lon, lat] = feat.geometry.coordinates
      const nodeId = String(props.node_id ?? '')
      const dmaId = String(props.dma_id ?? '')
      const nodeType = String(props.node_type ?? 'junction')
      const isSensor = Boolean(props.is_pressure_sensor)
      const isInlet = Boolean(props.is_inlet)
      const isTail = Boolean(props.is_critical_tail)
      const isSelectedDma = dmaId === selectedDma
      const pDrop = sensorDrops[nodeId]

      if (nodeType === 'reservoir') continue

      if (isSelectedDma) {
        dmaPoints.push([lat, lon])
      }

      let radius = 3.5
      let fillColor = '#475569'
      let strokeColor = '#0B1120'
      let strokeWeight = 1.5
      let fillOpacity = isSelectedDma ? 0.95 : 0.45

      if (isInlet) {
        radius = 7
        fillColor = isSelectedDma ? '#E2E8F0' : '#64748B'
        strokeColor = '#1E9FBF'
        strokeWeight = 2.5
      } else if (isSensor) {
        radius = isSelectedDma ? 6.5 : 4.5
        if (leakActive && isSelectedDma && typeof pDrop === 'number' && pDrop >= 0.75) {
          fillColor = '#D9402B'
          strokeColor = '#FCA5A5'
          strokeWeight = 2.5
        } else if (leakActive && isSelectedDma && typeof pDrop === 'number' && pDrop >= 0.35) {
          fillColor = '#C9A227'
          strokeColor = '#FDE68A'
          strokeWeight = 2
        } else {
          fillColor = '#1E9FBF'
          strokeColor = isTail ? '#F8FAFC' : '#0B1120'
          strokeWeight = isTail ? 2.5 : 2
        }
      }

      const marker = L.circleMarker([lat, lon], {
        radius,
        fillColor,
        color: strokeColor,
        weight: strokeWeight,
        fillOpacity,
      })

      const roleTag = isInlet
        ? 'DMA Inlet Flow + PRV Meter'
        : isTail
          ? 'Sparse Pressure Logger · Critical Tail Node'
          : isSensor
            ? 'Sparse Pressure Logger'
            : 'Unmonitored Demand Junction'

      const dropHtml =
        isSensor && !isInlet && isSelectedDma && typeof pDrop === 'number'
          ? `<div style="margin-top:4px;font-family:JetBrains Mono,monospace;color:${
              pDrop >= 0.75 ? '#F87171' : pDrop >= 0.35 ? '#F5C443' : '#34D399'
            };">Residual ΔP Drop: ${pDrop >= 0 ? '+' : ''}${pDrop.toFixed(2)} m</div>`
          : ''

      marker.bindTooltip(
        `<div>
          <div style="font-weight:700;color:#F8FAFC;">${nodeId} <span style="color:#94A3B8;font-weight:500;">(${dmaId})</span></div>
          <div style="color:#94A3B8;font-size:11px;">${roleTag}</div>
          <div style="color:#CBD5E1;font-size:11px;font-family:JetBrains Mono,monospace;">Elevation: ${String(props.elevation_m)} m</div>
          ${dropHtml}
        </div>`
      )

      if (onSelectDma && !isSelectedDma) {
        marker.on('click', () => onSelectDma(dmaId))
      }
      marker.addTo(group)

      // Crisp DMA badge label at inlet node
      if (isInlet) {
        L.marker([lat, lon], {
          interactive: false,
          icon: L.divIcon({
            className: 'dma-map-label',
            html: `<div style="
              background:${isSelectedDma ? 'rgba(30,159,191,0.92)' : 'rgba(18,23,43,0.85)'};
              color:${isSelectedDma ? '#0B1120' : '#94A3B8'};
              border:1px solid ${isSelectedDma ? '#38BDF8' : '#2D3C5C'};
              font-family:JetBrains Mono,monospace;
              font-size:10px;
              font-weight:700;
              padding:2px 6px;
              border-radius:4px;
              white-space:nowrap;
              transform:translate(-50%,-155%);
            ">${dmaId}</div>`,
            iconSize: [0, 0],
          }),
        }).addTo(group)
      }
    }

    // Frame the selected DMA cleanly whenever selectedDma changes (with generous padding to prevent clipping)
    if (lastDmaRef.current !== selectedDma && dmaPoints.length > 0) {
      map.fitBounds(L.latLngBounds(dmaPoints), {
        paddingTopLeft: [58, 56],
        paddingBottomRight: [58, 72],
        maxZoom: 15,
      })
      lastDmaRef.current = selectedDma
    }
  }, [
    geojson,
    selectedDma,
    leakActive,
    top1AreaId,
    top2AreaId,
    top1PipeId,
    top2PipeId,
    sensorDrops,
    onSelectDma,
  ])

  // Explicit "All 3 DMAs" framing trigger
  useEffect(() => {
    if (fitAllTrigger === 0 || !mapRef.current) return
    const pts: L.LatLngExpression[] = []
    for (const f of geojson.features) {
      if (f.geometry.type === 'Point') {
        pts.push([f.geometry.coordinates[1], f.geometry.coordinates[0]])
      }
    }
    if (pts.length > 0) {
      mapRef.current.fitBounds(L.latLngBounds(pts), {
        paddingTopLeft: [44, 44],
        paddingBottomRight: [44, 66],
        maxZoom: 14,
      })
    }
  }, [fitAllTrigger, geojson])

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-[#1F2942] bg-[#0B1120]">
      <div ref={containerRef} className="h-full w-full min-h-[380px]" />

      {/* Compact Basemap Toggle Pill: Streets (keyless OSM dark) vs Grid (schematic) */}
      <div className="absolute right-3 top-3 z-[450] flex rounded-lg border border-[#243252] bg-[#0B1120]/90 p-0.5 text-[11px] font-medium backdrop-blur-sm">
        <button
          type="button"
          onClick={() => setBasemapMode('streets')}
          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
            basemapMode === 'streets'
              ? 'bg-[#1E9FBF] font-semibold text-[#0B1120]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <MapIcon className="h-3 w-3" />
          Streets
        </button>
        <button
          type="button"
          onClick={() => setBasemapMode('grid')}
          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
            basemapMode === 'grid'
              ? 'bg-[#1E9FBF] font-semibold text-[#0B1120]'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Grid3X3 className="h-3 w-3" />
          Grid
        </button>
      </div>

      {/* Crisp minimal map legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[450] flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-[#243252] bg-[#0B1120]/90 px-3 py-2 text-[11px] text-slate-300 backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#1E9FBF] ring-2 ring-[#1E9FBF]/30" />
          Sparse Pressure Logger (12/39)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-slate-500" />
          Unmonitored Node
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-4 rounded bg-[#D9402B]" />
          Top-1 Suspect Area
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-4 rounded bg-[#C9A227]" />
          Top-2 Suspect Area
        </span>
      </div>
    </div>
  )
}
