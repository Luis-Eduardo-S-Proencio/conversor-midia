import { useState, type ReactNode, type Ref } from 'react'
import { SegmentedControl } from '../ui/SegmentedControl'

type View = 'result' | 'original' | 'overlay'

const OPTIONS: ReadonlyArray<{ value: View; label: string }> = [
  { value: 'result', label: 'Resultado' },
  { value: 'original', label: 'Original' },
  // Curto para caber numa linha no celular, ao lado de "Resultado" e "Original" (a divisória que se arrasta).
  { value: 'overlay', label: 'Comparar' },
]

interface CompareViewProps {
  /** O resultado (imagem ou vídeo), mostrado primeiro. */
  result: ReactNode
  original: ReactNode
  /**
   * Antes e depois sobrepostos, com a divisória que se arrasta (imagem com a mesma moldura antes e
   * depois). Sem isso, só "Resultado" e "Original".
   */
  overlay?: ReactNode
  /** Começar pela comparação, onde o que muda só se vê de perto. */
  startWithOverlay?: boolean
  /** Muda a cada resultado novo: a vista volta para a do começo. */
  resultKey: string
  /** Para levar a pessoa até aqui (ex.: botão "Ver resultado", no painel do resultado, quando ele fica abaixo da prévia). */
  containerRef?: Ref<HTMLDivElement>
}

/**
 * Depois de processar: o resultado e, com um toque, o original, para a pessoa decidir se ficou bom
 * antes de baixar. Só o selecionado fica na página (um vídeo de cada vez, sem dois tocando).
 */
export function CompareView({ result, original, overlay, startWithOverlay = false, resultKey, containerRef }: CompareViewProps) {
  const [choice, setChoice] = useState<{ key: string; view: View }>()
  const view = choice?.key === resultKey ? choice.view : startWithOverlay && overlay ? 'overlay' : 'result'

  return (
    <div ref={containerRef} className="grid scroll-mt-20 gap-3">
      <SegmentedControl
        label="Mostrar"
        options={overlay ? OPTIONS : OPTIONS.filter((option) => option.value !== 'overlay')}
        value={view}
        onChange={(next) => setChoice({ key: resultKey, view: next })}
      />
      {view === 'result' ? result : view === 'original' ? original : overlay}
    </div>
  )
}
