import { Slider } from '../../../components/ui/Slider'
import type { FramePlan } from '../../../core/image/photo-edit'
import type { Box, Point } from '../../../core/image/photo-elements'

interface PlaceFieldsProps {
  plan: FramePlan
  box: Box
  onMove: (to: Point, group: string) => void
  /** Sem isto, só o lugar muda por aqui (o texto tem o próprio tamanho). */
  onResize?: (box: Box, group: string) => void
}

const percent = (value: number) => `${value}%`
const share = (value: number, total: number) => Math.round((value / total) * 100)

/** Lugar e tamanho sem arrastar (WCAG 2.5.7), em porcentagem da imagem. */
export function PlaceFields({ plan: { output }, box, onMove, onResize }: PlaceFieldsProps) {
  return (
    <>
      <Slider label="Posição horizontal" value={share(box.x, output.width)} formatValue={percent} onChange={(value) => onMove({ x: (value / 100) * output.width, y: box.y }, 'x')} />
      <Slider label="Posição vertical" value={share(box.y, output.height)} formatValue={percent} onChange={(value) => onMove({ x: box.x, y: (value / 100) * output.height }, 'y')} />
      {onResize && (
        <>
          <Slider label="Largura" min={1} value={share(box.width, output.width)} formatValue={percent} onChange={(value) => onResize({ ...box, width: (value / 100) * output.width }, 'largura')} />
          <Slider label="Altura" min={1} value={share(box.height, output.height)} formatValue={percent} onChange={(value) => onResize({ ...box, height: (value / 100) * output.height }, 'altura')} />
        </>
      )}
    </>
  )
}
