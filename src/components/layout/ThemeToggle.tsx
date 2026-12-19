import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import { useTheme } from '../../app/theme'
import { IconButton } from '../ui/Button'
import { cx } from '../ui/cx'

/**
 * Troca entre o tema escuro (o padrão) e o claro. O ícone mostra o tema que está valendo e, depois de um toque,
 * entra girando, e o tema novo se espalha como tinta a partir do botão; o nome diz o que o toque faz ("Mudar para o tema claro").
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useTheme()
  const [touched, setTouched] = useState(false)
  const light = theme === 'light'
  return (
    <IconButton
      // Sol e lua são componentes diferentes: o ícone nasce de novo a cada troca, e a entrada dele roda sem
      // recriar o botão (o foco do teclado fica nele). Só depois de tocar: ao abrir a página, ele já está lá.
      icon={light ? Sun : Moon}
      label={light ? 'Mudar para o tema escuro' : 'Mudar para o tema claro'}
      tooltipAlign="end"
      onClick={(event) => {
        setTouched(true)
        setTheme(light ? 'dark' : 'light', event.currentTarget)
      }}
      className={cx(touched && '[&>svg]:animate-turn-in', className)}
    />
  )
}
