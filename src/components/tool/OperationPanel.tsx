import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { operationPhase, operationStatus, shownPercent, type Operation } from '../../core/operation'
import { Button } from '../ui/Button'
import { PANEL_DELAY, useDelayedFlag } from '../ui/useDelayedFlag'
import { ProgressTrack } from '../ui/ProgressTrack'
import { Shutter } from '../ui/Shutter'

interface OperationPanelProps {
  operation: Operation
  /** Sem ele, a operação não pode ser interrompida e o botão não aparece. */
  onCancel?: () => void
  size?: 'md' | 'lg'
}

/**
 * Uma operação em andamento: o obturador, o nome, o arquivo, a porcentagem (só quando ela existe), a trilha, o que está
 * acontecendo agora e o tempo que falta. Os números vêm prontos do modelo (`core/operation`). O começo, as etapas com
 * nome e o fim são anunciados pela região de status da página; aqui nada é anunciado a cada mudança.
 */
export function OperationPanel({ operation, onCancel, size = 'md' }: OperationPanelProps) {
  const { title, subject, stage, value, parts, hint } = operation
  const root = useRef<HTMLDivElement>(null)
  const phase = operationPhase(value)
  const percent = shownPercent(value)

  // O botão que começou a operação sumiu com o foco nele: quem usa o teclado continua daqui, e não do topo da página.
  useLayoutEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body) root.current?.focus({ preventScroll: true })
  }, [])

  return (
    <div ref={root} tabIndex={-1} role="group" aria-label={title} data-operation={phase} className="grid animate-enter gap-4 outline-none">
      <div className="grid gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-md bg-accent-soft text-accent">
            <Shutter value={percent} className="size-9" />
          </span>
          <div className="grid min-w-0 flex-1 gap-0.5">
            <p className="text-label text-balance text-fg">{title}</p>
            {subject && (
              <p className="truncate text-caption font-normal text-fg-muted" title={subject}>
                {subject}
              </p>
            )}
          </div>
          {percent !== undefined && (
            <p aria-hidden="true" className="shrink-0 text-2xl font-semibold tracking-tight text-fg tabular-nums">
              {percent}
              <span className="ml-0.5 text-sm font-medium text-fg-subtle">%</span>
            </p>
          )}
        </div>
        <ProgressTrack label={stage ?? title} value={percent} parts={parts?.total} className="my-1" />
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-caption font-normal tabular-nums">
          <p className="text-fg-muted">{operationStatus(operation)}</p>
          {hint && <p className="text-fg-subtle">{hint}</p>}
        </div>
      </div>
      {onCancel && (
        <Button size={size} block onClick={onCancel}>
          Cancelar
        </Button>
      )}
    </div>
  )
}

interface OperationSlotProps {
  /** A operação em andamento; `null`, nenhuma. */
  operation: Operation | null
  onCancel?: () => void
  size?: 'md' | 'lg'
  /** O botão que começa. Recebe `true` enquanto a operação ainda é curta demais para o painel. */
  children: (starting: boolean) => ReactNode
}

/**
 * O lugar do botão principal. Ao começar, o próprio botão fica ocupado; só se a operação durar (`PANEL_DELAY`) o painel
 * de progresso toma o lugar dele. O que termina num instante nunca troca a tela. Ao cancelar, o foco volta ao botão.
 */
export function OperationSlot({ operation, onCancel, size, children }: OperationSlotProps) {
  const root = useRef<HTMLDivElement>(null)
  const running = operation !== null
  const expanded = useDelayedFlag(running, PANEL_DELAY)
  const wasExpanded = useRef(false)

  useEffect(() => {
    const collapsed = wasExpanded.current && !expanded
    wasExpanded.current = expanded
    if (!collapsed || (document.activeElement !== null && document.activeElement !== document.body)) return
    root.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [expanded])

  return <div ref={root}>{operation && expanded ? <OperationPanel key={operation.id} operation={operation} onCancel={onCancel} size={size} /> : children(running)}</div>
}
