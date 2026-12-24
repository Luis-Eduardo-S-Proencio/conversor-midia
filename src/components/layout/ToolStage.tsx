import type { ReactNode } from 'react'
import type { Category } from '../../app/tool-catalog'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { cx } from '../ui/cx'
import { useMediaQuery } from '../ui/useMediaQuery'
import { AmbientLight } from './PhoneStage'
import { stageColors } from './stage-colors'

interface ToolStageProps {
  category: Category
  /** Sem arquivo aberto. Com um, a tela volta ao fundo neutro: a luz mudaria a cor do que se edita. */
  empty: boolean
  /** A barra do alto e, depois dela, o conteúdo. */
  children: ReactNode
}

/**
 * A página de uma ferramenta. Enquanto não há arquivo, fica sobre a luz da categoria, com a área de abrir no meio da
 * tela (24/12/2026, escolhido pelo usuário): a do celular, como as telas raiz dele; a do computador e do tablet, mais
 * contida, como a página da categoria. A caixa é sempre a mesma: abrir o arquivo não desmonta a barra do alto.
 */
export function ToolStage({ category, empty, children }: ToolStageProps) {
  const phone = useMediaQuery(PHONE_HOME)
  return (
    <div className={empty ? cx('tool-stage', !phone && 'desk-stage') : undefined} style={empty && !phone ? stageColors(category) : undefined}>
      {empty && (phone ? <AmbientLight categories={[category]} lit={category} /> : <div aria-hidden="true" className="ambient" />)}
      {children}
    </div>
  )
}
