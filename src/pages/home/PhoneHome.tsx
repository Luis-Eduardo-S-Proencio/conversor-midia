import { History, LayoutGrid, Plus, Star, type LucideIcon } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { ALL_TOOLS, CATEGORIES, FEATURED_TOOLS, type Category, type CategoryInfo, type ToolEntry } from '../../app/tool-catalog'
import { toolsOnPage } from '../../app/tool-sections'
import { Container } from '../../components/layout/Container'
import { CATEGORY_ICONS } from '../../components/layout/nav-items'
import { FilePickerButton } from '../../components/tool/FilePickerButton'
import { ToolApps } from '../../components/tool/ToolApps'
import { ToolSearch } from '../../components/tool/ToolSearch'
import { Icon } from '../../components/ui/Icon'
import { riseIndex } from '../../components/ui/rise-index'
import { SegmentedControl, type SegmentedOption } from '../../components/ui/SegmentedControl'
import { OPEN_ACCEPT } from '../../features/open/accept'

/** Quantas entram em "Suas ferramentas": duas linhas de quatro. */
const PERSONAL = 8

type Filter = 'all' | Category

/**
 * Cada ferramenta fica num painel só, o do tipo de arquivo que ela abre (a cor do ícone): Extrair cores e Reparar
 * PDF, que a página dos Utilitários também mostra, ficam nas Imagens e no PDF. As funções mostradas fora (PDF para
 * imagem, nas Imagens) continuam: não estão em nenhum outro painel.
 */
const panelTools = (category: Category): readonly ToolEntry[] => toolsOnPage(category).filter((tool) => !ALL_TOOLS.includes(tool) || tool.media === category)

function FilterLabel({ icon, tone, children }: { icon: LucideIcon; tone?: Category; children: ReactNode }) {
  return (
    <span data-tone={tone} className="flex items-center gap-1.5 whitespace-nowrap">
      <Icon icon={icon} size="sm" className={tone && 'text-tone-fill'} />
      {children}
    </span>
  )
}

const FILTERS: readonly SegmentedOption<Filter>[] = [
  { value: 'all', label: <FilterLabel icon={LayoutGrid}>Todas</FilterLabel> },
  ...CATEGORIES.map((category) => ({
    value: category.id,
    label: (
      <FilterLabel icon={CATEGORY_ICONS[category.id]} tone={category.id}>
        {category.short}
      </FilterLabel>
    ),
  })),
]

/** Título de um grupo: o emblema, o nome e, nas categorias, quantas ferramentas há. */
function GroupHeading({ id, emblem, title, note }: { id: string; emblem: ReactNode; title: string; note?: string }) {
  return (
    <div className="flex min-h-12 items-center gap-3">
      {emblem}
      <h2 id={id} className="text-section text-fg">
        {title}
      </h2>
      {note && <span className="text-caption whitespace-nowrap text-fg-subtle tabular-nums max-sm:hidden">{note}</span>}
    </div>
  )
}

/** Prateleira acima das categorias: as ferramentas da pessoa ou, num aparelho sem uso, as escolhidas a dedo. */
function Shelf({ title, icon, tools }: { title: string; icon: LucideIcon; tools: readonly ToolEntry[] }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="shelf rise-in grid gap-1 rounded-2xl px-2.5 pt-2 pb-4 sm:px-5 sm:pb-5" style={riseIndex(2)}>
      <GroupHeading
        id={id}
        title={title}
        emblem={
          <span aria-hidden="true" className="grid size-8.5 shrink-0 place-items-center rounded-[10px] border border-border-strong bg-surface-3 text-fg">
            <Icon icon={icon} size="sm" />
          </span>
        }
      />
      <ToolApps tools={tools} labelledBy={id} />
    </section>
  )
}

/** Uma categoria num painel, com um toque da cor dela no canto e as ferramentas dela. */
function CategoryPanel({ category, index }: { category: CategoryInfo; index: number }) {
  const id = useId()
  const tools = panelTools(category.id)
  const Glyph = CATEGORY_ICONS[category.id]
  return (
    <section aria-labelledby={id} data-tone={category.id} className="tone-panel rise-in grid content-start gap-1 rounded-xl px-2.5 pt-2 pb-4 sm:px-5 sm:pb-5" style={riseIndex(index)}>
      <GroupHeading
        id={id}
        title={category.title}
        note={`${tools.length} ferramentas`}
        emblem={
          <span aria-hidden="true" className="app-icon size-8.5 shrink-0 rounded-[10px]">
            <Glyph size={18} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" focusable="false" />
          </span>
        }
      />
      <ToolApps tools={tools} labelledBy={id} />
    </section>
  )
}

interface PhoneHomeProps {
  /** As ferramentas da pessoa neste aparelho, as mais abertas primeiro. */
  personal: readonly ToolEntry[]
  alert: ReactNode
  onFiles: (files: File[]) => void
}

/**
 * Início no celular, em pé ou deitado (escolhido pelo usuário entre protótipos em 14/12/2026): o nome do site, a pesquisa e "Abrir
 * arquivo"; embaixo, um filtro por categoria, a prateleira (as ferramentas da pessoa ou os destaques) e um painel
 * por categoria, com as ferramentas como aplicativos. Sem "Ver tudo": as abas de baixo levam às categorias.
 */
export function PhoneHome({ personal, alert, onFiles }: PhoneHomeProps) {
  const [filter, setFilter] = useState<Filter>('all')
  const panels = CATEGORIES.filter((category) => filter === 'all' || filter === category.id)
  const mine = personal.slice(0, PERSONAL)

  return (
    <Container className="grid gap-8 pt-4 pb-16">
      <div className="rise-in grid gap-5">
        <h1 className="text-title text-fg">Media Tools</h1>
        {alert}
        <div className="grid gap-3">
          <ToolSearch shortcut />
          <FilePickerButton variant="primary" size="lg" icon={Plus} accept={OPEN_ACCEPT} onFiles={onFiles} className="w-full">
            Abrir arquivo
          </FilePickerButton>
        </div>
      </div>

      <div className="grid gap-3">
        {/* O filtro rola de lado até a borda da tela. */}
        <div className="rise-in -mx-(--gutter) overflow-x-auto px-(--gutter) [scrollbar-width:none]" style={riseIndex(1)}>
          <SegmentedControl label="Mostrar ferramentas de" hideLabel compact className="w-max" options={FILTERS} value={filter} onChange={setFilter} />
        </div>
        {/* A chave faz a troca do filtro entrar com a mesma cascata da abertura. */}
        <div key={filter} className="grid gap-3">
          {filter === 'all' && (mine.length > 0 ? <Shelf title="Suas ferramentas" icon={History} tools={mine} /> : <Shelf title="Em destaque" icon={Star} tools={FEATURED_TOOLS} />)}
          {panels.map((category, index) => (
            <CategoryPanel key={category.id} category={category} index={index + 3} />
          ))}
        </div>
      </div>
    </Container>
  )
}
