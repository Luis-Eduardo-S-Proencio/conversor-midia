import { AudioLines, FileText, Film, Image as ImageIcon, type LucideIcon } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { Category } from '../../app/tool-catalog'
import { ToolIcon } from '../../components/ui/ToolIcon'

/** Um arquivo de cada tipo que o site abre, na cor da categoria, com a extensão de exemplo. */
const FAN: readonly { tone: Category; icon: LucideIcon; label: string; x: string; r: string }[] = [
  { tone: 'image', icon: ImageIcon, label: 'JPG', x: '-6.75rem', r: '-13deg' },
  { tone: 'video', icon: Film, label: 'MP4', x: '-2.3rem', r: '-4.5deg' },
  { tone: 'document', icon: FileText, label: 'PDF', x: '2.3rem', r: '4.5deg' },
  { tone: 'audio', icon: AudioLines, label: 'MP3', x: '6.75rem', r: '13deg' },
]

/** O leque de arquivos do Início do computador. O painel em volta é o `group`: sob o ponteiro, o leque se abre. */
export function FileFan() {
  return (
    <span aria-hidden="true" className="relative grid h-32 w-80 max-w-full place-items-center max-sm:scale-80">
      {FAN.map((file) => (
        <span
          key={file.tone}
          data-tone={file.tone}
          style={{ '--x': file.x, '--r': file.r } as CSSProperties}
          className="fan-card glass-rim absolute grid h-29 w-22 content-between justify-items-start rounded-[18px] p-2.5"
        >
          <ToolIcon icon={file.icon} tone={file.tone} size="sm" />
          <span className="text-caption font-semibold text-tone">{file.label}</span>
        </span>
      ))}
    </span>
  )
}
