import { CircleQuestionMark, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { TOOL_HELP } from '../../app/catalog/tool-help'
import { openedAs, toneOf, type ToolEntry } from '../../app/tool-catalog'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { BottomSheet } from '../ui/BottomSheet'
import { IconButton } from '../ui/Button'
import { ToolIcon } from '../ui/ToolIcon'
import { useMediaQuery } from '../ui/useMediaQuery'
import { useModalDialog } from '../ui/useModalDialog'

const LABEL = 'Sobre esta ferramenta'

interface ToolHelpButtonProps {
  tool: ToolEntry
  /** O nome na tela: o da função aberta (PDF para Word) ou o da ferramenta. A explicação é a dele. */
  title: string
  icon?: LucideIcon
  /** Os limites e cuidados desta ferramenta, abaixo da explicação. */
  note?: string
}

/**
 * "?", na barra da ferramenta: o que ela faz, em uma ou duas frases. No computador e no tablet, um cartão logo abaixo do
 * botão; no celular, uma folha que sobe de baixo.
 */
export function ToolHelpButton({ tool, title, icon, note }: ToolHelpButtonProps) {
  const [open, setOpen] = useState(false)
  // A explicação só entra na página na primeira abertura: fechada, seria um texto repetido e escondido.
  const [used, setUsed] = useState(false)
  const phone = useMediaQuery(PHONE_HOME)
  const button = useRef<HTMLSpanElement>(null)
  const text = TOOL_HELP[openedAs(tool, title).id]
  if (!text) return null

  const show = () => {
    setUsed(true)
    setOpen(true)
  }
  const close = () => setOpen(false)
  const mark = <ToolIcon icon={icon ?? tool.icon} tone={toneOf(tool)} size="xl" appOnPhone />
  return (
    <>
      <span ref={button} className="flex">
        <IconButton icon={CircleQuestionMark} label={LABEL} tooltipAlign="end" aria-haspopup="dialog" aria-expanded={open} onClick={show} />
      </span>
      {!used ? null : phone ? (
        <BottomSheet open={open} onClose={close} title={LABEL} closeLabel="Fechar">
          <div className="grid justify-items-center gap-2 px-2 pt-2 pb-4 text-center">
            {mark}
            <h3 className="mt-2 text-section text-fg">{title}</h3>
            <p className="max-w-text text-body text-fg-muted">{text}</p>
            {note && <p className="mt-2 max-w-text border-t border-border pt-4 text-secondary text-fg-subtle">{note}</p>}
          </div>
        </BottomSheet>
      ) : (
        <HelpCard open={open} onClose={close} anchor={button} title={title} text={text} note={note} tone={toneOf(tool)} mark={mark} />
      )}
    </>
  )
}

interface HelpCardProps {
  open: boolean
  onClose: () => void
  anchor: RefObject<HTMLElement | null>
  title: string
  text: string
  note?: string
  tone: ToolEntry['media']
  mark: ReactNode
}

/** O cartão preso ao "?": fecha no ✕, com Esc ou com um clique fora. */
function HelpCard({ open, onClose, anchor, title, text, note, tone, mark }: HelpCardProps) {
  const titleId = useId()
  const textId = useId()
  const { ref, onCancel, onClick } = useModalDialog(open, onClose)

  // Acompanha o botão se a janela mudar de tamanho com o cartão aberto.
  useEffect(() => {
    if (!open) return
    function place() {
      const box = anchor.current?.getBoundingClientRect()
      if (!box) return
      ref.current?.style.setProperty('--help-x', `${box.right}px`)
      ref.current?.style.setProperty('--help-y', `${box.bottom + 8}px`)
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, anchor, ref])

  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-describedby={textId} onCancel={onCancel} onClick={onClick} className="help-dialog">
      <div data-tone={tone} className="help-card grid gap-4 rounded-xl border border-border-strong p-5 text-fg">
        <div className="flex items-start justify-between">
          {mark}
          <IconButton icon={X} label="Fechar" tooltipAlign="end" tooltipSide="above" onClick={onClose} className="-mt-2 -mr-2" />
        </div>
        <div className="grid gap-1.5">
          <h2 id={titleId} className="text-section">
            {title}
          </h2>
          <div id={textId} className="grid gap-3 text-secondary">
            <p className="text-fg-muted">{text}</p>
            {note && <p className="border-t border-border pt-3 text-fg-subtle">{note}</p>}
          </div>
        </div>
      </div>
    </dialog>
  )
}
