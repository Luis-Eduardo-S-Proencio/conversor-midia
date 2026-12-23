import { Plus } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { CATEGORIES, type CategoryInfo } from '../../app/tool-catalog'
import { pageSections, toolsOnPage } from '../../app/tool-sections'
import { Container } from '../../components/layout/Container'
import { CategoryEmblem } from '../../components/tool/CategoryEmblem'
import { FilePickerButton } from '../../components/tool/FilePickerButton'
import { ToolApps } from '../../components/tool/ToolApps'
import { ToolSearch } from '../../components/tool/ToolSearch'
import { riseIndex } from '../../components/ui/rise-index'
import { OPEN_ACCEPT } from '../../features/open/accept'
import { PhoneBrand } from './PhoneBrand'

/** Uma categoria num painel, com as ferramentas dela; onde a página tem grupos com nome (Planilhas, PDF), os mesmos grupos. */
function CategoryPanel({ category, index }: { category: CategoryInfo; index: number }) {
  const id = useId()
  const tools = toolsOnPage(category.id)
  const sections = pageSections(category.id)
  const grouped = sections.some((section) => section.named)
  return (
    <section aria-labelledby={id} data-tone={category.id} className="tone-panel rise-in grid content-start gap-1 px-2.5 pt-2 pb-4 max-[22rem]:px-1 sm:px-5 sm:pb-5" style={riseIndex(index)}>
      <div className="flex min-h-12 items-center gap-3">
        <CategoryEmblem category={category.id} />
        <h2 id={id} className="text-section text-fg">
          {category.title}
        </h2>
        <span className="text-caption whitespace-nowrap text-fg-subtle tabular-nums max-sm:hidden">{`${tools.length} ferramentas`}</span>
      </div>
      {grouped ? (
        <div className="grid gap-5">
          {sections.map((section, at) => (
            <div key={section.id} className="grid gap-1">
              {/* As principais abrem o painel, sem repetir um título. */}
              {at > 0 && (
                <h3 id={`${id}-${section.id}`} className="px-1 text-label font-semibold text-fg-muted">
                  {section.title}
                </h3>
              )}
              <ToolApps tools={section.tools} labelledBy={at > 0 ? `${id}-${section.id}` : id} />
            </div>
          ))}
        </div>
      ) : (
        <ToolApps tools={tools} labelledBy={id} />
      )}
    </section>
  )
}

interface PhoneHomeProps {
  alert: ReactNode
  onFiles: (files: File[]) => void
}

/**
 * Início no celular, em pé ou deitado (escolhido pelo usuário entre protótipos em 14/12/2026): a marca, a pesquisa e "Abrir
 * arquivo"; embaixo, um painel por categoria, com as ferramentas como aplicativos, cada uma uma vez só. Sem "Suas
 * ferramentas" nem destaques (22/12/2026, a pedido) e sem "Ver tudo": a barra de baixo (BottomNav) leva às categorias.
 */
export function PhoneHome({ alert, onFiles }: PhoneHomeProps) {
  return (
    <Container className="grid gap-8 pt-1 pb-16 md:pt-4">
      <PhoneBrand />
      <div className="rise-in grid gap-5">
        {alert}
        <div className="grid gap-3">
          <ToolSearch shortcut />
          <FilePickerButton variant="primary" size="lg" icon={Plus} accept={OPEN_ACCEPT} onFiles={onFiles} className="w-full rounded-full!">
            Abrir arquivo
          </FilePickerButton>
        </div>
      </div>

      <div className="grid gap-3">
        {CATEGORIES.map((category, index) => (
          <CategoryPanel key={category.id} category={category} index={index + 1} />
        ))}
      </div>
    </Container>
  )
}
