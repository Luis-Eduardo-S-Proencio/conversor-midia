import { useMemo, useState } from 'react'
import { useUsedTools } from '../../app/recent-tools'
import { CATEGORIES, categoryInfo, type ToolEntry } from '../../app/tool-catalog'
import type { SearchGroup, SearchHit } from '../../app/tool-search'
import { ToolSearch } from '../tool/ToolSearch'
import { Button } from '../ui/Button'
import { useModalDialog } from '../ui/useModalDialog'
import { CATEGORY_ICONS } from './nav-items'

const MAX_RECENT = 4

const toolHit = (tool: ToolEntry): SearchHit => ({ id: tool.id, title: tool.title, description: tool.description, icon: tool.icon, to: tool.to, place: categoryInfo(tool.media).title, category: tool.media })

const CATEGORY_HITS: readonly SearchHit[] = CATEGORIES.map((category) => ({
  id: `categoria-${category.id}`,
  title: category.title,
  description: category.description,
  icon: CATEGORY_ICONS[category.id],
  to: category.to,
  place: category.title,
  category: category.id,
}))

interface SearchPaletteProps {
  open: boolean
  onClose: () => void
}

/**
 * Painel de pesquisa (Ctrl+Espaço, ou o botão de pesquisar do cabeçalho), aberto de qualquer tela: antes de digitar,
 * as ferramentas usadas por último neste aparelho e as categorias; digitando, as ferramentas e funções, juntas pela
 * categoria. A escolhida toma o lugar do painel no histórico (o voltar não o reabre).
 */
export function SearchPalette({ open, onClose }: SearchPaletteProps) {
  const { ref, onCancel, onClick } = useModalDialog(open, onClose)
  const { recent } = useUsedTools()
  // Cada abertura começa com o campo vazio (o painel continua montado durante a saída, para animar).
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((count) => count + 1)
  }

  const suggestions = useMemo<SearchGroup[]>(
    () => [...(recent.length > 0 ? [{ id: 'recentes', title: 'Usadas recentemente', hits: recent.slice(0, MAX_RECENT).map(toolHit) }] : []), { id: 'categorias', title: 'Categorias', hits: CATEGORY_HITS }],
    [recent],
  )

  return (
    <dialog ref={ref} aria-label="Pesquisar ferramentas" onCancel={onCancel} onClick={onClick} className="palette-dialog">
      <div className="palette-panel flex flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface-1 text-fg shadow-3">
        {/* Fechar aqui, antes de a troca de página chegar (ela espera a transição), desfaria o passo do painel no
            histórico e voltaria à tela de antes. O passo trocado pela ferramenta já fecha o painel (useBackDismiss). */}
        <ToolSearch key={session} variant="palette" suggestions={suggestions} replace />
        <div className="flex min-h-12 shrink-0 items-center gap-4 border-t border-border bg-bg-subtle px-4 py-1.5 text-caption text-fg-subtle">
          <span aria-hidden="true" className="hidden items-center gap-4 pointer-fine:flex">
            <span className="flex items-center gap-1.5">
              <kbd className="kbd">↑</kbd>
              <kbd className="kbd">↓</kbd>
              Escolher
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="kbd">Enter</kbd>
              Abrir
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="kbd">Esc</kbd>
              Fechar
            </span>
          </span>
          <Button variant="ghost" size="sm" onClick={onClose} className="ml-auto pointer-fine:hidden">
            Fechar
          </Button>
        </div>
      </div>
    </dialog>
  )
}
