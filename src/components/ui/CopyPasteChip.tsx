import { ClipboardPaste, Copy } from 'lucide-react'
import { useState } from 'react'
import { cx } from './cx'
import { DockChip } from './dock'
import { Icon } from './Icon'

interface CopyPasteChipProps {
  /** O selecionado é o que foi copiado por último: dá para colar. */
  copied: boolean
  disabled?: boolean
  onCopy: () => void
  onPaste: () => void
  /** Sem o nome escrito: na cápsula sobre a foto. */
  iconOnly?: boolean
}

const FACE = 'col-start-1 row-start-1 grid justify-items-center gap-1 transition-[translate,opacity,scale] duration-(--dur-3) ease-(--ease-out) motion-reduce:transition-none'

/** Um botão só para copiar e colar: ao copiar, "Copiar" sobe e "Colar" entra no lugar; ao colar, ou com outro item selecionado, volta. */
export function CopyPasteChip({ copied, disabled, onCopy, onPaste, iconOnly = false }: CopyPasteChipProps) {
  const [said, setSaid] = useState('')
  // Uma colagem para cada cópia (pedido do usuário, 28/12/2026): preso em Colar, ninguém entendia como copiar de novo.
  const [ready, setReady] = useState(false)
  if (ready && !copied) setReady(false)
  const paste = ready && copied
  return (
    <>
      <DockChip
        label={paste ? 'Colar' : 'Copiar'}
        aria-label={paste ? 'Colar' : 'Copiar'}
        disabled={disabled}
        onClick={() => {
          setSaid(paste ? 'Colado. O botão voltou a ser Copiar.' : 'Copiado. O botão agora é Colar.')
          setReady(!paste)
          if (paste) onPaste()
          else onCopy()
        }}
        className={cx('overflow-hidden transition-colors duration-(--dur-3)', iconOnly && 'size-11 min-h-11! min-w-11! rounded-full text-fg! hover:bg-surface-hover', paste && 'bg-accent-soft text-accent!')}
      >
        <span aria-hidden="true" className="grid">
          <span className={cx(FACE, paste && '-translate-y-8 scale-75 opacity-0')}>
            <Icon icon={Copy} />
            {!iconOnly && 'Copiar'}
          </span>
          <span className={cx(FACE, !paste && 'translate-y-8 scale-75 opacity-0')}>
            <Icon icon={ClipboardPaste} />
            {!iconOnly && 'Colar'}
          </span>
        </span>
      </DockChip>
      <span role="status" className="sr-only">
        {said}
      </span>
    </>
  )
}
