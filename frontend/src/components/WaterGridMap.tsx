import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import L from 'leaflet'
import { LocateFixed, Minus, Plus } from 'lucide-react'
import type { DemoBundle } from '../types/pravah'
import type { ConcreteZone, ZoneScope } from '../store/usePravahStore'
import { cn } from '../lib/cn'
import { formatAreaLabel } from './ui/Primitives'

export interface InspectableAsset {
  kind: 'pipe' | 'node'
  id: string
  dmaId: string
  dmaName: string
  title: string
  subtitle: string
  isSensor?: boolean
  isInlet?: boolean
  isTail?: boolean
  diameterMm?: number
  lengthM?: number
  material?: string
  areaId?: string
  suspectRank?: 1 | 2 | null
  estLossLDay?: number
  estLossLHr?: number
  pressureDropM?: number
  liveHeadM?: number
  similarityPct?: number
  latlon?: [number, number]
}

export type MapTheme = 'streets' | 'satellite' | 'dark'

interface ParsedPipe {
  id: string
  dmaId: string
  areaId: string
  lengthM: number
  diameterMm: number
  material: string
  latlngs: [number, number][]
  midLatLng: [number, number]
}

interface ParsedNode {
  id: string
  dmaId: string
  latlng: [number, number]
  isSensor: boolean
  isInlet: boolean
  isTail: boolean
}

function convexHullLatLng(points: [number, number][]): [number, number][] {
  if (points.length <= 2) return points
  const pts = [...points].sort((a, b) => (a[1] === b[1] ? a[0] - b[0] : a[1] - b[1]))
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[1] - o[1]) * (b[0] - o[0]) - (a[0] - o[0]) * (b[1] - o[1])
  const lower: [number, number][] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper: [number, number][] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

function expandHullLatLng(hull: [number, number][], pad = 0.00055): [number, number][] {
  if (hull.length === 0) return hull
  const cLat = hull.reduce((s, p) => s + p[0], 0) / hull.length
  const cLng = hull.reduce((s, p) => s + p[1], 0) / hull.length
  return hull.map(([lat, lng]) => {
    const dLat = lat - cLat
    const dLng = lng - cLng
    const dist = Math.hypot(dLat, dLng) || 1e-6
    return [lat + (dLat / dist) * pad, lng + (dLng / dist) * pad]
  })
}

const DISTRICT_COLORS: Record<string, { fill: string; stroke: string; badge: string }> = {
  'DMA-1': { fill: '#1479FF', stroke: '#1479FF', badge: '#0D5BD6' },
  'DMA-2': { fill: '#0099CC', stroke: '#0099CC', badge: '#0284C7' },
  'DMA-3': { fill: '#4F5BFF', stroke: '#4F5BFF', badge: '#4338CA' },
}

const PHASE_HUD: Record<string, { label: string; dot: string; text: string }> = {
  OFF_EMPTY: { label: 'Supply Off', dot: '#94A3B8', text: 'text-slate-600' },
  FILLING_SURGE: { label: 'Tank Refill', dot: '#F59E0B', text: 'text-amber-700' },
  PRESSURIZED: { label: 'Steady Supply', dot: '#10B981', text: 'text-emerald-700' },
  DRAINING: { label: 'Draining', dot: '#0EA5E9', text: 'text-sky-700' },
}

interface WaterGridMapProps {
  bundle: DemoBundle
  zoneScope: ZoneScope
  activeZone: ConcreteZone
  onSelectZone: (z: ZoneScope) => void
  onInspect: (asset: InspectableAsset) => void
  selectedAssetId?: string | null
  currentPhase: string
  leakActive: boolean
  top1AreaId: string
  top2AreaId: string
  top1PipeId: string
  top2PipeId: string
  sensorDrops: Record<string, number>
  currentInletP: number
  currentTailP: number
  currentFlowLps?: number
  currentDate?: string
  currentTime?: string
  isStreaming?: boolean
  heightClassName?: string
  headerExtra?: ReactNode
}

export function WaterGridMap({
  bundle,
  zoneScope,
  activeZone,
  onSelectZone,
  onInspect,
  selectedAssetId,
  currentPhase,
  leakActive,
  top1AreaId,
  top2AreaId,
  top1PipeId,
  top2PipeId,
  sensorDrops,
  currentInletP,
  currentTailP,
  currentFlowLps,
  currentDate,
  currentTime,
  isStreaming = false,
  heightClassName = 'h-[440px]',
  headerExtra,
}: WaterGridMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const userMovedRef = useRef<boolean>(false)
  const lastDimsRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 })
  const svgRendererRef = useRef<L.SVG | null>(null)
  const tileGroupRef = useRef<L.LayerGroup | null>(null)
  const districtGroupRef = useRef<L.LayerGroup | null>(null)
  const pipeGroupRef = useRef<L.LayerGroup | null>(null)
  const nodeGroupRef = useRef<L.LayerGroup | null>(null)
  const hotspotGroupRef = useRef<L.LayerGroup | null>(null)
  const onInspectRef = useRef(onInspect)
  onInspectRef.current = onInspect

  const [theme, setTheme] = useState<MapTheme>('streets')
  const [zoomDisplay, setZoomDisplay] = useState<number>(15)
  const [mapReady, setMapReady] = useState(false)

  const dmaList = useMemo(() => Object.values(bundle.dma_zones), [bundle.dma_zones])

  const dmaNameMap = useMemo(() => {
    const m: Record<string, string> = {}
    for (const d of dmaList) m[d.dma_id] = d.name
    return m
  }, [dmaList])

  const parsedNetwork = useMemo(() => {
    const pipes: ParsedPipe[] = []
    const nodes: ParsedNode[] = []

    for (const feat of bundle.network_geojson.features) {
      const p = feat.properties ?? {}
      if (feat.geometry.type === 'LineString') {
        const coords = feat.geometry.coordinates as [number, number][]
        if (!Array.isArray(coords) || coords.length < 2) continue
        const latlngs: [number, number][] = coords.map(([lng, lat]) => [lat, lng])
        const mid = latlngs[Math.floor(latlngs.length / 2)]
        const first = latlngs[0]
        const last = latlngs[latlngs.length - 1]
        const midLatLng: [number, number] =
          latlngs.length === 2 ? [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2] : mid
        const pipeId = String(p.pipe_id ?? p.id ?? '')
        if (!pipeId) continue
        pipes.push({
          id: pipeId,
          dmaId: String(p.dma_id ?? ''),
          areaId: String(p.area_id ?? ''),
          lengthM: Number(p.length_m ?? 0),
          diameterMm: Number(p.diameter_mm ?? 150),
          material: String(p.material ?? 'DI'),
          latlngs,
          midLatLng,
        })
      } else if (feat.geometry.type === 'Point') {
        const coords = feat.geometry.coordinates as [number, number]
        const rawLatLon = Array.isArray(p.latlon) && p.latlon.length === 2 ? (p.latlon as [number, number]) : null
        const latlng: [number, number] = rawLatLon
          ? [Number(rawLatLon[0]), Number(rawLatLon[1])]
          : [Number(coords[1]), Number(coords[0])]
        const nodeId = String(p.node_id ?? p.id ?? '')
        if (!nodeId || !Number.isFinite(latlng[0]) || !Number.isFinite(latlng[1])) continue
        nodes.push({
          id: nodeId,
          dmaId: String(p.dma_id ?? ''),
          latlng,
          isSensor: Boolean(p.is_pressure_sensor),
          isInlet: Boolean(p.is_inlet),
          isTail: Boolean(p.is_critical_tail),
        })
      }
    }

    const hulls: { dmaId: string; name: string; ring: [number, number][]; center: [number, number] }[] = []
    for (const dma of dmaList) {
      const zPts = nodes.filter((n) => n.dmaId === dma.dma_id).map((n) => n.latlng)
      if (zPts.length < 3) continue
      const expanded = expandHullLatLng(convexHullLatLng(zPts), 0.00058)
      const cLat = expanded.reduce((s, pt) => s + pt[0], 0) / expanded.length
      const cLng = expanded.reduce((s, pt) => s + pt[1], 0) / expanded.length
      hulls.push({
        dmaId: dma.dma_id,
        name: dma.name,
        ring: expanded,
        center: [cLat, cLng],
      })
    }

    return { pipes, nodes, hulls }
  }, [bundle.network_geojson.features, dmaList])

  const getBoundsForScope = useCallback(
    (scope: ZoneScope): L.LatLngBounds | null => {
      const pts = parsedNetwork.nodes
        .filter((n) => scope === 'ALL' || n.dmaId === scope)
        .map((n) => n.latlng)
      if (pts.length === 0) return null
      return L.latLngBounds(pts)
    },
    [parsedNetwork.nodes]
  )

  const handleFitView = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const bounds = getBoundsForScope(zoneScope)
    if (!bounds) return
    map.flyToBounds(bounds, {
      paddingTopLeft: [48, 76],
      paddingBottomRight: [74, 58],
      maxZoom: zoneScope === 'ALL' ? 15 : 16.5,
      duration: 0.55,
    })
  }, [getBoundsForScope, zoneScope])

  // 1. Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    const initialBounds = getBoundsForScope(zoneScope)
    const map = L.map(el, {
      zoomControl: false,
      attributionControl: true,
      preferCanvas: false,
      minZoom: 12,
      maxZoom: 19,
      zoomSnap: 0.25,
    })

    if (initialBounds) {
      map.fitBounds(initialBounds, {
        paddingTopLeft: [48, 76],
        paddingBottomRight: [74, 58],
        maxZoom: zoneScope === 'ALL' ? 15 : 16.5,
      })
    } else {
      map.setView([18.524, 73.867], 15)
    }

    map.attributionControl.setPrefix(false)

    const svgRenderer = L.svg({ padding: 0.6 })
    svgRenderer.addTo(map)

    const tileGroup = L.layerGroup().addTo(map)
    const districtGroup = L.layerGroup().addTo(map)
    const pipeGroup = L.layerGroup().addTo(map)
    const nodeGroup = L.layerGroup().addTo(map)
    const hotspotGroup = L.layerGroup().addTo(map)

    map.on('zoomend', () => {
      setZoomDisplay(Math.round(map.getZoom() * 10) / 10)
    })
    map.on('dragstart', () => {
      userMovedRef.current = true
    })

    mapRef.current = map
    svgRendererRef.current = svgRenderer
    tileGroupRef.current = tileGroup
    districtGroupRef.current = districtGroup
    pipeGroupRef.current = pipeGroup
    nodeGroupRef.current = nodeGroup
    hotspotGroupRef.current = hotspotGroup
    setZoomDisplay(Math.round(map.getZoom() * 10) / 10)
    setMapReady(true)

    lastDimsRef.current = { w: el.clientWidth, h: el.clientHeight }
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false })
      const nw = el.clientWidth
      const nh = el.clientHeight
      if (
        !userMovedRef.current &&
        (Math.abs(nw - lastDimsRef.current.w) > 24 || Math.abs(nh - lastDimsRef.current.h) > 24)
      ) {
        lastDimsRef.current = { w: nw, h: nh }
        const b = getBoundsForScope(zoneScope)
        if (b) {
          map.fitBounds(b, {
            paddingTopLeft: [48, 76],
            paddingBottomRight: [74, 58],
            maxZoom: zoneScope === 'ALL' ? 15 : 16.5,
          })
        }
      }
    })
    ro.observe(el)

    return () => {
      ro.disconnect()
      map.remove()
      mapRef.current = null
      svgRendererRef.current = null
      tileGroupRef.current = null
      districtGroupRef.current = null
      pipeGroupRef.current = null
      nodeGroupRef.current = null
      hotspotGroupRef.current = null
      setMapReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 2. Smoothly fly to selected DMA scope when user switches neighborhood pills
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const bounds = getBoundsForScope(zoneScope)
    if (!bounds) return
    userMovedRef.current = false
    map.flyToBounds(bounds, {
      paddingTopLeft: [48, 76],
      paddingBottomRight: [74, 58],
      maxZoom: zoneScope === 'ALL' ? 15 : 16.5,
      duration: 0.55,
    })
  }, [zoneScope, getBoundsForScope, mapReady])

  // 3. Switch real-time basemap tiles cleanly (`Streets` | `Satellite` | `Dark` — 100% keyless Esri)
  useEffect(() => {
    const tileGroup = tileGroupRef.current
    if (!tileGroup || !mapReady) return
    tileGroup.clearLayers()

    if (theme === 'streets') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        {
          maxNativeZoom: 18,
          maxZoom: 19,
          keepBuffer: 4,
          updateWhenIdle: false,
          attribution: '&copy; Esri &amp; OpenStreetMap contributors',
        }
      ).addTo(tileGroup)
    } else if (theme === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxNativeZoom: 18,
          maxZoom: 19,
          keepBuffer: 4,
          updateWhenIdle: false,
          attribution: '&copy; Esri World Imagery',
        }
      ).addTo(tileGroup)
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxNativeZoom: 18,
          maxZoom: 19,
          keepBuffer: 4,
          opacity: 0.9,
        }
      ).addTo(tileGroup)
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        {
          maxNativeZoom: 16,
          maxZoom: 19,
          keepBuffer: 4,
          updateWhenIdle: false,
          attribution: '&copy; Esri Dark Canvas',
        }
      ).addTo(tileGroup)
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        {
          maxNativeZoom: 16,
          maxZoom: 19,
          keepBuffer: 4,
          opacity: 0.92,
        }
      ).addTo(tileGroup)
    }
  }, [theme, mapReady])

  // 4. Sync hydraulic pipes, district boundaries, pressure loggers & pulsing leak pins
  useEffect(() => {
    const districtGroup = districtGroupRef.current
    const pipeGroup = pipeGroupRef.current
    const nodeGroup = nodeGroupRef.current
    const hotspotGroup = hotspotGroupRef.current
    const svgRenderer = svgRendererRef.current
    if (!districtGroup || !pipeGroup || !nodeGroup || !hotspotGroup || !svgRenderer || !mapReady) {
      return
    }

    districtGroup.clearLayers()
    pipeGroup.clearLayers()
    nodeGroup.clearLayers()
    hotspotGroup.clearLayers()

    const flowing = currentPhase === 'PRESSURIZED' || currentPhase === 'FILLING_SURGE'
    const isDarkLike = theme === 'dark' || theme === 'satellite'

    // A. District boundaries
    for (const h of parsedNetwork.hulls) {
      const style = DISTRICT_COLORS[h.dmaId] ?? DISTRICT_COLORS['DMA-1']
      const isFocused = zoneScope === 'ALL' || zoneScope === h.dmaId
      L.polygon(h.ring, {
        renderer: svgRenderer,
        color: style.stroke,
        weight: isFocused ? 1.8 : 1,
        dashArray: '5 4',
        opacity: isFocused ? (isDarkLike ? 0.65 : 0.48) : 0.16,
        fillColor: style.fill,
        fillOpacity: isFocused ? (isDarkLike ? 0.12 : 0.08) : 0.02,
        interactive: false,
      }).addTo(districtGroup)
    }

    // B. Water distribution pipes + animated flow conduits
    let top1Point: [number, number] | null = null
    let top2Point: [number, number] | null = null
    const top1AreaPts: [number, number][] = []
    const top2AreaPts: [number, number][] = []

    const activeEvent = bundle.localized_events.find(
      (e) =>
        e.dma_id === activeZone &&
        (e.pravah_top1_area_id === top1AreaId || e.pravah_top1_pipe_id === top1PipeId)
    )

    for (const pipe of parsedNetwork.pipes) {
      const inFocusedZone = zoneScope === 'ALL' || pipe.dmaId === zoneScope
      const isSuspect1 =
        leakActive &&
        pipe.dmaId === activeZone &&
        (pipe.id === top1PipeId || (!!top1AreaId && pipe.areaId === top1AreaId))
      const isSuspect2 =
        leakActive &&
        pipe.dmaId === activeZone &&
        !isSuspect1 &&
        (pipe.id === top2PipeId || (!!top2AreaId && pipe.areaId === top2AreaId))
      const isSelected = selectedAssetId === pipe.id
      const isMain = pipe.diameterMm >= 200

      if (pipe.id === top1PipeId && pipe.dmaId === activeZone) top1Point = pipe.midLatLng
      if (pipe.id === top2PipeId && pipe.dmaId === activeZone) top2Point = pipe.midLatLng
      if (pipe.areaId === top1AreaId && pipe.dmaId === activeZone) top1AreaPts.push(pipe.midLatLng)
      if (pipe.areaId === top2AreaId && pipe.dmaId === activeZone) top2AreaPts.push(pipe.midLatLng)

      const inspectPipe = () => {
        const suspectRank: 1 | 2 | null = isSuspect1 ? 1 : isSuspect2 ? 2 : null
        onInspectRef.current({
          kind: 'pipe',
          id: pipe.id,
          dmaId: pipe.dmaId,
          dmaName: dmaNameMap[pipe.dmaId] ?? pipe.dmaId,
          title: `${formatAreaLabel(pipe.areaId)} · Pipe ${pipe.id}`,
          subtitle: suspectRank
            ? `Suspect #${suspectRank} leak segment in ${dmaNameMap[pipe.dmaId] ?? pipe.dmaId}`
            : `Distribution segment in ${dmaNameMap[pipe.dmaId] ?? pipe.dmaId}`,
          diameterMm: pipe.diameterMm,
          lengthM: pipe.lengthM,
          material: pipe.material,
          areaId: pipe.areaId,
          suspectRank,
          estLossLDay: suspectRank === 1 ? activeEvent?.pravah_est_leak_volume_l_day : undefined,
          estLossLHr: suspectRank === 1 ? activeEvent?.pravah_est_leak_rate_lph : undefined,
          similarityPct:
            suspectRank === 1 && activeEvent ? Math.round(activeEvent.pravah_top1_cosine * 100) : undefined,
          latlon: pipe.midLatLng,
        })
      }

      if (isSuspect1) {
        L.polyline(pipe.latlngs, {
          renderer: svgRenderer,
          color: '#F43F5E',
          weight: 14,
          opacity: 0.28,
          lineCap: 'round',
          interactive: false,
        }).addTo(pipeGroup)
      } else if (isSuspect2) {
        L.polyline(pipe.latlngs, {
          renderer: svgRenderer,
          color: '#F59E0B',
          weight: 12,
          opacity: 0.24,
          lineCap: 'round',
          interactive: false,
        }).addTo(pipeGroup)
      }

      // Outer road casing for crisp legibility over streets and satellite imagery
      L.polyline(pipe.latlngs, {
        renderer: svgRenderer,
        color: isSelected ? '#0F1B33' : isDarkLike ? '#0B1324' : '#FFFFFF',
        weight: isSuspect1 ? 9 : isMain ? 7.5 : 5.5,
        opacity: inFocusedZone ? 0.92 : 0.35,
        lineCap: 'round',
        interactive: false,
      }).addTo(pipeGroup)

      const baseColor = isSuspect1
        ? '#E11D48'
        : isSuspect2
          ? '#D97706'
          : flowing
            ? '#1479FF'
            : '#64748B'

      const pipeLine = L.polyline(pipe.latlngs, {
        renderer: svgRenderer,
        color: baseColor,
        weight: isSuspect1 ? 5.2 : isSuspect2 ? 4.4 : isMain ? 3.8 : 2.6,
        opacity: inFocusedZone ? 0.96 : 0.32,
        lineCap: 'round',
      }).addTo(pipeGroup)

      pipeLine.bindTooltip(
        `<div style="font-size:11.5px;line-height:1.35">
          <strong>Pipe ${pipe.id}</strong> · ${formatAreaLabel(pipe.areaId)}<br/>
          <span style="color:#526582">Ø${pipe.diameterMm} mm ${pipe.material} · ${Math.round(pipe.lengthM)} m</span>
        </div>`,
        { sticky: true, direction: 'top', offset: [0, -6] }
      )
      pipeLine.on('click', inspectPipe)

      // Animated directional flow stream dashes during Filling or Steady Supply
      if (flowing && inFocusedZone && !isSuspect1 && !isSuspect2) {
        const animPipe = L.polyline(pipe.latlngs, {
          renderer: svgRenderer,
          color: currentPhase === 'FILLING_SURGE' ? '#F59E0B' : '#38BDF8',
          weight: isMain ? 2.4 : 1.7,
          opacity: 0.92,
          dashArray: currentPhase === 'FILLING_SURGE' ? '8 10' : '6 10',
          className: currentPhase === 'FILLING_SURGE' ? 'flow-dash-surge' : 'flow-dash-steady',
          interactive: false,
        }).addTo(pipeGroup)
        void animPipe
      }
    }

    // C. Junction nodes, sparse pressure loggers, and PRV inlets
    for (const node of parsedNetwork.nodes) {
      const inFocusedZone = zoneScope === 'ALL' || node.dmaId === zoneScope
      const isSelected = selectedAssetId === node.id
      const dropVal = node.dmaId === activeZone ? sensorDrops[node.id] : undefined
      const highDrop = leakActive && typeof dropVal === 'number' && dropVal > 0.35

      const inspectNode = () => {
        onInspectRef.current({
          kind: 'node',
          id: node.id,
          dmaId: node.dmaId,
          dmaName: dmaNameMap[node.dmaId] ?? node.dmaId,
          title: node.isInlet
            ? `PRV Inlet · ${dmaNameMap[node.dmaId] ?? node.dmaId}`
            : node.isSensor
              ? `Pressure Sensor ${node.id}`
              : `Junction ${node.id}`,
          subtitle: node.isTail
            ? `Critical Tail Pressure Point · ${dmaNameMap[node.dmaId] ?? node.dmaId}`
            : node.isSensor
              ? `5-min sparse pressure logger in ${dmaNameMap[node.dmaId] ?? node.dmaId}`
              : `Distribution junction in ${dmaNameMap[node.dmaId] ?? node.dmaId}`,
          isSensor: node.isSensor,
          isInlet: node.isInlet,
          isTail: node.isTail,
          pressureDropM: typeof dropVal === 'number' ? dropVal : undefined,
          liveHeadM:
            node.dmaId === activeZone
              ? node.isInlet
                ? currentInletP
                : node.isTail
                  ? currentTailP
                  : undefined
              : undefined,
          latlon: node.latlng,
        })
      }

      if (node.isInlet) {
        const showHead = node.dmaId === activeZone && currentInletP > 0 && zoneScope !== 'ALL'
        const html = `<div style="display:inline-flex;align-items:center;gap:4px;background:#0F1B33;color:#fff;border:2px solid #fff;border-radius:999px;padding:2px 7px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 3px 10px rgba(15,27,51,0.32);transform:translate(-85%,-115%);cursor:pointer;opacity:${inFocusedZone ? 1 : 0.45}">
          <span style="width:6px;height:6px;border-radius:999px;background:#38BDF8"></span>
          PRV${showHead ? ` · ${currentInletP.toFixed(1)}m` : ''}
        </div>`
        const m = L.marker(node.latlng, {
          icon: L.divIcon({ className: 'pravah-leaflet-pin', html, iconSize: [0, 0] }),
          zIndexOffset: 500,
        }).addTo(nodeGroup)
        m.bindTooltip(
          `<div style="font-size:11.5px;line-height:1.35">
            <strong>PRV Inlet · ${dmaNameMap[node.dmaId] ?? node.dmaId}</strong><br/>
            <span style="color:#526582">${node.dmaId === activeZone && currentInletP > 0 ? `Inlet Head ${currentInletP.toFixed(1)} m` : 'Zone Pressure Regulator'}</span>
          </div>`,
          { direction: 'top', offset: [0, -8] }
        )
        m.on('click', inspectNode)
      } else if (node.isSensor) {
        const ringColor = highDrop ? '#E11D48' : isSelected ? '#0F1B33' : '#1479FF'
        const tailBadge =
          node.isTail && node.dmaId === activeZone
            ? `<span style="position:absolute;top:16px;right:0;background:${highDrop ? '#E11D48' : '#0F1B33'};color:#fff;border-radius:999px;padding:1px 6px;font-size:9.5px;font-weight:800;box-shadow:0 2px 6px rgba(15,27,51,0.28);white-space:nowrap">Tail ${currentTailP.toFixed(1)}m</span>`
            : ''
        const html = `<div style="position:relative;display:inline-flex;align-items:center;transform:translate(-7px,-7px);cursor:pointer;opacity:${inFocusedZone ? 1 : 0.4}">
          <span style="width:14px;height:14px;border-radius:999px;background:#fff;border:3px solid ${ringColor};box-shadow:0 2px 6px rgba(15,27,51,0.28);display:inline-block"></span>
          ${tailBadge}
        </div>`
        const m = L.marker(node.latlng, {
          icon: L.divIcon({ className: 'pravah-leaflet-pin', html, iconSize: [0, 0] }),
          zIndexOffset: node.isTail ? 600 : 400,
        }).addTo(nodeGroup)
        m.bindTooltip(
          `<div style="font-size:11.5px;line-height:1.35">
            <strong>Sensor ${node.id}</strong>${node.isTail ? ' (Critical Tail)' : ''}<br/>
            <span style="color:#526582">${dmaNameMap[node.dmaId] ?? node.dmaId}${typeof dropVal === 'number' ? ` · ΔP ${dropVal.toFixed(2)} m` : ''}</span>
          </div>`,
          { direction: 'top', offset: [0, -8] }
        )
        m.on('click', inspectNode)
      } else {
        const dot = L.circleMarker(node.latlng, {
          renderer: svgRenderer,
          radius: isSelected ? 6 : 3.5,
          color: isSelected ? '#0F1B33' : '#FFFFFF',
          weight: 1.5,
          fillColor: isSelected ? '#1479FF' : '#94A3B8',
          fillOpacity: inFocusedZone ? 0.9 : 0.28,
        }).addTo(nodeGroup)
        dot.on('click', inspectNode)
      }
    }

    // D. Pulsing Google-Maps-style Leak Hotspots (#1 and #2)
    const resolveCentroid = (pts: [number, number][]): [number, number] | null => {
      if (pts.length === 0) return null
      return [
        pts.reduce((s, p) => s + p[0], 0) / pts.length,
        pts.reduce((s, p) => s + p[1], 0) / pts.length,
      ]
    }

    const finalTop1 = top1Point ?? resolveCentroid(top1AreaPts)
    const finalTop2 = top2Point ?? resolveCentroid(top2AreaPts)

    if (leakActive && finalTop1) {
      const areaLabel = formatAreaLabel(top1AreaId).replace(' Sector', '')
      const html = `<div style="position:relative;transform:translate(-50%,-50%);cursor:pointer;display:flex;flex-direction:column;align-items:center">
        <div style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center">
          <span class="gm-ping-ring" style="position:absolute;inset:-6px;border-radius:999px;background:rgba(225,29,72,0.34)"></span>
          <span style="position:relative;width:24px;height:24px;border-radius:999px;background:#E11D48;border:2.5px solid #fff;color:#fff;font-size:10.5px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(225,29,72,0.45)">#1</span>
        </div>
        <span style="margin-top:3px;background:#E11D48;color:#fff;border:1.5px solid #fff;border-radius:999px;padding:1.5px 7px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 3px 8px rgba(15,27,51,0.28)">
          Leak · ${areaLabel}
        </span>
      </div>`
      const pin = L.marker(finalTop1, {
        icon: L.divIcon({ className: 'pravah-leaflet-pin', html, iconSize: [0, 0] }),
        zIndexOffset: 950,
      }).addTo(hotspotGroup)
      pin.on('click', () => {
        onInspectRef.current({
          kind: 'pipe',
          id: top1PipeId || top1AreaId,
          dmaId: activeZone,
          dmaName: dmaNameMap[activeZone] ?? activeZone,
          title: `${formatAreaLabel(top1AreaId)} · Suspect #1`,
          subtitle: `Highest leak probability branch in ${dmaNameMap[activeZone] ?? activeZone}`,
          areaId: top1AreaId,
          suspectRank: 1,
          estLossLDay: activeEvent?.pravah_est_leak_volume_l_day,
          estLossLHr: activeEvent?.pravah_est_leak_rate_lph,
          similarityPct: activeEvent ? Math.round(activeEvent.pravah_top1_cosine * 100) : undefined,
          latlon: finalTop1,
        })
      })
    }

    if (leakActive && finalTop2) {
      const areaLabel = formatAreaLabel(top2AreaId).replace(' Sector', '')
      const showSubPill = zoneScope !== 'ALL'
      const html = `<div style="position:relative;transform:translate(-50%,-50%);cursor:pointer;display:flex;flex-direction:column;align-items:center">
        <span style="width:20px;height:20px;border-radius:999px;background:#D97706;border:2px solid #fff;color:#fff;font-size:9.5px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(217,119,6,0.4)">#2</span>
        ${showSubPill ? `<span style="margin-top:2px;background:#FFFBEB;color:#9A5200;border:1px solid #F59E0B;border-radius:999px;padding:1px 6px;font-size:9.5px;font-weight:800;white-space:nowrap;box-shadow:0 2px 6px rgba(15,27,51,0.18)">${areaLabel}</span>` : ''}
      </div>`
      const pin2 = L.marker(finalTop2, {
        icon: L.divIcon({ className: 'pravah-leaflet-pin', html, iconSize: [0, 0] }),
        zIndexOffset: 850,
      }).addTo(hotspotGroup)
      pin2.on('click', () => {
        onInspectRef.current({
          kind: 'pipe',
          id: top2PipeId || top2AreaId,
          dmaId: activeZone,
          dmaName: dmaNameMap[activeZone] ?? activeZone,
          title: `${formatAreaLabel(top2AreaId)} · Suspect #2`,
          subtitle: `Secondary inspection branch in ${dmaNameMap[activeZone] ?? activeZone}`,
          areaId: top2AreaId,
          suspectRank: 2,
          latlon: finalTop2,
        })
      })
    }
  }, [
    mapReady,
    theme,
    parsedNetwork,
    zoneScope,
    activeZone,
    currentPhase,
    leakActive,
    top1AreaId,
    top2AreaId,
    top1PipeId,
    top2PipeId,
    sensorDrops,
    currentInletP,
    currentTailP,
    selectedAssetId,
    bundle.localized_events,
    dmaNameMap,
  ])

  const phaseMeta = PHASE_HUD[currentPhase] ?? PHASE_HUD.OFF_EMPTY

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-[22px] border border-[#DCE7F7] bg-[#EAF2FC] shadow-[0_12px_30px_-14px_rgba(18,72,160,0.14)]',
        theme === 'dark' ? 'gis-dark-canvas' : 'gis-daylight-canvas',
        heightClassName
      )}
    >
      {/* Leaflet Live Map Container */}
      <div
        ref={containerRef}
        aria-label="Interactive real-time municipal water distribution map"
        className="relative z-0 h-full w-full"
      />

      {/* Top Google-Maps-Style District Jump Pills & Live Telemetry HUD */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-start">
        <div className="pointer-events-auto flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl border border-white/85 bg-white/94 p-1 shadow-[0_6px_20px_-6px_rgba(15,27,51,0.18)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => onSelectZone('ALL')}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1 text-[11px] font-bold transition-all',
              zoneScope === 'ALL'
                ? 'bg-[#1479FF] text-white shadow-xs'
                : 'text-[#425470] hover:bg-[#F2F6FC] hover:text-[#0F1B33]'
            )}
          >
            All City
          </button>
          {dmaList.map((d) => (
            <button
              key={d.dma_id}
              type="button"
              onClick={() => onSelectZone(d.dma_id as ZoneScope)}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1 text-[11px] font-bold transition-all',
                zoneScope === d.dma_id
                  ? 'bg-[#1479FF] text-white shadow-xs'
                  : 'text-[#425470] hover:bg-[#F2F6FC] hover:text-[#0F1B33]'
              )}
            >
              {d.name}
            </button>
          ))}
          {headerExtra && <div className="ml-0.5 flex shrink-0 items-center">{headerExtra}</div>}
        </div>

        {/* Top-Right Live Telemetry Status HUD (Visible on both mobile & desktop) */}
        <div className="pointer-events-auto inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl border border-white/85 bg-white/94 px-2.5 py-1.5 text-[11px] shadow-[0_6px_20px_-6px_rgba(15,27,51,0.18)] backdrop-blur-md sm:gap-2.5 sm:px-3">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#0F1B33]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: phaseMeta.dot }}
            />
            <span className={phaseMeta.text}>{phaseMeta.label}</span>
          </span>
          {(currentDate || currentTime) && (
            <span className="border-l border-[#E3ECF7] pl-2.5 whitespace-nowrap font-mono-num font-bold text-[#425470]">
              {currentDate ? `${currentDate} · ` : ''}
              {currentTime ?? ''}
            </span>
          )}
          {typeof currentFlowLps === 'number' && (
            <span className="border-l border-[#E3ECF7] pl-2.5 font-mono-num font-extrabold text-[#1479FF]">
              {currentFlowLps.toFixed(1)} L/s
            </span>
          )}
          {isStreaming && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E8FBF3] px-2 py-0.5 text-[10px] font-extrabold text-[#059669]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
              LIVE
            </span>
          )}
        </div>
      </div>

      {/* Bottom-Left Map Theme Switcher (Streets | Satellite | Dark) + Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-0.5 rounded-2xl border border-white/80 bg-white/92 p-1 shadow-[0_6px_20px_-6px_rgba(15,27,51,0.18)] backdrop-blur-md">
          {(['streets', 'satellite', 'dark'] as MapTheme[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTheme(mode)}
              className={cn(
                'rounded-xl px-2.5 py-1 text-[11px] font-bold capitalize transition-all',
                theme === mode
                  ? 'bg-[#0F1B33] text-white shadow-xs'
                  : 'text-[#425470] hover:bg-[#F2F6FC] hover:text-[#0F1B33]'
              )}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto hidden items-center gap-3 rounded-2xl border border-white/80 bg-white/92 px-3 py-1.5 text-[11px] font-semibold text-[#425470] shadow-[0_6px_20px_-6px_rgba(15,27,51,0.18)] backdrop-blur-md md:inline-flex">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-3.5 rounded-full bg-[#1479FF]" />
            Water Pipe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#1479FF] bg-white" />
            Pressure Sensor
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E11D48]" />
            #1 Leak
          </span>
        </div>
      </div>

      {/* Bottom-Right Google-Maps-Style Zoom & Recenter Stack */}
      <div className="pointer-events-auto absolute bottom-3 right-3 z-10 flex flex-col items-center overflow-hidden rounded-2xl border border-white/80 bg-white/92 shadow-[0_6px_20px_-6px_rgba(15,27,51,0.18)] backdrop-blur-md">
        <button
          type="button"
          aria-label="Zoom in map"
          onClick={() => mapRef.current?.zoomIn(0.75)}
          className="flex h-8 w-8 items-center justify-center text-[#0F1B33] transition-colors hover:bg-[#EAF3FF] hover:text-[#1479FF]"
        >
          <Plus className="h-4 w-4" />
        </button>
        <div className="h-px w-5 bg-[#E3ECF7]" />
        <button
          type="button"
          aria-label="Zoom out map"
          onClick={() => mapRef.current?.zoomOut(0.75)}
          className="flex h-8 w-8 items-center justify-center text-[#0F1B33] transition-colors hover:bg-[#EAF3FF] hover:text-[#1479FF]"
        >
          <Minus className="h-4 w-4" />
        </button>
        <div className="h-px w-5 bg-[#E3ECF7]" />
        <button
          type="button"
          aria-label="Fit network to view"
          title={`Recenter map (z${zoomDisplay})`}
          onClick={handleFitView}
          className="flex h-8 w-8 items-center justify-center text-[#1479FF] transition-colors hover:bg-[#EAF3FF]"
        >
          <LocateFixed className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
