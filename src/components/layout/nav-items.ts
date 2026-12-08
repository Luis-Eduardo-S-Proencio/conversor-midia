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
  /** A categoria da página: dá a cor do ponto da aba ativa. */
  category?: Category
}

export const CATEGORY_ICONS: Record<Category, LucideIcon> = { image: ImageIcon, video: Film, document: FileText, audio: AudioLines, utility: Wrench }

/**
 * Navegação principal, igual no navegador e no app instalado: abas embaixo no celular e links no
 * cabeçalho a partir de 768 px. Sobre e Instalar ficam no menu (☰).
 */
export const TAB_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Início', short: 'Início', icon: House, end: true },
  ...CATEGORIES.map((category) => ({ to: category.to, label: category.title, short: category.short, icon: CATEGORY_ICONS[category.id], category: category.id })),
]

/**
 * A categoria de um endereço: a da página de mesmo começo (as ferramentas ficam dentro dela, como
 * "/imagens/converter"). Nenhuma no Início, no Sobre e nas páginas legais. Dá o tom (a cor) da tela.
 */
export function categoryOfPath(pathname: string): Category | undefined {
  return CATEGORIES.find((category) => pathname === category.to || pathname.startsWith(`${category.to}/`))?.id
}