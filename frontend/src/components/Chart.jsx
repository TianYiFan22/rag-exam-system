import React, { useEffect, useRef, useState } from 'react'

export default function Chart({ option, height = 300, style }) {
  const containerRef = useRef(null)
  const chartRef = useRef(null)
  const optionRef = useRef(option)
  const [visible, setVisible] = useState(false)

  optionRef.current = option

  useEffect(() => {
    const node = containerRef.current
    if (!node || visible) return undefined
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible || !containerRef.current) return undefined
    let disposed = false
    const handleResize = () => chartRef.current?.resize()
    window.addEventListener('resize', handleResize)
    import('echarts').then((echarts) => {
      if (disposed || !containerRef.current) return
      const chart = echarts.init(containerRef.current)
      chartRef.current = chart
      if (optionRef.current) {
        chart.setOption(optionRef.current, true)
      }
    })
    return () => {
      disposed = true
      window.removeEventListener('resize', handleResize)
      if (chartRef.current) {
        chartRef.current.dispose()
        chartRef.current = null
      }
    }
  }, [visible])

  useEffect(() => {
    if (chartRef.current && option) {
      chartRef.current.setOption(option, true)
    }
  }, [option])

  return <div ref={containerRef} style={{ width: '100%', height, ...style }} />
}
