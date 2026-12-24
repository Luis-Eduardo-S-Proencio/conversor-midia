import type { ReactNode } from 'react'
import type { Category } from '../../app/tool-catalog'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { useMediaQuery } from '../ui/useMediaQuery'
import { AmbientLight } from './PhoneStage'

interface ToolStageProps {
  category: Category
  /** Sem arquivo aberto. Com um, a tela volta ao fundo neutro: a luz mudaria a cor do que se edita. */
  empty: boolean
  /** A barra do alto e, depois dela, o conteúdo. */
  children: ReactNode
}

/**
 * A página de uma ferramenta. No celular, enquanto não há arquivo, fica sobre a luz da categoria, como o Início, com a
 * área de abrir no meio da tela (24/12/2026, escolhido pelo usuário). A caixa é sempre a mesma: abrir o arquivo não
 * desmonta a barra do alto. No computador e no tablet, nada muda.
 */
export function ToolStage({ category, empty, children }: ToolStageProps) {
  const lit = useMediaQuery(PHONE_HOME) && empty
  return (
    <div className={lit ? 'tool-stage' : undefined}>
      {lit && <AmbientLight categories={[category]} lit={category} />}
      {children}
    </div>
  )
}
