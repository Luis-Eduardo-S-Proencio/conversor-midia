import { useLocation } from 'react-router'
import { toolByPath } from '../app/tool-catalog'
import { ProgressTrack } from '../components/ui/ProgressTrack'
import { Shutter } from '../components/ui/Shutter'

/**
 * Mostrado enquanto o código de uma página carregada sob demanda chega, quando ela é aberta direto pelo endereço. Evita
 * a tela em branco nesse instante e, se ele for curto, não pisca (`delayed-in`).
 */
export function RouteLoading() {
  const tool = toolByPath(useLocation().pathname)
  const label = tool ? `Carregando ${tool.title}` : 'Carregando'
  return (
    <div role="status" className="delayed-in grid min-h-dvh place-content-center justify-items-center gap-5 px-(--gutter) text-center">
      <span className="grid size-20 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Shutter className="size-16" />
      </span>
      <p className="text-section text-fg">{label}</p>
      <ProgressTrack label={label} className="w-48" />
    </div>
  )
}
