import { Plus, Upload } from 'lucide-react'
import { useId, useRef, useState, type DragEvent, type ReactNode, type Ref } from 'react'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { useMediaQuery } from '../ui/useMediaQuery'
import { FilePickerButton } from './FilePickerButton'

interface DropzoneProps {
  /** Filtro do seletor do sistema (ex.: "image/jpeg,image/png"). Não substitui a validação do conteúdo. */
  accept: string
  onFiles: (files: File[]) => void
  multiple?: boolean
  buttonLabel?: string
  dragLabel?: string
  hint?: ReactNode
  disabled?: boolean
  className?: string
  /** Permite levar o foco ao botão (ex.: ao recomeçar, quando o botão anterior some). */
  buttonRef?: Ref<HTMLButtonElement>
  /** Botão maior, como a entrada principal da página inicial. */
  size?: 'md' | 'lg'
}

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer.types.includes('Files')
}

/**
 * Seleção de arquivos. O botão abre o seletor do sistema (galeria ou arquivos no celular);
 * arrastar e soltar é um atalho para quem usa mouse, e o texto sobre ele só aparece nesse caso.
 * No celular, um painel de vidro (`open-panel`) sobre a luz da categoria (`ToolStage`): o ícone e os formatos no meio e
 * o botão na largura toda, embaixo (24/12/2026, escolhido pelo usuário).
 */
export function Dropzone({
  accept,
  onFiles,
  multiple = true,
  buttonLabel = 'Selecionar arquivos',
  dragLabel = 'Arraste arquivos para cá',
  hint,
  disabled = false,
  className,
  buttonRef,
  size = 'md',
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

  if (phone) {
    // "Selecionar PDF" já diz o único formato aceito: "PDF." embaixo do ícone só repetiria.
    const repeated = typeof hint === 'string' && buttonLabel.endsWith(` ${hint.replace(/\.$/, '')}`)
    const shownHint = repeated ? undefined : hint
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

  return (
    <div
      {...zone}
      className={cx(
        // Superfície plana com borda; com o arquivo por cima, o contorno fica no acento.
        'drop-target group grid min-h-56 content-center justify-items-center gap-4 rounded-xl px-5 py-10 text-center',
        className,
      )}
    >
      {/* O desenho na cor da categoria (a mesma do ícone na barra da ferramenta: identidade); com um arquivo por cima,
          sólido no roxo da marca (a ação de soltar). */}
      <span
        aria-hidden="true"
        className="tone-tile grid size-14 place-items-center rounded-2xl transition-[background-color,color,box-shadow,scale] duration-(--dur-2) ease-out group-data-dragover:scale-105 group-data-dragover:bg-accent-solid group-data-dragover:text-on-accent"
      >
        <Icon icon={Upload} size="lg" />
      </span>
      <p className="hidden text-label text-fg pointer-fine:block">{dragging ? 'Solte para abrir' : dragLabel}</p>
      <FilePickerButton {...picker} size={size} aria-describedby={hint ? hintId : undefined}>
        {buttonLabel}
      </FilePickerButton>
      {hint && (
        <p id={hintId} className="text-caption font-normal text-fg-subtle tabular-nums">
          {hint}
        </p>
      )}
    </div>
  )
}
