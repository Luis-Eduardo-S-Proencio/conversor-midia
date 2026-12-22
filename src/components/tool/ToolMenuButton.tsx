import { LayoutGrid } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router'
import { openedKind, type Category } from '../../app/tool-catalog'
import { pageSections } from '../../app/tool-sections'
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
  const { pathname, search } = useLocation()
  const title = SHEET_TITLE[media]
  const sections = pageSections(media)
  // Uma função com lugar próprio na lista (Word para PDF) é a aberta, e não a ferramenta em que ela mora.
  const address = `${pathname}${search}`
  const current = sections.some((section) => section.tools.some((tool) => tool.to === address)) ? address : pathname

  return (
    <>
      <IconButton icon={LayoutGrid} label="Outras ferramentas" tooltipAlign="end" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
      <BottomSheet open={open} onClose={() => setOpen(false)} title={title} closeLabel="Fechar">
        <nav aria-label={title}>
          <div className="grid gap-5">
            {sections.map((section) => (
              <section key={section.id} aria-label={section.title} className="grid gap-2">
                <h3 className="text-caption text-fg-subtle">{section.title}</h3>
                <ToolList tools={section.tools} currentPath={current} replace raised onNavigate={(tool) => handOffOpenFiles(openedKind(tool), tool.opens)} />
              </section>
            ))}
          </div>
        </nav>
      </BottomSheet>
    </>
  )
}
