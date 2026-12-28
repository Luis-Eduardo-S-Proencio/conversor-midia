import { ClipboardPaste, Copy } from 'lucide-react'
import { useState } from 'react'
import { cx } from './cx'
import { DockChip } from './dock'
import { Icon } from './Icon'

interface CopyPasteChipProps {
  /** O selecionado é o que acabou de ser copiado ou colado: o toque cola. */
  paste: boolean
  disabled?: boolean
  onCopy: () => void
  onPaste: () => void
}

const FACE = 'col-start-1 row-start-1 grid justify-items-center gap-1 transition-[translate,opacity,scale] duration-(--dur-3) ease-(--ease-out) motion-reduce:transition-none'

/** Um botão só para copiar e colar: ao copiar, "Copiar" sobe e "Colar" entra no lugar; com outro item selecionado, volta. */
export function CopyPasteChip({ paste, disabled, onCopy, onPaste }: CopyPasteChipProps) {
  const [said, setSaid] = useState('')
  return (
    <>
      <DockChip
        label={paste ? 'Colar' : 'Copiar'}
        aria-label={paste ? 'Colar' : 'Copiar'}
        disabled={disabled}
        onClick={() => {
          setSaid(paste ? 'Colado.' : 'Copiado. O botão agora é Colar.')
          if (paste) onPaste()
          else onCopy()
        }}
        className={cx('overflow-hidden transition-colors duration-(--dur-3)', paste && 'bg-accent-soft text-accent!')}
      >
        <span aria-hidden="true" className="grid">
          <span className={cx(FACE, paste && '-translate-y-8 scale-75 opacity-0')}>
            <Icon icon={Copy} />
            Copiar
          </span>
          <span className={cx(FACE, !paste && 'translate-y-8 scale-75 opacity-0')}>
            <Icon icon={ClipboardPaste} />
            Colar
          </span>
        </span>
      </DockChip>
      <span role="status" className="sr-only">
        {said}
      </span>
    </>
  )
}
