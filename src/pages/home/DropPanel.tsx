import { AudioLines, FileText, Film, Image as ImageIcon, type LucideIcon } from 'lucide-react'
import { useRef, type CSSProperties } from 'react'
import type { Category } from '../../app/tool-catalog'
import { cx } from '../../components/ui/cx'
import { ToolIcon } from '../../components/ui/ToolIcon'
import { OPEN_ACCEPT } from '../../features/open/accept'

interface DropPanelProps {
  onFiles: (files: File[]) => void
  /** Arquivo arrastado sobre a página: o contorno fica no acento e o leque se abre. */
  dragging: boolean
  className?: string
}

/** O leque de arquivos: um de cada tipo que o site abre, na cor da categoria, com a extensão de exemplo. */
const FAN: readonly { tone: Category; icon: LucideIcon; label: string; x: string; r: string }[] = [
  { tone: 'image', icon: ImageIcon, label: 'JPG', x: '-6.5rem', r: '-14deg' },
  { tone: 'video', icon: Film, label: 'MP4', x: '-2.25rem', r: '-5deg' },
  { tone: 'document', icon: FileText, label: 'PDF', x: '2.25rem', r: '5deg' },
  { tone: 'audio', icon: AudioLines, label: 'MP3', x: '6.5rem', r: '14deg' },
]

/**
 * Computador: área grande de soltar arquivos, ao lado do título, com um leque de arquivos que se abre sob o
 * ponteiro e quando um arquivo é arrastado. Clicar também abre o seletor; soltar funciona em qualquer ponto da página.
 */
export function DropPanel({ onFiles, dragging, className }: DropPanelProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        data-dragover={dragging || undefined}
        onClick={() => input.current?.click()}
        className={cx('drop-target group grid min-h-80 place-items-center overflow-hidden rounded-2xl px-8 py-10 text-center shadow-lift', className)}
      >
        <span className="grid justify-items-center gap-7">
          <span aria-hidden="true" className="relative grid h-28 w-72 place-items-center">
            {FAN.map((file) => (
              <span
                key={file.tone}
                data-tone={file.tone}
                style={{ '--x': file.x, '--r': file.r } as CSSProperties}
                className="fan-card absolute grid h-26 w-20 content-between justify-items-start rounded-lg border border-border-strong bg-surface-2 p-2.5 shadow-2"
              >
                <ToolIcon icon={file.icon} tone={file.tone} size="sm" />
                <span className="text-caption font-semibold tracking-wide text-accent">{file.label}</span>
              </span>
            ))}
          </span>
          <span className="grid gap-1">
            <span className="text-section text-fg">Solte um arquivo aqui</span>
            <span className="text-secondary text-fg-muted">ou clique para escolher no computador</span>
          </span>
          <span className="text-caption font-normal text-fg-subtle">Imagens, vídeos, áudios, PDF, Word, Excel e PowerPoint.</span>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept={OPEN_ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          if (files.length > 0) onFiles(files)
          event.currentTarget.value = ''
        }}
      />
    </>
  )
}
