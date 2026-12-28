import { useEffect, type MouseEvent } from 'react'
import { Button } from '../../../components/ui/Button'

/** A cor de um ponto da prévia (sem os elementos), de 0 a 1 na largura e na altura; `null` numa parte transparente. */
function colorAt(bitmap: ImageBitmap, x: number, y: number): string | null {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
  const context = canvas.getContext('2d')
  if (!context) return null
  const inside = (share: number, side: number) => Math.min(side - 1, Math.max(0, Math.floor(share * side)))
  context.drawImage(bitmap, -inside(x, bitmap.width), -inside(y, bitmap.height))
  const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(0, 0, 1, 1).data
  return alpha === 0 ? null : `#${[red, green, blue].map((value) => value.toString(16).padStart(2, '0')).join('')}`
}

interface ColorPickerProps {
  bitmap: ImageBitmap
  onPick: (color: string) => void
  onEnd: () => void
}

/** Cobre a foto enquanto o conta-gotas espera: o toque vira cor, e não seleciona nem move nada. */
export function ColorPickArea({ bitmap, onPick, onEnd }: ColorPickerProps) {
  useEffect(() => {
    const stop = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onEnd()
    }
    // Antes da barra e do editor, que também fecham algo com Esc.
    window.addEventListener('keydown', stop, true)
    return () => window.removeEventListener('keydown', stop, true)
  }, [onEnd])

  function choose(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const color = colorAt(bitmap, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
    if (color) onPick(color)
    onEnd()
  }
  return <div data-color-pick="" onPointerDown={(event) => event.stopPropagation()} onClick={choose} className="absolute inset-0 z-10 cursor-crosshair" />
}

export function ColorPickNote({ onEnd }: Pick<ColorPickerProps, 'onEnd'>) {
  return (
    <div className="pointer-events-none absolute top-2 left-1/2 z-10 flex w-max max-w-full -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-surface-1 py-0.5 pr-0.5 pl-4 shadow-sm">
      <p role="status" className="text-secondary font-medium text-fg">
        Toque na cor da foto
      </p>
      <Button variant="ghost" onClick={onEnd} className="pointer-events-auto rounded-full">
        Cancelar
      </Button>
    </div>
  )
}
