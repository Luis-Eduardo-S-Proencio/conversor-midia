import { LEGACY_TOOLS } from './catalog/legacy'
import type { ToolEntry, ToolFeature } from './catalog/types'
import { ALL_TOOLS } from './tool-catalog'

export interface Redirect {
  from: string
  to: string
}

/** Endereço que abre a ferramenta já nesta função. */
export const featurePath = (tool: ToolEntry, feature: ToolFeature): string => `${tool.to}?${feature.query}`

/**
 * Endereços antigos que hoje levam a outro lugar: os das ferramentas que já saíram do catálogo porque a função
 * delas está pronta em outra.
 */
export function legacyRedirects(tools: readonly ToolEntry[] = ALL_TOOLS): Redirect[] {
  return LEGACY_TOOLS.flatMap(({ id, path, home, query }) => {
    if (tools.some((tool) => tool.id === id)) return []
    const target = tools.find((tool) => tool.id === home)
    return target ? [{ from: path, to: query ? `${target.to}?${query}` : target.to }] : []
  })
}

/** A ferramenta de hoje para um identificador guardado antes (recentes): ela mesma ou a que ficou com a função. */
export function currentTool(id: string, tools: readonly ToolEntry[] = ALL_TOOLS): ToolEntry | undefined {
  const home = LEGACY_TOOLS.find((tool) => tool.id === id)?.home
  return tools.find((tool) => tool.id === id) ?? tools.find((tool) => tool.id === home)
}

/**
 * Junta o que o endereço antigo trazia ("?destino=whatsapp") ao do novo; em caso de conflito, vale o novo, que é
 * o que abre a função no lugar certo.
 */
export function redirectTarget(to: string, search: string, hash: string): { pathname: string; search: string; hash: string } {
  const [pathname = to, query = ''] = to.split('?')
  const params = new URLSearchParams(search)
  for (const [key, value] of new URLSearchParams(query)) params.set(key, value)
  const joined = params.toString()
  return { pathname, search: joined && `?${joined}`, hash }
}
