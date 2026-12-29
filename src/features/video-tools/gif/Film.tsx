import { useEffect, useRef, useState } from 'react'
import type { FilmView } from '../../../core/video/gif-range'
import { thumbnailCell } from '../../../core/video/timeline'
import { cx } from '../../../components/ui/cx'
import type { Thumbnails } from '../edit/settings'

interface FilmProps {
  sheet?: Thumbnails
  view: FilmView
  duration: number
  className?: string
}

/** Os quadros do vídeo lado a lado, na parte que `view` mostra. Fora do vídeo, o fundo. Só imagem: os controles ficam por cima. */
export function Film({ sheet, view, duration, className }: FilmProps) {
  const root = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = root.current
    if (!element) return
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const scale = size.width / view.span
  const x = (time: number) => (time - view.from) * scale
  const tileWidth = sheet ? (size.height * sheet.width) / sheet.height : 0
  const tiles: number[] = []
  if (tileWidth > 0) {
    const last = Math.min(duration, view.from + view.span)
    for (let index = Math.max(0, Math.floor((view.from * scale) / tileWidth)); (index * tileWidth) / scale < last; index += 1) tiles.push(index)
  }

  return (
    <div ref={root} aria-hidden="true" className={cx('relative overflow-hidden bg-stage', className)}>
      {/* A caixa é o vídeo inteiro: o último quadro termina onde ele termina. */}
      <div className="absolute inset-y-0 overflow-hidden bg-surface-3" style={{ left: x(Math.max(0, view.from)), width: Math.max(0, x(Math.min(duration, view.from + view.span)) - x(Math.max(0, view.from))) }}>
        {sheet &&
          tiles.map((index) => (
            <span
              key={index}
              className="absolute inset-y-0 bg-no-repeat"
              style={{
                left: index * tileWidth - Math.max(0, view.from) * scale,
                width: tileWidth + 0.5,
                backgroundImage: `url(${sheet.url})`,
                backgroundSize: `${tileWidth * sheet.count}px 100%`,
                backgroundPosition: `${-thumbnailCell(((index + 0.5) * tileWidth) / scale, duration, sheet.count) * tileWidth}px 0`,
              }}
            />
          ))}
      </div>
    </div>
  )
}
