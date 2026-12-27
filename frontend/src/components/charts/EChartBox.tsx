import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'

interface EChartBoxProps {
  option: echarts.EChartsOption
  height?: number | string
  className?: string
  onPointClick?: (params: unknown) => void
}

/**
 * HiDPI Retina-crisp Apache ECharts container with automatic ResizeObserver support.
 */
export function EChartBox({
  option,
  height = 300,
  className = '',
  onPointClick,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const instance = echarts.init(el, undefined, {
      renderer: 'canvas',
      devicePixelRatio: Math.max(window.devicePixelRatio || 1, 2),
    })
    chartRef.current = instance

    const observer = new ResizeObserver(() => {
      instance.resize()
    })
    observer.observe(el)

    return () => {
      observer.disconnect()
      instance.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const instance = chartRef.current
    if (!instance) return
    instance.setOption(option, { notMerge: true, lazyUpdate: true })
  }, [option])

  useEffect(() => {
    const instance = chartRef.current
    if (!instance || !onPointClick) return
    instance.on('click', onPointClick)
    return () => {
      instance.off('click', onPointClick)
    }
  }, [onPointClick])

  return (
    <div
      ref={containerRef}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      className={`w-full ${className}`}
    />
  )
}
