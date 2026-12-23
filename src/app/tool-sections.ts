import { HOMES, PAGE_SECTIONS, type ToolHome } from './catalog/homes'
import { LEGACY_TOOLS } from './catalog/legacy'
import { ALL_TOOLS, featureEntries, type Category, type ToolEntry } from './tool-catalog'

export interface ToolSection {
  id: string
  title: string
  tools: readonly ToolEntry[]
  /** As mesmas ferramentas em pares ou subgrupos com nome (Word, Excel, PowerPoint...), na ordem do catálogo. */
  groups?: ReadonlyArray<{ title: string; tools: readonly ToolEntry[] }>
  /** Ferramentas principais (cartões com a descrição), e não as secundárias. */
  main?: boolean
  /** Um grupo com nome próprio (Planilhas, PDF): no celular, também tem título. */
  named?: boolean
}

const HOME_ORDER = new Map(HOMES.map((home, index) => [home.id, index]))
const HOME_OF = new Map(LEGACY_TOOLS.map((tool) => [tool.id, tool.home]))

/** Em qual das ferramentas da nova estrutura esta fica (ela mesma, quando já é uma delas). */
export function homeOf({ id }: Pick<ToolEntry, 'id'>): ToolHome {
  const home = HOMES[HOME_ORDER.get(HOME_OF.get(id) ?? id) ?? -1]
  if (!home) throw new Error(`Ferramenta sem lugar na nova estrutura: ${id}`)
  return home
}

const inHomeOrder = (a: ToolEntry, b: ToolEntry) => (HOME_ORDER.get(homeOf(a).id) ?? 0) - (HOME_ORDER.get(homeOf(b).id) ?? 0)

/** As principais num grupo só ("Principais") ou, quando o catálogo as separa (Utilitários), um grupo para cada, na ordem em que aparecem. */
function mainSections(main: readonly ToolEntry[]): ToolSection[] {
  const groups = [...new Set(main.map((tool) => homeOf(tool).group))]
  if (groups.every((group) => group === undefined)) return [{ id: 'principais', title: 'Principais', tools: main, main: true }]
  return groups.map((group, index) => ({
    id: `principais-${index + 1}`,
    title: group ?? 'Principais',
    tools: main.filter((tool) => homeOf(tool).group === group),
    main: true,
  }))
}

/** Os subgrupos de uma seção, quando todas as ferramentas dela têm um. */
function groupsOf(tools: readonly ToolEntry[]): Pick<ToolSection, 'groups'> {
  const titles = [...new Set(tools.map((tool) => tool.group))]
  return titles.includes(undefined) ? {} : { groups: titles.map((title = '') => ({ title, tools: tools.filter((tool) => tool.group === title) })) }
}

/**
 * Ferramentas agrupadas pela nova estrutura: primeiro as principais; depois os grupos com nome próprio
 * (`PAGE_SECTIONS`); depois as que ainda são separadas, juntas pelo editor em que vão entrar; por último as sozinhas e as de outra categoria. Quando todas tiverem entrado nos
 * editores, sobram as principais e, no pé, as de outra categoria.
 */
export function groupTools(tools: readonly ToolEntry[], category: Category): ToolSection[] {
  const all = tools.filter((tool) => homeOf(tool).category === category)
  const byId = new Map(all.map((tool) => [tool.id, tool]))
  const named = (PAGE_SECTIONS[category] ?? []).map(({ id, title, tools: ids }): ToolSection => ({ id, title, tools: ids.flatMap((tool) => byId.get(tool) ?? []), named: true }))
  const placed = new Set(named.flatMap((section) => section.tools))
  const own = all.filter((tool) => !placed.has(tool))
  const main = own.filter((tool) => homeOf(tool).id === tool.id).toSorted(inHomeOrder)
  const rest = own.filter((tool) => homeOf(tool).id !== tool.id)
  const families = HOMES.map((home) => ({ id: home.id, title: home.title, tools: rest.filter((tool) => homeOf(tool) === home) })).map((family) => ({ ...family, ...groupsOf(family.tools) }))
  const sections: ToolSection[] = [
    ...mainSections(main),
    ...named,
    // Um título para uma ferramenta só não ajuda a achar nada: as sozinhas ficam no fim.
    ...families.filter((family) => family.tools.length > 1),
    { id: 'mais', title: 'Mais ferramentas', tools: [...families.flatMap((family) => (family.tools.length === 1 ? family.tools : [])), ...tools.filter((tool) => !all.includes(tool))] },
  ]
  return sections.filter((section) => section.tools.length > 0)
}

/** Tudo o que aparece na página da categoria, com as funções de outra que se mostram nela (PDF para imagem, nas imagens). */
export const toolsOnPage = (category: Category): readonly ToolEntry[] => [
  ...ALL_TOOLS.filter((tool) => tool.media === category || homeOf(tool).category === category || tool.alsoIn?.includes(category)),
  ...featureEntries((feature) => feature.alsoIn?.includes(category) === true),
]

export const pageSections = (category: Category): ToolSection[] => groupTools(toolsOnPage(category), category)
