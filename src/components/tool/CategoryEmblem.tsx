import type { Category } from '../../app/tool-catalog'
import { CATEGORY_ICONS } from '../layout/nav-items'

/** O emblema cheio de uma categoria, ao lado do nome dela no celular (painéis do Início e páginas das categorias). */
export function CategoryEmblem({ category }: { category: Category }) {
  const Glyph = CATEGORY_ICONS[category]
  return (
    <span aria-hidden="true" data-tone={category} className="app-icon size-8.5 shrink-0 rounded-[10px]">
      <Glyph size={18} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" focusable="false" />
    </span>
  )
}
