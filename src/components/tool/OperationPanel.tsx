import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IN_PROGRESS, operationPhase, operationStatus, shownPercent, type Operation } from '../../core/operation'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { Button } from '../ui/Button'
import { cx } from '../ui/cx'
import { ProgressLens } from '../ui/ProgressLens'
import { PANEL_DELAY, useDelayedFlag } from '../ui/useDelayedFlag'
import { useMediaQuery } from '../ui/useMediaQuery'

interface OperationPanelProps {
  operation: Operation
  /** Sem ele, a operação não pode ser interrompida e o botão não aparece. */
  onCancel?: () => void
  size?: 'md' | 'lg'
  /** Ocupa a área toda onde está (o lugar da prévia, `OperationStage`) e recebe o foco ao aparecer. */
  fill?: boolean
}

/**
 * Uma operação em andamento, no meio de um cartão que se enche de roxo com o progresso: a lente (o anel com o
 * obturador), a porcentagem grande (só quando ela existe), o nome, o arquivo, o que está acontecendo agora, o tempo que
 * falta e Cancelar. Os números vêm prontos do modelo (`core/operation`). O começo, as etapas com nome e o fim são
 * anunciados pela região de status da página; aqui nada é anunciado a cada mudança.
 */
export function OperationPanel({ operation, onCancel, size = 'md', fill = false }: OperationPanelProps) {
  const { title, subject, stage, value, parts, hint } = operation
  const root = useRef<HTMLDivElement>(null)
  const phase = operationPhase(value)
  const percent = shownPercent(value)
  const status = operationStatus(operation)

  // O botão que começou a operação sumiu com o foco nele: quem usa o teclado continua daqui, e não do topo da página.
  // No lugar da prévia, o botão continua na tela, ocupado, mas Cancelar está aqui.
  useLayoutEffect(() => {
    if (fill || document.activeElement === null || document.activeElement === document.body) root.current?.focus({ preventScroll: true })
  }, [fill])

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="group"
      aria-label={title}
      data-operation={phase}
      className={cx('surface-card relative isolate grid animate-enter gap-4 overflow-hidden rounded-lg p-5 text-center outline-none', fill && 'h-full grid-rows-[minmax(0,1fr)_auto]')}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        {percent === undefined ? (
          <div className="op-fill-search absolute inset-y-0 w-1/2" />
        ) : (
          // O cartão inteiro é a trilha: uma camada da largura dele, deslocada até a porcentagem (só `transform`).
          <div className="op-fill size-full" style={{ transform: `translateX(${percent - 100}%)` }} />
        )}
      </div>
      <div className={cx('grid justify-items-center gap-3', fill && 'content-center')}>
        <ProgressLens label={stage ?? title} value={percent} parts={parts?.total} />
        {percent !== undefined && (
          <p aria-hidden="true" className="gauge-number font-bold text-fg tabular-nums">
            {percent}
            <span className="ml-0.5 text-xl font-semibold text-fg-subtle">%</span>
          </p>
        )}
        <div className="grid w-full gap-0.5">
          <p className="text-label text-balance text-fg">{title}</p>
          {subject && (
            <p className="truncate text-caption font-normal text-fg-muted" title={subject}>
              {subject}
            </p>
          )}
        </div>
        {/* A chave refaz a entrada a cada etapa nova: a frase sobe no lugar da anterior. Com o número à vista, "Em andamento" não diria nada a mais. */}
        {!(percent !== undefined && status === IN_PROGRESS) && (
          <p key={status} className="inline-flex max-w-full animate-enter items-center gap-2 rounded-full border border-accent/40 bg-accent-soft px-3 py-1 text-caption text-fg">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />
            <span className="truncate">{status}</span>
          </p>
        )}
      </div>
      {(hint || onCancel) && (
        <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-2', onCancel ? 'justify-between' : 'justify-center')}>
          {hint && <p className="text-left text-caption font-normal text-fg-subtle tabular-nums">{hint}</p>}
          {onCancel && (
            <Button size={size} className="ml-auto" onClick={onCancel}>
              Cancelar
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

interface OperationSlotProps {
  /** A operação em andamento; `null`, nenhuma. */
  operation: Operation | null
  onCancel?: () => void
  size?: 'md' | 'lg'
  /** A tela tem um `OperationStage`: fora do celular, o progresso aparece nele, e aqui fica o botão ocupado. */
  onStage?: boolean
  /** Sempre no meio da tela, e não só no celular: onde o botão fica em um canto sem espaço para o painel. */
  centered?: boolean
  /** O botão que começa. Recebe `true` enquanto a operação ainda é curta demais para o painel. */
  children: (starting: boolean) => ReactNode
}

/**
 * No celular, a operação fica no meio da tela, sobre o resto escurecido e inerte (`<dialog>` modal), e não embaixo, no
 * lugar do botão (escolha do usuário em 21/12/2026). Esc não fecha; se o sistema fechar (o voltar do Android), abre de
 * novo: só Cancelar e o fim da operação a tiram da tela.
 */
function OperationDialog({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      aria-label={label}
      className="operation-dialog"
      onCancel={(event) => event.preventDefault()}
      onClose={(event) => {
        const dialog = event.currentTarget
        if (ref.current === dialog && !dialog.open) dialog.showModal()
      }}
    >
      {children}
    </dialog>,
    document.body,
  )
}

/**
 * O lugar do botão principal. Ao começar, o próprio botão fica ocupado; só se a operação durar (`PANEL_DELAY`) o painel
 * de progresso toma o lugar dele (no celular, ele abre no meio da tela e o botão ocupado fica atrás). O que termina num
 * instante nunca troca a tela. Ao cancelar, o foco volta ao botão.
 */
export function OperationSlot({ operation, onCancel, size, onStage = false, centered = false, children }: OperationSlotProps) {
  const root = useRef<HTMLDivElement>(null)
  const running = operation !== null
  const expanded = useDelayedFlag(running, PANEL_DELAY)
  const wasExpanded = useRef(false)
  const phone = useMediaQuery(PHONE_HOME)
  // As ferramentas desenham o botão duas vezes (coluna do computador e barra do celular), uma delas escondida pelo CSS:
  // só a que está à vista abre o painel no meio da tela. Medido ao começar, antes de o painel aparecer.
  const [onScreen, setOnScreen] = useState(false)

  useLayoutEffect(() => {
    if (running) setOnScreen((root.current?.getClientRects().length ?? 0) > 0)
  }, [running])

  const staged = onStage && !phone

  useEffect(() => {
    const collapsed = wasExpanded.current && !expanded
    wasExpanded.current = expanded
    // A página tinha ido até o progresso: volta ao botão, com o erro, se houve, logo acima dele.
    if (collapsed && staged) root.current?.scrollIntoView({ block: 'nearest' })
    if (!collapsed || (document.activeElement !== null && document.activeElement !== document.body)) return
    root.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [expanded, staged])

  const panel = operation && expanded && !staged ? <OperationPanel key={operation.id} operation={operation} onCancel={onCancel} size={size} /> : null
  const floating = panel !== null && (phone || centered) && onScreen
  return (
    <div ref={root}>
      {/* O progresso está no lugar da prévia: o botão ocupado fica apagado, sem disputar com ele. */}
      {panel && !floating ? panel : <div className={staged && expanded ? 'opacity-40' : undefined}>{children(running)}</div>}
      {floating && operation && <OperationDialog label={operation.title}>{panel}</OperationDialog>}
    </div>
  )
}
