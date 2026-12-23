import { PaintedLogo } from '../../components/brand/PaintedLogo'
import { useScrolled } from '../../components/layout/useScrolled'
import { cx } from '../../components/ui/cx'
import { BRAND_PASSED } from './home-layout'

/**
 * A marca grande do Início do celular, no meio, a 36 px da pesquisa (23/12/2026, escolhida pelo usuário entre várias):
 * o nome aparece uma vez só. Ao rolar, ela some por baixo do cabeçalho, que passa a mostrar a pequena (`AppHeader`).
 * Com 768 px ou mais (celular deitado), o cabeçalho já mostra a marca: aqui, o título fica só para o leitor de tela.
 */
export function PhoneBrand() {
  const passed = useScrolled(BRAND_PASSED)
  return (
    <h1 className={cx('mb-1 flex justify-self-center transition-opacity duration-(--dur-2) md:sr-only', passed && 'opacity-0')}>
      <PaintedLogo size="lg" />
    </h1>
  )
}
