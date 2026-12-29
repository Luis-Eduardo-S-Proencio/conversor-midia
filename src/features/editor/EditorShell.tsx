import { Download, Eye, Redo2, Undo2, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { EXPORT_PANEL } from '../../app/catalog/homes'
import { toolByPath } from '../../app/tool-catalog'
import { useBack } from '../../components/layout/useBack'
import { LeaveGuard } from '../../components/tool/LeaveGuard'
import { ToolHelpButton } from '../../components/tool/ToolHelpButton'
import { BackButton } from '../../components/layout/BackButton'
import { Button, IconButton } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { Dock } from '../../components/ui/dock'
import { Icon } from '../../components/ui/Icon'
import { ToolIcon } from '../../components/ui/ToolIcon'
import { overlaysOf, useBackDismiss } from '../../components/ui/useBackDismiss'
import { useMediaQuery } from '../../components/ui/useMediaQuery'
import { useNoPullToRefresh } from '../../components/ui/useNoPullToRefresh'
import { EditorTabs, type EditorTab } from './EditorTabs'
import { ExportSheet } from './ExportSheet'
import { panelId, tabId } from './panel-ids'
import type { EditHistory } from './useEditHistory'
import { useEditorShortcuts, type EditorShortcuts } from './useEditorShortcuts'
import type { Exporter } from './useExport'

export interface ShellPanel extends EditorTab {
  content: ReactNode
  /** Só na barra do celular (ver components/ui/dock.tsx). */
  dock?: {
    /** A opção que já vem aberta na linha de cima (pelo nome). */
    start?: string
    /** O que a linha de cima diz com nada aberto nem selecionado. */
    hint?: ReactNode
    /** A faixa de baixo (fotos, páginas) sai enquanto o grupo está aberto: a altura fica para a prévia. */
    hidesFooter?: boolean
  }
}

interface EditorShellProps extends Pick<EditorShortcuts, 'onDelete' | 'onNudge' | 'onCopy' | 'onPaste'> {
  /** "Editar imagem": o h1 da tela. */
  title: string
  /** O da função aberta (Numerar páginas); sem ele, o da ferramenta. */
  icon?: LucideIcon
  fileName: string
  /** Para onde o voltar leva quem abriu a tela por um link direto. */
  backTo: string
  /** Os grupos, na ordem das abas. `?painel=` no endereço abre um deles (ou a exportação). */
  panels: readonly ShellPanel[]
  /** O grupo aberto ao entrar, quando o endereço não pede outro (Inserir imagem de assinatura abre na assinatura). */
  startPanel?: string
  history: Pick<EditHistory<unknown>, 'undo' | 'redo' | 'canUndo' | 'canRedo'>
  /** O que está sendo editado, como vai ficar. */
  preview: ReactNode
  /** Ações a mais no alto (trocar de ferramenta), depois do "?" da ferramenta; no celular não cabem. */
  actions?: ReactNode
  /** Linha do tempo ou miniaturas. */
  footer?: ReactNode
  /**
   * O editor com uma tela própria no celular (Editar vídeo): ela toma o lugar da linha do tempo e da barra de baixo.
   * O grupo aberto, o endereço, o voltar e as confirmações continuam os do casco.
   */
  phone?: (slot: PhoneSlot) => ReactNode
  /** Ver o original no lugar da edição. */
  original?: { active: boolean; onChange: (active: boolean) => void }
  exporter: Exporter
  exportOptions: ReactNode
  exportBlocker?: string
  /** O grupo aberto agora (`null`: nenhum, só no celular): a prévia pode mudar conforme ele. */
  onPanelChange?: (id: string | null) => void
  /** Um objeto novo abre o grupo (algo dele foi tocado na prévia). */
  panelRequest?: PanelRequest
  /** A edição voltou de um rascunho: sair perde algo mesmo sem nenhum passo novo. */
  recovered?: boolean
}

export interface PhoneSlot {
  /** O painel aberto (um dos `panels`), ou `null`. */
  active: string | null
  open: (id: string) => void
  close: () => void
}

export interface PanelRequest {
  panel: string
}

/** Painel ao lado da prévia a partir daqui; abaixo, as opções dele tomam a barra de baixo. */
export const WIDE = '(min-width: 64rem)'

const LEAVE_BUSY = { title: 'Parar a exportação?', description: 'A exportação ainda não terminou. Se sair agora, ela é cancelada.', confirmLabel: 'Sair e cancelar', cancelLabel: 'Continuar aqui' }
const LEAVE_DIRTY = { title: 'Descartar a edição?', description: 'O que você mudou ainda não foi exportado e se perde ao sair.', confirmLabel: 'Descartar', cancelLabel: 'Continuar editando' }

/**
 * Casco dos editores: voltar, desfazer, refazer, original e exportar no alto; os grupos ao lado (no celular,
 * embaixo, numa barra que troca pelas opções do grupo tocado, sem nada por cima da prévia); a prévia no meio e a linha do tempo no pé. O que cada
 * grupo faz, a prévia e a exportação são de cada editor.
 */
export function EditorShell({ title, icon, fileName, backTo, panels, startPanel, history, preview, actions, footer, phone, original, exporter, exportOptions, exportBlocker, onPanelChange, panelRequest, recovered = false, onDelete, onNudge, onCopy, onPaste }: EditorShellProps) {
  const wide = useMediaQuery(WIDE)
  useNoPullToRefresh()
  const back = useBack(backTo)
  const baseId = useId()
  const [params] = useSearchParams()
  const tool = toolByPath(useLocation().pathname)
  const wanted = params.get('painel')
  const requested = panels.some((panel) => panel.id === wanted) ? wanted : null
  const [openPanel, setOpenPanel] = useState(requested ?? (wanted === null ? (startPanel ?? null) : null))
  const [exporting, setExporting] = useState(wanted === EXPORT_PANEL)
  const [spoken, setSpoken] = useState('')

  // O endereço mudou com o editor aberto (uma função escolhida na lista): abre o que ele pede.
  const [seen, setSeen] = useState(wanted)
  if (wanted !== seen) {
    setSeen(wanted)
    if (requested) setOpenPanel(requested)
    if (wanted === EXPORT_PANEL) setExporting(true)
  }

  const [seenRequest, setSeenRequest] = useState(panelRequest)
  if (panelRequest !== seenRequest) {
    setSeenRequest(panelRequest)
    if (panelRequest) setOpenPanel(panelRequest.panel)
  }

  const busy = exporter.phase === 'processing'
  const dirty = (history.canUndo || recovered) && exporter.phase !== 'done'
  // No computador há sempre um grupo aberto; no celular, só quando a pessoa abre.
  const active = panels.find((panel) => panel.id === openPanel) ?? (wide ? panels[0] : undefined)
  const docked = !wide && active !== undefined
  const closePanel = () => setOpenPanel(null)
  // O voltar do celular sai do grupo antes de sair do editor.
  useBackDismiss(docked, closePanel)
  // A seta do cabeçalho sai do editor mesmo com um grupo aberto: fecha o grupo e, desfeito o passo dele no histórico, volta.
  const { state } = useLocation()
  const leaving = useRef(false)
  useEffect(() => {
    if (!leaving.current || docked || overlaysOf(state).length > 0) return
    leaving.current = false
    back()
  }, [docked, state, back])
  function leave() {
    if (!docked && overlaysOf(state).length === 0) return back()
    leaving.current = true
    closePanel()
  }

  const notifyPanel = useRef(onPanelChange)
  useLayoutEffect(() => {
    notifyPanel.current = onPanelChange
  })
  const activeId = active?.id ?? null
  useEffect(() => notifyPanel.current?.(activeId), [activeId])
  // De volta aos grupos pelo teclado, o foco fica no que estava aberto.
  const lastPanel = useRef(activeId)
  useEffect(() => {
    if (activeId !== null) lastPanel.current = activeId
    else if (lastPanel.current !== null && document.activeElement === document.body) document.getElementById(tabId(baseId, lastPanel.current))?.focus({ preventScroll: true })
  }, [activeId, baseId])

  const undo = () => {
    if (!history.canUndo) return
    history.undo()
    setSpoken('Desfeito.')
  }
  const redo = () => {
    if (!history.canRedo) return
    history.redo()
    setSpoken('Refeito.')
  }
  useEditorShortcuts({ undo, redo, onDelete, onNudge, onCopy, onPaste }, { enabled: !exporting })

  const ownPhone = wide ? undefined : phone
  const tabs = <EditorTabs tabs={panels} active={active?.id ?? null} onSelect={setOpenPanel} baseId={baseId} wide={wide} />

  return (
    <div
      className={cx(
        'flex h-dvh flex-col overflow-hidden pt-[env(safe-area-inset-top)]',
        // Celular deitado: os grupos vão para uma coluna à esquerda, e a altura deles fica para a prévia.
        !wide && (ownPhone ? 'short:grid short:grid-cols-[minmax(0,1fr)_minmax(20rem,50%)] short:grid-rows-[auto_minmax(0,1fr)]' : 'short:grid short:grid-cols-[auto_minmax(0,1fr)] short:grid-rows-[auto_minmax(0,1fr)_auto]'),
      )}
    >
      <title>{`${title} · Moldak`}</title>
      <header className="flex h-(--header-h) shrink-0 items-center gap-1 border-b border-border bg-bg-subtle px-2 max-[22rem]:gap-0 lg:px-3 short:col-span-full">
        <BackButton onClick={leave} className="mr-2 ml-1 max-[22rem]:mx-0" />
        {tool && <ToolIcon icon={icon ?? tool.icon} tone={tool.media} size="sm" appOnPhone className="mr-1.5 max-sm:hidden" />}
        <div className="grid min-w-0 flex-1 max-sm:sr-only">
          <h1 className="truncate text-label font-semibold text-fg">{title}</h1>
          <p className="truncate text-caption font-normal text-fg-subtle">{fileName}</p>
        </div>
        <div className="flex items-center gap-1 max-sm:flex-1">
          <IconButton icon={Undo2} label="Desfazer" shortcut="Ctrl+Z" disabled={!history.canUndo || busy} onClick={undo} />
          <IconButton icon={Redo2} label="Refazer" shortcut="Ctrl+Y" disabled={!history.canRedo || busy} onClick={redo} />
          {original && <IconButton icon={Eye} label="Original" aria-pressed={original.active} onClick={() => original.onChange(!original.active)} />}
        </div>
        {(tool || actions) && (
          <div className="flex items-center max-sm:hidden">
            {tool && <ToolHelpButton tool={tool} title={title} icon={icon} />}
            {actions}
          </div>
        )}
        <Button variant="primary" icon={Download} aria-haspopup="dialog" onClick={() => setExporting(true)} className="ml-1">
          Exportar
        </Button>
      </header>

      <div className={cx('grid min-h-0 flex-1', wide ? 'grid-cols-[auto_minmax(0,1fr)_var(--panel-w)]' : cx('grid-rows-[minmax(0,1fr)] short:row-start-2', !ownPhone && 'short:col-start-2'))}>
        {wide && tabs}
        <section aria-label="Prévia" className="min-h-0 min-w-0 overflow-hidden bg-stage p-3 lg:p-6 short:max-lg:p-2">
          {preview}
        </section>
        {wide && active && (
          // Um painel novo para cada grupo: começa do alto, e não onde o anterior foi rolado.
          <div key={active.id} role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, active.id)} className="min-h-0 overflow-y-auto border-l border-border bg-surface-1 p-5">
            <h2 className="mb-5 flex items-center gap-2.5 text-section text-fg">
              <Icon icon={active.icon} className="text-accent" />
              {active.title}
            </h2>
            {active.content}
          </div>
        )}
      </div>
      {ownPhone?.({ active: activeId, open: setOpenPanel, close: closePanel })}
      {!ownPhone && footer && !(docked && active.dock?.hidesFooter) && <div className={cx('shrink-0 border-t border-border bg-surface-1', !wide && 'short:col-start-2 short:row-start-3 short:min-w-0 short:pointer-coarse:max-h-[55dvh] short:pointer-coarse:overflow-y-auto')}>{footer}</div>}
      {!wide &&
        !ownPhone &&
        (active ? (
          <Dock key={active.id} title={active.title} start={active.dock?.start} hint={active.dock?.hint} onBack={closePanel}>
            {active.content}
          </Dock>
        ) : (
          tabs
        ))}
      <ExportSheet open={exporting} onClose={() => setExporting(false)} exporter={exporter} options={exportOptions} blocker={exportBlocker} />
      <p role="status" className="sr-only">
        {exporter.phase === 'idle' ? spoken : exporter.announcement}
      </p>
      <LeaveGuard active={busy || dirty} {...(busy ? LEAVE_BUSY : LEAVE_DIRTY)} />
    </div>
  )
}
