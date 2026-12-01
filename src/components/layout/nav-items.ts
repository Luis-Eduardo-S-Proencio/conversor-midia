import { AudioLines, FileText, Film, House, Image as ImageIcon, Wrench, type LucideIcon } from 'lucide-react'
import { CATEGORIES, type Category } from '../../app/tool-catalog'

export interface NavItem {
  to: string
  label: string
  /** Nome nas abas do celular, onde cabem seis. */
  short: string
  icon: LucideIcon
  /** Ativo só no caminho exato (necessário para "/"). */
  end?: boolean
}

export const CATEGORY_ICONS: Record<Category, LucideIcon> = { image: ImageIcon, video: Film, document: FileText, audio: AudioLines, utility: Wrench }

/**
 * Navegação principal, igual no navegador e no app instalado: abas embaixo no celular e links no
 * cabeçalho a partir de 768 px. Sobre e Instalar ficam no menu (☰).
 */
export const TAB_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Início', short: 'Início', icon: House, end: true },
  ...CATEGORIES.map((category) => ({ to: category.to, label: category.title, short: category.short, icon: CATEGORY_ICONS[category.id] })),
]

/**
 * Qual aba está ativa para um endereço: a de mesmo começo (as ferramentas ficam dentro da
 * categoria), ou nenhuma (página não encontrada).
 */
export function activeTabIndex(pathname: string): number {
  return TAB_ITEMS.findIndex((item) =>
    item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`),
  )
}
