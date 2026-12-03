import { useLayoutEffect, useRef, useState } from 'react'
import type { Dimensions } from '../../core/image/resize'

/** Medida de cada pedaço do antes e depois (`DetailTile`): metade do espaço, menos o vão. */
export function useTileSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [tile, setTile] = useState<Dimensions | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => {
      const box = element.querySelector('figure > div')
      if (!box || box.clientWidth === 0) return
      const next = { width: box.clientWidth, height: box.clientHeight }
      setTile((current) => (current?.width === next.width && current.height === next.height ? current : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, tile }
}
