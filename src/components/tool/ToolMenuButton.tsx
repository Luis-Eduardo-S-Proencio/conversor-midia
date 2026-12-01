import { LayoutGrid } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router'
import { categoryInfo, openedKind, toolsInGroup, type Category } from '../../app/tool-catalog'
import { handOffOpenFiles } from '../../features/shared/file-handoff'
import { BottomSheet } from '../ui/BottomSheet'
import { IconButton } from '../ui/Button'
import { ToolList } from './ToolList'

const SHEET_TITLE: Record<Category, string> = {
  image: 'Ferramentas de imagem',
  video: 'Ferramentas de vídeo',
  document: 'Ferramentas de PDF e documentos',
  audio: 'Ferramentas de áudio',
  utility: 'Utilitários',
}

/**
 * "Outras ferramentas", na barra da ferramenta: painel com as ferramentas do mesmo tipo (a atual marcada).
 * Indo para outra, os arquivos abertos vão junto, e ela toma o lugar do painel no histórico.
 */
export function ToolMenuButton({ media }: { media: Category }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const title = SHEET_TITLE[media]

  return (
    <>
      <IconButton icon={LayoutGrid} label="Outras ferramentas" tooltipAlign="end" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
      <BottomSheet open={open} onClose={() => setOpen(false)} title={title} closeLabel="Fechar">
        <nav aria-label={title}>
          <div className="grid gap-5">
            {categoryInfo(media).groups.map((group) => (
              <section key={group.id} aria-label={group.title} className="grid gap-2">
                <h3 className="text-caption text-fg-subtle">{group.title}</h3>
                <ToolList tools={toolsInGroup(media, group.id)} currentPath={pathname} replace raised onNavigate={(tool) => handOffOpenFiles(openedKind(tool))} />
              </section>
            ))}
          </div>
        </nav>
      </BottomSheet>
    </>
  )
}
