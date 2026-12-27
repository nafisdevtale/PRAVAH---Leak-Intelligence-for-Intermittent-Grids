import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import { Compass, LocateFixed, Map as MapIcon, Minus, Plus, Share2 } from 'lucide-react'
import { SegmentedTabs } from './ui/Primitives'
import type { DmaScope, InspectedEntity, MapEngine } from '../store/usePravahStore'
import type { DemoBundle, HydraulicPhase } from '../types/pravah'

interface NetworkTwinMapProps {
  bundle: DemoBundle
  dmaScope: DmaScope
  activeDma: string
  mapEngine: MapEngine
  onMapEngineChange: (engine: MapEngine) => void
  onSelectDma: (dma: 'DMA-1' | 'DMA-2' | 'DMA-3') => void
  onInspect: (entity: InspectedEntity) => void
  currentPhase: HydraulicPhase
  leakActive: boolean
  top1AreaId: string
  top2AreaId: string
  top1PipeId: string
  top2PipeId: string
  sensorDrops: Record<string, number>
  currentInletP: number
  currentTailP: number
}

interface Point2D {
  x: number
  y: number
}

/** Monotone-chain 2D convex hull for clean DMA boundary polygons. */
function convexHull(points: Point2D[]): Point2D[] {
  if (points.length <= 3) return points
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  const cross = (o: Point2D, a: Point2D, b: Point2D) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

  const lower: Point2D[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper: Point2D[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  upper.pop()
  lower.pop()
  return lower.concat(upper)
}

/** Expand a hull slightly outward from its centroid so boundary nodes sit comfortably inside. */
function expandPolygon(pts: Point2D[], margin: number): Point2D[] {
  if (pts.length === 0) return pts
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
  return pts.map((p) => {
    const dx = p.x - cx
    const dy = p.y - cy
    const len = Math.hypot(dx, dy) || 1
    return { x: p.x + (dx / len) * margin, y: p.y + (dy / len) * margin }
  })
}

const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark'

export function NetworkTwinMap({
  bundle,
  dmaScope,
  activeDma,
  mapEngine,
  onMapEngineChange,
  onSelectDma,
  onInspect,
  currentPhase,
  leakActive,
  top1AreaId,
  top2AreaId,
  top1PipeId,
  top2PipeId,
  sensorDrops,
  currentInletP,
  currentTailP,
}: NetworkTwinMapProps) {
  // Parse pipes & nodes once from network_geojson
  const { pipes, nodes, dmaHullsSvg, dmaHullsGeoJson, allBoundsSvg } = useMemo(() => {
    const pipeList: {
      id: string
      dmaId: string
      areaId: string
      isFeeder: boolean
      x1: number
      y1: number
      x2: number
      y2: number
      mx: number
      my: number
      props: Record<string, unknown>
      coords: [number, number][]
    }[] = []

    const nodeList: {
      id: string
      dmaId: string
      nodeType: string
      x: number
      y: number
      lon: number
      lat: number
      isSensor: boolean
      isInlet: boolean
      isTail: boolean
      props: Record<string, unknown>
    }[] = []

    const byDmaSvg: Record<string, Point2D[]> = {}
    const byDmaLonLat: Record<string, Point2D[]> = {}

    for (const f of bundle.network_geojson.features) {
      const p = f.properties
      if (f.geometry.type === 'LineString') {
        const sxy = (p.start_xy as [number, number]) ?? [0, 0]
        const exy = (p.end_xy as [number, number]) ?? [0, 0]
        // Flip Y so North (+y in metric grid) points upward in SVG coordinates
        const x1 = sxy[0]
        const y1 = -sxy[1]
        const x2 = exy[0]
        const y2 = -exy[1]
        pipeList.push({
          id: String(p.pipe_id ?? ''),
          dmaId: String(p.dma_id ?? ''),
          areaId: String(p.area_id ?? ''),
          isFeeder: p.feature_kind === 'feeder_pipe',
          x1,
          y1,
          x2,
          y2,
          mx: 0.5 * (x1 + x2),
          my: 0.5 * (y1 + y2),
          props: p,
          coords: f.geometry.coordinates,
        })
      } else if (f.geometry.type === 'Point') {
        const nodeType = String(p.node_type ?? 'junction')
        if (nodeType === 'reservoir') continue
        const xy = (p.xy as [number, number]) ?? [0, 0]
        const [lon, lat] = f.geometry.coordinates
        const x = xy[0]
        const y = -xy[1]
        const dmaId = String(p.dma_id ?? '')
        nodeList.push({
          id: String(p.node_id ?? ''),
          dmaId,
          nodeType,
          x,
          y,
          lon,
          lat,
          isSensor: Boolean(p.is_pressure_sensor),
          isInlet: Boolean(p.is_inlet),
          isTail: Boolean(p.is_critical_tail),
          props: p,
        })
        ;(byDmaSvg[dmaId] ??= []).push({ x, y })
        ;(byDmaLonLat[dmaId] ??= []).push({ x: lon, y: lat })
      }
    }

    const hullsSvg = Object.entries(byDmaSvg).map(([dmaId, pts]) => {
      const expanded = expandPolygon(convexHull(pts), 68)
      const minY = Math.min(...expanded.map((pt) => pt.y))
      const avgX = expanded.reduce((s, pt) => s + pt.x, 0) / Math.max(expanded.length, 1)
      return {
        dmaId,
        name: bundle.dma_zones[dmaId]?.name ?? dmaId,
        pointsAttr: expanded.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' '),
        labelX: avgX,
        labelY: minY - 14,
      }
    })

    const hullsGeoJson = {
      type: 'FeatureCollection' as const,
      features: Object.entries(byDmaLonLat).map(([dmaId, pts]) => {
        const expanded = expandPolygon(convexHull(pts), 0.00075)
        const ring = [...expanded, expanded[0]].map((pt) => [pt.x, pt.y])
        return {
          type: 'Feature' as const,
          properties: { dma_id: dmaId, name: bundle.dma_zones[dmaId]?.name ?? dmaId },
          geometry: { type: 'Polygon' as const, coordinates: [ring] },
        }
      }),
    }

    const allX = nodeList.map((n) => n.x)
    const allY = nodeList.map((n) => n.y)
    const bounds = {
      minX: Math.min(...allX) - 110,
      maxX: Math.max(...allX) + 110,
      minY: Math.min(...allY) - 110,
      maxY: Math.max(...allY) + 110,
    }

    return {
      pipes: pipeList,
      nodes: nodeList,
      dmaHullsSvg: hullsSvg,
      dmaHullsGeoJson: hullsGeoJson,
      allBoundsSvg: bounds,
    }
  }, [bundle])

  // ---------------- SCHEMATIC TWIN PAN / ZOOM STATE ----------------
  const svgWrapRef = useRef<HTMLDivElement | null>(null)
  const [cam, setCam] = useState({ tx: 0, ty: 0, scale: 1 })
  const [dragging, setDragging] = useState(false)
  const dragStartRef = useRef({ px: 0, py: 0, tx: 0, ty: 0 })
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [hoveredPipeId, setHoveredPipeId] = useState<string | null>(null)

  const fitSchematicToScope = (targetScope: DmaScope) => {
    const el = svgWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width < 50 || rect.height < 50) return

    const scopedNodes =
      targetScope === 'ALL' ? nodes : nodes.filter((n) => n.dmaId === targetScope)
    if (scopedNodes.length === 0) return

    const pad = targetScope === 'ALL' ? 120 : 105
    const minX = Math.min(...scopedNodes.map((n) => n.x)) - pad
    const maxX = Math.max(...scopedNodes.map((n) => n.x)) + pad
    const minY = Math.min(...scopedNodes.map((n) => n.y)) - pad
    const maxY = Math.max(...scopedNodes.map((n) => n.y)) + pad

    const worldW = Math.max(maxX - minX, 200)
    const worldH = Math.max(maxY - minY, 200)
    const scale = Math.min((rect.width - 48) / worldW, (rect.height - 84) / worldH)
    const cx = 0.5 * (minX + maxX)
    const cy = 0.5 * (minY + maxY)
    setCam({
      scale: Math.max(0.18, Math.min(2.4, scale)),
      tx: rect.width * 0.5 - cx * scale,
      ty: rect.height * 0.48 - cy * scale,
    })
  }

  useEffect(() => {
    if (mapEngine !== 'schematic') return
    fitSchematicToScope(dmaScope)
    const el = svgWrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => fitSchematicToScope(dmaScope))
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dmaScope, mapEngine, nodes])

  const zoomAtCenter = (factor: number) => {
    const el = svgWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.width / 2
    const cy = rect.height / 2
    setCam((prev) => {
      const nextScale = Math.max(0.16, Math.min(3.5, prev.scale * factor))
      const ratio = nextScale / prev.scale
      return {
        scale: nextScale,
        tx: cx - (cx - prev.tx) * ratio,
        ty: cy - (cy - prev.ty) * ratio,
      }
    })
  }

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault()
    const el = svgWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const factor = e.deltaY < 0 ? 1.14 : 0.88
    setCam((prev) => {
      const nextScale = Math.max(0.16, Math.min(3.5, prev.scale * factor))
      const ratio = nextScale / prev.scale
      return {
        scale: nextScale,
        tx: mx - (mx - prev.tx) * ratio,
        ty: my - (my - prev.ty) * ratio,
      }
    })
  }

  // ---------------- MAPLIBRE GL VECTOR MAP ----------------
  const maplibreElRef = useRef<HTMLDivElement | null>(null)
  const maplibreMapRef = useRef<maplibregl.Map | null>(null)
  const [vectorError, setVectorError] = useState<string | null>(null)

  const vectorPipesGeoJson = useMemo(() => {
    return {
      type: 'FeatureCollection' as const,
      features: pipes.map((p) => {
        const isSelected = p.dmaId === activeDma
        const isTop1 = leakActive && isSelected && top1AreaId !== '' && p.areaId === top1AreaId
        const isTop2 = leakActive && isSelected && top2AreaId !== '' && p.areaId === top2AreaId
        return {
          type: 'Feature' as const,
          properties: {
            pipe_id: p.id,
            dma_id: p.dmaId,
            area_id: p.areaId,
            tier: isTop1 ? 'top1' : isTop2 ? 'top2' : isSelected ? 'active' : 'dim',
            is_primary_pipe: p.id === top1PipeId ? 1 : 0,
            raw_props: JSON.stringify(p.props),
          },
          geometry: { type: 'LineString' as const, coordinates: p.coords },
        }
      }),
    }
  }, [pipes, activeDma, leakActive, top1AreaId, top2AreaId, top1PipeId])

  const vectorNodesGeoJson = useMemo(() => {
    return {
      type: 'FeatureCollection' as const,
      features: nodes.map((n) => {
        const pDrop = sensorDrops[n.id] ?? 0
        const isSelected = n.dmaId === activeDma
        const status =
          n.isInlet
            ? 'inlet'
            : n.isSensor
              ? leakActive && isSelected && pDrop >= 0.75
                ? 'sensor_alert'
                : leakActive && isSelected && pDrop >= 0.35
                  ? 'sensor_warn'
                  : 'sensor_ok'
              : 'junction'
        return {
          type: 'Feature' as const,
          properties: {
            node_id: n.id,
            dma_id: n.dmaId,
            status,
            is_selected: isSelected ? 1 : 0,
            raw_props: JSON.stringify(n.props),
          },
          geometry: { type: 'Point' as const, coordinates: [n.lon, n.lat] },
        }
      }),
    }
  }, [nodes, activeDma, leakActive, sensorDrops])

  // Mount MapLibre GL JS only when user toggles to `vector` mode
  useEffect(() => {
    if (mapEngine !== 'vector' || !maplibreElRef.current) return
    setVectorError(null)

    let map: maplibregl.Map | null = null
    try {
      map = new maplibregl.Map({
        container: maplibreElRef.current,
        style: OPENFREEMAP_DARK_STYLE,
        center: [73.864, 18.525],
        zoom: 13.8,
        attributionControl: { compact: true },
      })
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    } catch {
      setVectorError('WebGL unavailable in this browser; switch to Schematic Twin.')
      return
    }

    maplibreMapRef.current = map

    map.on('error', () => {
      setVectorError('Vector basemap unreachable offline — Schematic Twin works 100% locally.')
    })

    map.on('load', () => {
      if (!map) return

      map.addSource('dma-hulls', { type: 'geojson', data: dmaHullsGeoJson })
      map.addSource('pravah-pipes', { type: 'geojson', data: vectorPipesGeoJson })
      map.addSource('pravah-nodes', { type: 'geojson', data: vectorNodesGeoJson })

      map.addLayer({
        id: 'dma-hulls-fill',
        type: 'fill',
        source: 'dma-hulls',
        paint: {
          'fill-color': '#22D3EE',
          'fill-opacity': 0.06,
        },
      })
      map.addLayer({
        id: 'dma-hulls-line',
        type: 'line',
        source: 'dma-hulls',
        paint: {
          'line-color': 'rgba(34, 211, 238, 0.25)',
          'line-width': 1.2,
          'line-dasharray': [4, 3],
        },
      })
      map.addLayer({
        id: 'pipes-base',
        type: 'line',
        source: 'pravah-pipes',
        paint: {
          'line-color': [
            'match',
            ['get', 'tier'],
            'top1',
            '#F43F5E',
            'top2',
            '#FBBF24',
            'active',
            '#22D3EE',
            '#334155',
          ],
          'line-width': [
            'match',
            ['get', 'tier'],
            'top1',
            6,
            'top2',
            4.5,
            'active',
            3.2,
            2,
          ],
          'line-opacity': ['match', ['get', 'tier'], 'dim', 0.45, 0.95],
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      })
      map.addLayer({
        id: 'pipes-top1-halo',
        type: 'line',
        source: 'pravah-pipes',
        filter: ['==', ['get', 'tier'], 'top1'],
        paint: {
          'line-color': '#F43F5E',
          'line-width': 14,
          'line-opacity': 0.28,
          'line-blur': 6,
        },
      })
      map.addLayer({
        id: 'nodes-dots',
        type: 'circle',
        source: 'pravah-nodes',
        paint: {
          'circle-radius': [
            'match',
            ['get', 'status'],
            'inlet',
            7.5,
            'sensor_alert',
            7,
            'sensor_warn',
            6.5,
            'sensor_ok',
            6,
            3.5,
          ],
          'circle-color': [
            'match',
            ['get', 'status'],
            'inlet',
            '#F8FAFC',
            'sensor_alert',
            '#F43F5E',
            'sensor_warn',
            '#FBBF24',
            'sensor_ok',
            '#22D3EE',
            '#64748B',
          ],
          'circle-stroke-width': ['match', ['get', 'status'], 'junction', 1, 2.2],
          'circle-stroke-color': '#090C12',
        },
      })

      map.on('click', 'pipes-base', (e) => {
        const feat = e.features?.[0]
        if (!feat?.properties) return
        const raw = JSON.parse(String(feat.properties.raw_props ?? '{}'))
        onInspect({
          kind: 'pipe',
          id: String(feat.properties.pipe_id),
          dmaId: String(feat.properties.dma_id),
          areaId: String(feat.properties.area_id),
          properties: raw,
        })
      })

      map.on('click', 'nodes-dots', (e) => {
        const feat = e.features?.[0]
        if (!feat?.properties) return
        const raw = JSON.parse(String(feat.properties.raw_props ?? '{}'))
        onInspect({
          kind: 'node',
          id: String(feat.properties.node_id),
          dmaId: String(feat.properties.dma_id),
          properties: raw,
        })
      })

      map.on('mouseenter', 'pipes-base', () => {
        if (map) map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'pipes-base', () => {
        if (map) map.getCanvas().style.cursor = ''
      })
      map.on('mouseenter', 'nodes-dots', () => {
        if (map) map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'nodes-dots', () => {
        if (map) map.getCanvas().style.cursor = ''
      })

      // Fit initial scope cleanly
      const scoped = dmaScope === 'ALL' ? nodes : nodes.filter((n) => n.dmaId === dmaScope)
      if (scoped.length > 0) {
        const b = new maplibregl.LngLatBounds()
        scoped.forEach((n) => b.extend([n.lon, n.lat]))
        map.fitBounds(b, { padding: 64, maxZoom: 15, duration: 0 })
      }
    })

    return () => {
      map?.remove()
      maplibreMapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapEngine])

  // Sync dynamic GeoJSON overlays & bounds into mounted MapLibre instance
  useEffect(() => {
    const map = maplibreMapRef.current
    if (!map || mapEngine !== 'vector' || !map.isStyleLoaded()) return
    const pSrc = map.getSource('pravah-pipes') as maplibregl.GeoJSONSource | undefined
    const nSrc = map.getSource('pravah-nodes') as maplibregl.GeoJSONSource | undefined
    pSrc?.setData(vectorPipesGeoJson)
    nSrc?.setData(vectorNodesGeoJson)

    const scoped = dmaScope === 'ALL' ? nodes : nodes.filter((n) => n.dmaId === dmaScope)
    if (scoped.length > 0) {
      const b = new maplibregl.LngLatBounds()
      scoped.forEach((n) => b.extend([n.lon, n.lat]))
      map.fitBounds(b, { padding: 64, maxZoom: 15, duration: 500 })
    }
  }, [vectorPipesGeoJson, vectorNodesGeoJson, dmaScope, nodes, mapEngine])

  const top1BadgePos = useMemo(() => {
    if (!leakActive) return null
    const p = pipes.find((item) => item.id === top1PipeId)
    return p ? { x: p.mx, y: p.my, label: top1AreaId } : null
  }, [leakActive, pipes, top1PipeId, top1AreaId])

  const flowClass =
    currentPhase === 'FILLING_SURGE'
      ? 'pipe-flow-surge'
      : currentPhase === 'PRESSURIZED'
        ? 'pipe-flow-animated'
        : ''

  return (
    <div className="relative flex h-full min-h-[470px] w-full flex-col overflow-hidden rounded-2xl border border-white/8 bg-[#090C12]">
      {/* Top Floating Map Toolbar */}
      <div className="pointer-events-none absolute left-4 right-4 top-4 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto">
          <SegmentedTabs
            value={mapEngine}
            onValueChange={onMapEngineChange}
            options={[
              {
                value: 'schematic',
                label: 'Schematic Twin',
                icon: <Share2 className="h-3.5 w-3.5" />,
              },
              {
                value: 'vector',
                label: 'Vector Map',
                icon: <MapIcon className="h-3.5 w-3.5" />,
              },
            ]}
          />
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#101522]/90 p-1 backdrop-blur-md">
          {mapEngine === 'schematic' && (
            <>
              <button
                type="button"
                onClick={() => zoomAtCenter(1.25)}
                className="rounded-lg p-1.5 text-[#A3B1C6] transition hover:bg-white/8 hover:text-white"
                title="Zoom in"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => zoomAtCenter(0.8)}
                className="rounded-lg p-1.5 text-[#A3B1C6] transition hover:bg-white/8 hover:text-white"
                title="Zoom out"
              >
                <Minus className="h-4 w-4" />
              </button>
              <div className="mx-0.5 h-4 w-px bg-white/10" />
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (mapEngine === 'schematic') {
                fitSchematicToScope(dmaScope)
              } else if (maplibreMapRef.current) {
                const scoped =
                  dmaScope === 'ALL' ? nodes : nodes.filter((n) => n.dmaId === dmaScope)
                const b = new maplibregl.LngLatBounds()
                scoped.forEach((n) => b.extend([n.lon, n.lat]))
                maplibreMapRef.current.fitBounds(b, { padding: 64, maxZoom: 15, duration: 450 })
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#A3B1C6] transition hover:bg-white/8 hover:text-white"
            title="Refit active view"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Fit
          </button>
        </div>
      </div>

      {/* Engine 1: Default HiDPI Interactive Pan/Zoom SVG Schematic Twin */}
      {mapEngine === 'schematic' ? (
        <div
          ref={svgWrapRef}
          onWheel={handleWheel}
          onDoubleClick={() => zoomAtCenter(1.3)}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('[data-interactive="true"]')) return
            setDragging(true)
            dragStartRef.current = {
              px: e.clientX,
              py: e.clientY,
              tx: cam.tx,
              ty: cam.ty,
            }
          }}
          onPointerMove={(e) => {
            if (!dragging) return
            setCam((prev) => ({
              ...prev,
              tx: dragStartRef.current.tx + (e.clientX - dragStartRef.current.px),
              ty: dragStartRef.current.ty + (e.clientY - dragStartRef.current.py),
            }))
          }}
          onPointerUp={() => setDragging(false)}
          onPointerLeave={() => setDragging(false)}
          className={`schematic-canvas relative h-full w-full flex-1 select-none ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <svg
            className="h-full w-full"
            aria-label="PRAVAH interactive hydraulic schematic twin"
          >
            <g
              transform={`translate(${cam.tx.toFixed(1)}, ${cam.ty.toFixed(1)}) scale(${cam.scale.toFixed(4)})`}
              style={{
                transition: dragging ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* Soft translucent DMA boundary convex hulls */}
              {dmaHullsSvg.map((hull) => {
                const isSelected = hull.dmaId === activeDma
                return (
                  <g key={hull.dmaId}>
                    <polygon
                      points={hull.pointsAttr}
                      fill={isSelected ? 'rgba(34, 211, 238, 0.055)' : 'rgba(148, 163, 184, 0.025)'}
                      stroke={isSelected ? 'rgba(34, 211, 238, 0.28)' : 'rgba(255, 255, 255, 0.08)'}
                      strokeWidth={1.6 / cam.scale}
                      strokeDasharray={`${6 / cam.scale} ${5 / cam.scale}`}
                      className="cursor-pointer transition-opacity"
                      data-interactive="true"
                      onClick={() => onSelectDma(hull.dmaId as 'DMA-1' | 'DMA-2' | 'DMA-3')}
                    />
                    <text
                      x={hull.labelX}
                      y={hull.labelY}
                      textAnchor="middle"
                      fill={isSelected ? '#E2E8F0' : '#64748B'}
                      fontSize={13 / cam.scale}
                      fontWeight={600}
                      fontFamily="Inter, sans-serif"
                      style={{ pointerEvents: 'none' }}
                    >
                      {hull.dmaId} · {hull.name}
                    </text>
                  </g>
                )
              })}

              {/* Pipes: multi-layer HiDPI vector strokes + animated directional flow dashes */}
              {pipes.map((p) => {
                const isSelectedDma = p.dmaId === activeDma
                const isTop1 =
                  leakActive && isSelectedDma && top1AreaId !== '' && p.areaId === top1AreaId
                const isTop2 =
                  leakActive && isSelectedDma && top2AreaId !== '' && p.areaId === top2AreaId
                const isHovered = hoveredPipeId === p.id
                const isActiveWater =
                  isSelectedDma &&
                  (currentPhase === 'FILLING_SURGE' || currentPhase === 'PRESSURIZED')

                const baseStroke = isTop1
                  ? '#F43F5E'
                  : isTop2
                    ? '#FBBF24'
                    : isSelectedDma
                      ? currentPhase === 'OFF_EMPTY'
                        ? '#2A3956'
                        : '#1C6C87'
                      : '#1E293B'

                const width =
                  (isTop1
                    ? p.id === top1PipeId
                      ? 6.5
                      : 5
                    : isTop2
                      ? p.id === top2PipeId
                        ? 5.2
                        : 4.2
                      : isSelectedDma
                        ? 3.4
                        : 2.2) / cam.scale

                return (
                  <g
                    key={p.id}
                    data-interactive="true"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredPipeId(p.id)}
                    onMouseLeave={() => setHoveredPipeId(null)}
                    onClick={() =>
                      onInspect({
                        kind: 'pipe',
                        id: p.id,
                        dmaId: p.dmaId,
                        areaId: p.areaId,
                        properties: p.props,
                      })
                    }
                  >
                    {/* Invisible generous click hit target */}
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke="transparent"
                      strokeWidth={18 / cam.scale}
                    />
                    {/* Top-1 pulsing rose halo */}
                    {isTop1 && (
                      <line
                        x1={p.x1}
                        y1={p.y1}
                        x2={p.x2}
                        y2={p.y2}
                        stroke="#F43F5E"
                        strokeWidth={15 / cam.scale}
                        strokeLinecap="round"
                        className="pipe-leak-halo"
                      />
                    )}
                    {/* Top-2 subtle amber halo */}
                    {isTop2 && (
                      <line
                        x1={p.x1}
                        y1={p.y1}
                        x2={p.x2}
                        y2={p.y2}
                        stroke="#FBBF24"
                        strokeWidth={11 / cam.scale}
                        strokeOpacity={0.22}
                        strokeLinecap="round"
                      />
                    )}
                    {/* Base pipe line */}
                    <line
                      x1={p.x1}
                      y1={p.y1}
                      x2={p.x2}
                      y2={p.y2}
                      stroke={isHovered ? '#F8FAFC' : baseStroke}
                      strokeWidth={isHovered ? width * 1.35 : width}
                      strokeOpacity={isSelectedDma ? 0.96 : 0.45}
                      strokeLinecap="round"
                    />
                    {/* Animated directional water-flow overlay during active phases */}
                    {isActiveWater && !p.isFeeder && (
                      <line
                        x1={p.x1}
                        y1={p.y1}
                        x2={p.x2}
                        y2={p.y2}
                        stroke={
                          isTop1
                            ? '#FFE4E6'
                            : isTop2
                              ? '#FEF3C7'
                              : currentPhase === 'FILLING_SURGE'
                                ? '#FBBF24'
                                : '#22D3EE'
                        }
                        strokeWidth={1.8 / cam.scale}
                        strokeOpacity={isTop1 ? 0.9 : 0.7}
                        strokeLinecap="round"
                        className={flowClass}
                      />
                    )}
                  </g>
                )
              })}

              {/* Junctions, 12 Sparse Pressure Loggers, and PRV Valve Inlets */}
              {nodes.map((n) => {
                const isSelectedDma = n.dmaId === activeDma
                const pDrop = sensorDrops[n.id] ?? 0
                const isHovered = hoveredNodeId === n.id
                const inv = 1 / cam.scale

                if (n.isInlet) {
                  const sz = 11 * inv
                  return (
                    <g
                      key={n.id}
                      data-interactive="true"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredNodeId(n.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      onClick={() =>
                        onInspect({
                          kind: 'node',
                          id: n.id,
                          dmaId: n.dmaId,
                          properties: { ...n.props, live_pressure_m: currentInletP },
                        })
                      }
                    >
                      <rect
                        x={n.x - sz / 2}
                        y={n.y - sz / 2}
                        width={sz}
                        height={sz}
                        rx={3 * inv}
                        fill={isSelectedDma ? '#F8FAFC' : '#475569'}
                        stroke="#22D3EE"
                        strokeWidth={2 * inv}
                      />
                      <text
                        x={n.x}
                        y={n.y - 10 * inv}
                        textAnchor="middle"
                        fill={isSelectedDma ? '#22D3EE' : '#64748B'}
                        fontSize={10.5 * inv}
                        fontWeight={700}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        PRV
                      </text>
                    </g>
                  )
                }

                if (n.isSensor) {
                  const color =
                    leakActive && isSelectedDma && pDrop >= 0.75
                      ? '#F43F5E'
                      : leakActive && isSelectedDma && pDrop >= 0.35
                        ? '#FBBF24'
                        : '#22D3EE'
                  const rOuter = (isSelectedDma ? (isHovered ? 11 : 9) : 6) * inv
                  const rCore = (isSelectedDma ? 4.2 : 2.8) * inv
                  const estNodeP = n.isTail
                    ? currentTailP
                    : Math.max(0, currentInletP - (3.2 + Math.max(0, pDrop)))
                  return (
                    <g
                      key={n.id}
                      data-interactive="true"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredNodeId(n.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      onClick={() =>
                        onInspect({
                          kind: 'node',
                          id: n.id,
                          dmaId: n.dmaId,
                          properties: {
                            ...n.props,
                            live_pressure_m:
                              currentPhase === 'OFF_EMPTY' ? 0 : Number(estNodeP.toFixed(1)),
                            pressure_drop_m: pDrop,
                          },
                        })
                      }
                    >
                      <circle
                        cx={n.x}
                        cy={n.y}
                        r={rOuter}
                        fill="#090C12"
                        stroke={color}
                        strokeWidth={2.2 * inv}
                        strokeOpacity={isSelectedDma ? 0.95 : 0.45}
                      />
                      <circle cx={n.x} cy={n.y} r={rCore} fill={color} />
                      {isSelectedDma && (isHovered || (leakActive && pDrop >= 0.55) || n.isTail) && (
                        <g transform={`translate(${n.x + 12 * inv}, ${n.y - 8 * inv})`}>
                          <rect
                            x={0}
                            y={-11 * inv}
                            width={74 * inv}
                            height={18 * inv}
                            rx={4 * inv}
                            fill="rgba(16, 21, 34, 0.94)"
                            stroke={color}
                            strokeWidth={1 * inv}
                          />
                          <text
                            x={6 * inv}
                            y={1.5 * inv}
                            fill="#F8FAFC"
                            fontSize={10 * inv}
                            fontFamily="JetBrains Mono, monospace"
                            fontWeight={600}
                          >
                            {n.id.split('_')[1]} ·{' '}
                            {currentPhase === 'OFF_EMPTY'
                              ? '0.0m'
                              : `${estNodeP.toFixed(1)}m`}
                          </text>
                        </g>
                      )}
                    </g>
                  )
                }

                // Unmonitored demand junction
                return (
                  <circle
                    key={n.id}
                    cx={n.x}
                    cy={n.y}
                    r={(isHovered ? 6 : 3.6) * inv}
                    fill={isHovered ? '#F8FAFC' : isSelectedDma ? '#64748B' : '#334155'}
                    stroke="#090C12"
                    strokeWidth={1.2 * inv}
                    data-interactive="true"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredNodeId(n.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() =>
                      onInspect({
                        kind: 'node',
                        id: n.id,
                        dmaId: n.dmaId,
                        properties: n.props,
                      })
                    }
                  />
                )
              })}

              {/* Top-1 Floating Callout Pill right beside the primary suspect pipe */}
              {top1BadgePos && (
                <g
                  transform={`translate(${top1BadgePos.x}, ${top1BadgePos.y - 24 / cam.scale})`}
                  style={{ pointerEvents: 'none' }}
                >
                  <rect
                    x={-68 / cam.scale}
                    y={-13 / cam.scale}
                    width={136 / cam.scale}
                    height={22 / cam.scale}
                    rx={6 / cam.scale}
                    fill="#F43F5E"
                  />
                  <text
                    x={0}
                    y={2 / cam.scale}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize={10.5 / cam.scale}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    TOP-1 · {top1BadgePos.label.split('-').slice(-1)[0]}
                  </text>
                </g>
              )}
            </g>
          </svg>
        </div>
      ) : (
        /* Engine 2: Optional MapLibre GL JS HiDPI Vector Map */
        <div className="relative h-full w-full flex-1">
          <div ref={maplibreElRef} className="h-full w-full min-h-[470px]" />
          {vectorError && (
            <div className="absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-xl border border-[#FBBF24]/50 bg-[#101522]/95 px-4 py-2.5 text-[13px] text-[#FBBF24] shadow-xl">
              {vectorError}
            </div>
          )}
        </div>
      )}

      {/* Clean Non-Overlapping Bottom-Left Legend + Click Hint */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-white/10 bg-[#101522]/92 px-3.5 py-2 text-xs text-[#A3B1C6] backdrop-blur-md">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#22D3EE] bg-[#090C12]" />
            Pressure Logger (12/39)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-slate-500" />
            Junction
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#22D3EE] bg-white" />
            PRV Inlet
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-4 rounded bg-[#F43F5E]" />
            Top-1 Suspect
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-4 rounded bg-[#FBBF24]" />
            Top-2 Suspect
          </span>
        </div>

        <div className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-[#101522]/90 px-3 py-2 text-xs text-[#A3B1C6] backdrop-blur-md sm:flex">
          <Compass className="h-3.5 w-3.5 text-[#22D3EE]" />
          Click any pipe or node to inspect · Bounds{' '}
          {Math.round((allBoundsSvg.maxX - allBoundsSvg.minX) / 100) / 10}×
          {Math.round((allBoundsSvg.maxY - allBoundsSvg.minY) / 100) / 10} km
        </div>
      </div>
    </div>
  )
}
