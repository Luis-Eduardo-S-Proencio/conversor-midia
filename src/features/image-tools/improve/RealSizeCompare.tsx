import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CompareDivider } from '../../../components/tool/CompareSlider'
import { DetailMap, type Center } from '../../../components/tool/DetailParts'
import { BusyNote } from '../../../components/ui/BusyNote'
import { DETAIL_CENTER, clampCenter, detailArea } from '../../../core/image/detail'
import type { Dimensions } from '../../../core/image/resize'

interface RealSizeCompareProps {
  /** O arquivo original, mostrado do tamanho do resultado; sem ele (ou num formato que o navegador não abre), a prévia. */
  file: File | undefined
  previewUrl: string
  resultUrl: string
  name: string
}

/**
 * Antes e depois em tamanho real, com a divisória que se arrasta. Encolhidas para caber na tela, a original e a
 * melhorada ficam quase iguais: a diferença está nos pixels que a tela joga fora. Aqui o resultado aparece com um pixel
 * dele por ponto da tela, e a original, esticada até o mesmo tamanho; a imagem inteira, em cima, escolhe a parte.
 */
export function RealSizeCompare({ file, previewUrl, resultUrl, name }: RealSizeCompareProps) {
  const pane = useRef<HTMLDivElement>(null)
  const original = useRef<HTMLImageElement>(null)
  const [center, setCenter] = useState<Center>(DETAIL_CENTER)
  const [position, setPosition] = useState(50)
  const [size, setSize] = useState<Dimensions>()
  const [room, setRoom] = useState<Dimensions>()

  // O original no lugar da prévia, que é menor: a URL temporária nasce e é liberada aqui.
  useEffect(() => {
    const image = original.current
    if (!image || !file) return
    const url = URL.createObjectURL(file)
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  useLayoutEffect(() => {
    const element = pane.current
    if (!element) return
    const measure = () => {
      const next = { width: element.clientWidth, height: element.clientHeight }
      if (next.width > 0) setRoom((current) => (current?.width === next.width && current.height === next.height ? current : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const area = size && room ? detailArea(size, { ...center, ...room }) : undefined
  // Menor que o quadro, a imagem fica no meio dele.
  const place = size && room && area ? { width: size.width, height: size.height, left: Math.max(0, (room.width - size.width) / 2) - area.x, top: Math.max(0, (room.height - size.height) / 2) - area.y } : undefined

  return (
    <div className="grid min-w-0 gap-3">
      {size && area && (
        <DetailMap src={previewUrl} alt={`Original inteira: ${name}`} size={size} area={area} center={center} onMove={(next) => setCenter(clampCenter(next, size, area))} />
      )}
      <div ref={pane} role="group" aria-label="Antes e depois em tamanho real" className="relative h-[44dvh] min-h-56 overflow-hidden rounded-lg border border-border bg-bg select-none">
        {!size && (
          <div className="grid size-full place-items-center">
            <BusyNote className="text-caption">Abrindo…</BusyNote>
          </div>
        )}
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
          <img
            ref={original}
            src={previewUrl}
            alt={`Antes: ${name}`}
            draggable={false}
            // HEIC e TIFF, fora do Safari: fica a prévia, que o Worker já abriu.
            onError={(event) => {
              if (event.currentTarget.src !== previewUrl) event.currentTarget.src = previewUrl
            }}
            className="absolute max-w-none bg-checker"
            style={place ?? { visibility: 'hidden' }}
          />
        </div>
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 0 0 ${position}%)` }}>
          <img
            src={resultUrl}
            alt={`Depois: ${name}`}
            draggable={false}
            onLoad={(event) => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            className="absolute max-w-none bg-checker"
            style={place ?? { visibility: 'hidden' }}
          />
        </div>
        {size && <CompareDivider position={position} onChange={setPosition} />}
      </div>
      <p className="text-xs text-fg-subtle">Em tamanho real. Arraste a divisória para comparar. Toque na imagem de cima ou arraste a marca para ver outra parte.</p>
    </div>
  )
}
