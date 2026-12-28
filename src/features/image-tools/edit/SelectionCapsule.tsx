import { PenLine, Trash2 } from 'lucide-react'
import { IconButton } from '../../../components/ui/Button'
import { CopyPasteChip } from '../../../components/ui/CopyPasteChip'

interface SelectionCapsuleProps {
  /** O que está selecionado: "Texto 1", "2 elementos". */
  name: string
  /** Só num texto. */
  onWrite?: () => void
  /** Copiar vale para elementos; a marca d’água só se exclui. */
  copy?: { copied: boolean; onCopy: () => void; onPaste: () => void }
  onRemove: () => void
}

/** Escrever, Copiar ou Colar e Excluir sobre a foto do celular, sempre à vista, como o zoom do outro lado. */
export function SelectionCapsule({ name, onWrite, copy, onRemove }: SelectionCapsuleProps) {
  return (
    // Escrevendo num texto, tocar aqui não tira o foco dele: o teclado sairia no meio do toque.
    <div role="group" aria-label={`Na foto: ${name}`} onMouseDown={(event) => event.preventDefault()} className="absolute bottom-2 left-2 z-10 max-[22rem]:left-0 flex items-center rounded-full border border-border bg-surface-1 p-0.5 shadow-sm">
      {onWrite && <IconButton icon={PenLine} label="Escrever" tooltipSide="above" tooltipAlign="start" onClick={onWrite} className="rounded-full" />}
      {copy && <CopyPasteChip iconOnly {...copy} />}
      <IconButton icon={Trash2} label="Excluir" tooltipSide="above" onClick={onRemove} className="rounded-full text-danger!" />
    </div>
  )
}
