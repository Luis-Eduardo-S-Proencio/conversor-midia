import type { CSSProperties } from 'react'
import type { Category } from '../../app/tool-catalog'

/** As duas cores da luz da categoria nas telas do computador (`desk-stage`), que são também as do desenho dela. */
export function stageColors(category: Category): CSSProperties {
  return { '--stage-start': `var(--bar-${category}-start)`, '--stage-end': `var(--bar-${category}-end)` } as CSSProperties
}
