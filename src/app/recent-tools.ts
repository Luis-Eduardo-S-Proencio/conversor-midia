import { useSyncExternalStore } from 'react'
import { currentTool } from './tool-addresses'
import type { ToolEntry } from './tool-catalog'

/**
 * Ferramentas usadas neste aparelho: só o identificador e quantas vezes cada uma foi aberta, para os atalhos
 * do Início. Nada sobre os arquivos é guardado.
 */
const KEY = 'media-tools:ferramentas'
const MAX_STORED = 40
const MAX_RECENT = 6
const MAX_FREQUENT = 8
/** Aberta menos vezes que isto ainda não é "mais usada". */
const MIN_USES = 2

interface Usage {
  id: string
  uses: number
}

function isUsage(value: unknown): value is Usage {
  if (typeof value !== 'object' || value === null) return false
  const { id, uses } = value as Partial<Usage>
  return typeof id === 'string' && typeof uses === 'number'
}

function load(): readonly Usage[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(value) ? value.filter(isUsage) : []
  } catch {
    return [] // sem acesso ao armazenamento (janela anônima): o Início só fica sem os atalhos pessoais
  }
}

let usage: readonly Usage[] | null = null
const listeners = new Set<() => void>()
const current = () => (usage ??= load())

/** Anota a abertura de uma ferramenta; a mais recente vem primeiro. */
export function rememberTool(id: string): void {
  const list = current()
  const uses = (list.find((item) => item.id === id)?.uses ?? 0) + 1
  usage = [{ id, uses }, ...list.filter((item) => item.id !== id)].slice(0, MAX_STORED)
  try {
    localStorage.setItem(KEY, JSON.stringify(usage))
  } catch {
    // Sem espaço ou sem permissão: vale só enquanto a aba está aberta.
  }
  for (const listener of listeners) listener()
}

/** Apaga a lista, a pedido (botão do Sobre). `false`: o navegador não deixou. */
export function clearUsedTools(): boolean {
  try {
    localStorage.removeItem(KEY)
  } catch {
    return false
  }
  usage = []
  for (const listener of listeners) listener()
  return true
}

// Mudou em outra aba: sem reler, esta gravaria de volta, na próxima ferramenta aberta, a lista que a pessoa apagou lá.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (key !== KEY && key !== null) return
    usage = null
    for (const listener of listeners) listener()
  })
}

/** As ferramentas de hoje, sem repetir: as que entraram num editor viram o editor. */
function toolsOf(list: readonly Usage[]): ToolEntry[] {
  return [...new Set(list.flatMap((item) => currentTool(item.id) ?? []))]
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export interface UsedTools {
  recent: readonly ToolEntry[]
  frequent: readonly ToolEntry[]
}

export function useUsedTools(): UsedTools {
  const list = useSyncExternalStore(subscribe, current)
  return {
    recent: toolsOf(list).slice(0, MAX_RECENT),
    frequent: toolsOf(list.filter((item) => item.uses >= MIN_USES).toSorted((a, b) => b.uses - a.uses)).slice(0, MAX_FREQUENT),
  }
}
