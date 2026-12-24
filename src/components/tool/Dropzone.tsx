import { Plus, Upload } from 'lucide-react'
import { useId, useRef, useState, type DragEvent, type ReactNode, type Ref } from 'react'
import type { Category } from '../../app/tool-catalog'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { useMediaQuery } from '../ui/useMediaQuery'
import { CategoryScene } from './CategoryScene'
import { FilePickerButton } from './FilePickerButton'
import { pasteShortcut } from './usePasteFiles'

/** Colar só abre fotos e vídeos (`usePasteFiles`): nas outras ferramentas, a dica prometeria o que não acontece. */
const PASTEABLE = /\b(image|video)\//

interface DropzoneProps {
  /** A categoria da ferramenta: dá o desenho e as cores no computador. */
  category: Category
  /** Filtro do seletor do sistema (ex.: "image/jpeg,image/png"). Não substitui a validação do conteúdo. */
  accept: string
  onFiles: (files: File[]) => void
  multiple?: boolean
  buttonLabel?: string
  dragLabel?: string
  hint?: ReactNode
  disabled?: boolean
  /** Permite levar o foco ao botão (ex.: ao recomeçar, quando o botão anterior some). */
  buttonRef?: Ref<HTMLButtonElement>
}

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer.types.includes('Files')
}

/**
 * Seleção de arquivos. O botão abre o seletor do sistema (galeria ou arquivos no celular);
 * arrastar e soltar é um atalho para quem usa mouse, e o texto sobre ele só aparece nesse caso.
 * Um painel de vidro (`open-panel`) sobre a luz da categoria (`ToolStage`), escolhido pelo usuário em 24/12/2026. No
 * celular ("Vidro inteiro"), o ícone e os formatos no meio e o botão na largura toda, embaixo. No computador e no tablet
 * ("Cena da categoria"), a frase, os formatos e o botão à esquerda e o desenho da categoria à direita, como na página dela.
 */
export function Dropzone({
  category,
  accept,
  onFiles,
  multiple = true,
  buttonLabel = 'Selecionar arquivos',
  dragLabel = 'Arraste arquivos para cá',
  hint,
  disabled = false,
  buttonRef,
}: DropzoneProps) {
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const hintId = useId()
  const phone = useMediaQuery(PHONE_HOME)

  function deliver(files: File[]) {
    if (files.length === 0) return
    onFiles(multiple ? files : files.slice(0, 1))
  }

  // Contar entradas e saídas evita piscar ao passar sobre elementos internos.
  function handleDragEnter(event: DragEvent) {
    if (disabled || !carriesFiles(event)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }

  function handleDragOver(event: DragEvent) {
    if (disabled || !carriesFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  function handleDragLeave() {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (!disabled) deliver(Array.from(event.dataTransfer.files))
  }

  const zone = {
    onDragEnter: handleDragEnter,
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDrop: handleDrop,
    'data-open-area': '',
    'data-dragover': dragging || undefined,
  }
  const picker = { ref: buttonRef, variant: 'primary', accept, multiple, disabled, onFiles: deliver } as const

  // "Selecionar PDF" já diz o único formato aceito: "PDF." ao lado só repetiria.
  const repeated = typeof hint === 'string' && buttonLabel.endsWith(` ${hint.replace(/\.$/, '')}`)
  const shownHint = repeated ? undefined : hint

  if (phone) {
    return (
      <div {...zone} className="open-panel group flex flex-col gap-4 p-4 text-center">
        <div className="grid flex-1 content-center justify-items-center gap-3.5 px-2">
          <span aria-hidden="true" className="app-icon size-21 rounded-[27px]">
            <Upload size={36} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" focusable="false" />
          </span>
          {shownHint && (
            <p id={hintId} className="max-w-80 text-caption font-normal text-balance text-fg-subtle tabular-nums">
              {shownHint}
            </p>
          )}
        </div>
        <FilePickerButton {...picker} size="lg" icon={Plus} aria-describedby={shownHint ? hintId : undefined} className="w-full rounded-full!">
          {buttonLabel}
        </FilePickerButton>
      </div>
    )
  }

  const paste = category !== 'audio' && PASTEABLE.test(accept)
  return (
    <div
      {...zone}
      data-tone={category}
      className="open-panel group grid content-center items-center gap-x-6 gap-y-8 px-6 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] md:px-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:px-11 xl:grid-cols-[minmax(0,1fr)_minmax(0,33rem)] xl:px-16"
    >
      <div className="grid justify-items-start gap-4">
        <p className="text-hero text-balance text-fg">
          {/* Na tela de toque não há o que arrastar. */}
          <span className="pointer-coarse:hidden">{dragging ? 'Solte para abrir' : dragLabel}</span>
          <span className="pointer-fine:hidden">{dragLabel.replace(/^Arraste (.+) para cá$/, 'Abra $1')}</span>
        </p>
        {shownHint && (
          <p id={hintId} className="max-w-100 text-secondary text-balance text-fg-muted tabular-nums">
            {shownHint}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-4.5 gap-y-2.5">
          <FilePickerButton {...picker} size="lg" icon={Plus} aria-describedby={shownHint ? hintId : undefined} className="rounded-full!">
            {buttonLabel}
          </FilePickerButton>
          {paste && (
            <p className="text-secondary text-fg-muted pointer-coarse:hidden">
              ou cole com <kbd className="kbd">{pasteShortcut()}</kbd>
            </p>
          )}
        </div>
      </div>
      <CategoryScene category={category} className="scene max-md:order-first max-md:max-w-76 max-md:justify-self-center" />
    </div>
  )
}
