import { ChevronLeft, SlidersHorizontal, ToggleLeft, ToggleRight, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { DockContext, DockSlotContext, useDock, type DockValue } from './dock-context'
import { dockLook } from './dock-look'
import { Icon } from './Icon'
import { FADE, useHiddenSides } from './useHiddenSides'

/*
 * Barra de edição do celular, em duas linhas fixas (28/12/2026, escolhida pelo usuário entre três): embaixo, as
 * opções do grupo; em cima, as ações do que está selecionado ou o controle da opção tocada. Nada sobe por cima da
 * foto. Os painéis dos editores são os mesmos do computador: dentro da barra, cada controle comum (régua, cor,
 * escolha, liga e desliga, botão) se desenha como um botão dela e abre na linha de cima.
 */

const CHIP =
  'pressable flex min-h-14 min-w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-center text-xs leading-tight font-medium whitespace-nowrap focus-visible:-outline-offset-2 disabled:opacity-40 short:min-h-12'

interface DockChipProps extends Omit<ComponentProps<'button'>, 'children'> {
  label: string
  icon?: LucideIcon
  /** A cor escolhida, no lugar do ícone. */
  swatch?: string
  danger?: boolean
  /** Abre um conjunto, e não um controle. */
  'data-folder-chip'?: ''
  /** No lugar do ícone e do nome (Copiar que vira Colar). */
  children?: ReactNode
}

/** Um botão da barra: ícone e nome curto; o nome inteiro vai para o leitor de tela. */
export function DockChip({ label, icon, swatch, danger, className, children, ...rest }: DockChipProps) {
  const look = dockLook(label)
  const text = look.short ?? label
  const on = [rest['aria-pressed'], rest['aria-expanded'], rest['aria-checked'], rest['aria-selected']].includes(true)
  return (
    <button type="button" data-chip="" {...rest} aria-label={rest['aria-label'] ?? (text === label && !children ? undefined : label)} className={cx(CHIP, on ? 'bg-accent-soft text-accent forced-colors:underline' : danger ? 'text-danger' : 'text-fg-muted', className)}>
      {children ?? (
        <>
          {swatch ? <span aria-hidden="true" className="size-5 rounded-full border border-border-strong shadow-1" style={{ backgroundColor: swatch }} /> : <Icon icon={icon ?? look.icon ?? SlidersHorizontal} />}
          <span className="line-clamp-2 max-w-24 text-balance whitespace-normal">{text}</span>
        </>
      )}
    </button>
  )
}

interface DockOptionProps {
  label: ReactNode
  icon?: LucideIcon
  swatch?: string
  disabled?: boolean
  /** Abre sozinha (a escrita de um texto novo, a gravação que começou). */
  autoOpen?: boolean
  /** O controle, igual ao do computador. */
  children: ReactNode
}

/** Um controle (ou um conjunto que só faz sentido junto): no computador, ele mesmo; na barra, um botão que o abre em cima. */
export function DockOption(props: DockOptionProps) {
  const dock = useDock()
  return dock ? <Option dock={dock} {...props} /> : props.children
}

function Option({ dock, label, icon, swatch, disabled, autoOpen = false, children }: DockOptionProps & { dock: DockValue }) {
  const id = useId()
  const chip = useRef<HTMLButtonElement>(null)
  const { control, setOpen, scope } = dock
  const name = typeof label === 'string' ? label : 'Opção'
  const key = `${scope}:${name}`
  const open = dock.open === key

  useEffect(() => {
    if (autoOpen) setOpen(key)
  }, [autoOpen, key, setOpen])

  // Só pelo teclado isto aparece: ao abrir uma ação, o botão dela sai da tela; ao fechar, o controle sai. O foco segue o que ficou.
  const wasOpen = useRef(open)
  useEffect(() => {
    if (wasOpen.current === open) return
    wasOpen.current = open
    const focused = document.activeElement
    if (open && scope === 'selection' && !control?.contains(focused)) control?.querySelector('button')?.focus({ preventScroll: true })
    if (!open && (focused === null || focused === document.body)) chip.current?.focus({ preventScroll: true })
  }, [open, scope, control])

  return (
    <>
      <DockChip ref={chip} label={name} icon={icon} swatch={swatch} disabled={disabled} aria-expanded={open} onClick={() => setOpen(open ? null : key)} />
      {open &&
        control &&
        createPortal(
          <DockContext value={null}>
            <DockSlotContext value={true}>
              <div id={id} className="flex items-center gap-1 has-[[data-color-strip]]:items-start">
                {scope === 'selection' && (
                  <button type="button" aria-label="Voltar às ações" onClick={() => setOpen(null)} className="pressable -ml-3 grid size-11 shrink-0 place-items-center rounded-md text-fg-muted">
                    <Icon icon={ChevronLeft} />
                  </button>
                )}
                <div className="grid min-w-0 flex-1 gap-3">{children}</div>
              </div>
            </DockSlotContext>
          </DockContext>,
          control,
        )}
    </>
  )
}

interface DockSwitchProps {
  label: string
  checked: boolean
  disabled: boolean
  hint?: ReactNode
  onChange: (checked: boolean) => void
}

/** Liga e desliga na própria barra: um toque só, sem abrir nada. */
export function DockSwitch({ label, checked, disabled, hint, onChange }: DockSwitchProps) {
  const hintId = useId()
  return (
    <>
      <DockChip label={label} icon={dockLook(label).icon ?? (checked ? ToggleRight : ToggleLeft)} role="switch" aria-checked={checked} aria-describedby={hint ? hintId : undefined} disabled={disabled} onClick={() => onChange(!checked)} />
      {hint && (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
    </>
  )
}

/** O que vale para o que está selecionado: no computador, no lugar; na barra, a linha de cima. `id`: o selecionado. */
export function DockSelection({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  const dock = useDock()
  const setOpen = dock?.setOpen
  // Outro item selecionado: a linha volta às ações, senão o Excluir ficaria atrás do controle do anterior. Antes dos
  // efeitos comuns, em que uma opção pode pedir para abrir sozinha.
  useLayoutEffect(() => {
    setOpen?.(null)
    return () => setOpen?.(null)
  }, [id, setOpen])
  const value = useMemo(() => dock && { ...dock, scope: 'selection' as const }, [dock])
  if (!dock) return children
  return (
    dock.actions &&
    createPortal(
      // Escrevendo num texto, tocar aqui não tira o foco dele: o teclado sairia e a barra mudaria de lugar sob o dedo.
      <div role="group" aria-label={`Ações: ${name}`} className="contents" onMouseDown={(event) => event.preventDefault()}>
        <DockContext value={value}>{children}</DockContext>
      </div>,
      dock.actions,
    )
  )
}

/** Um conjunto grande de opções com nome próprio (Cabeçalho e rodapé): na barra, um botão que troca as opções; Voltar sai dele. */
export function DockFolder({ title, icon, children }: { title: string; icon?: LucideIcon; children: ReactNode }) {
  const dock = useDock()
  if (!dock) return children
  if (dock.folder === title) {
    return (
      <div data-folder-open="" className="contents">
        {children}
      </div>
    )
  }
  return (
    <DockChip
      label={title}
      icon={icon}
      data-folder-chip=""
      onClick={() => {
        dock.setOpen(null)
        dock.setFolder(title)
      }}
    />
  )
}

export const DockOnly = ({ children }: { children: ReactNode }) => useDock() && children
export const NotInDock = ({ children }: { children: ReactNode }) => (useDock() ? null : children)

/** As duas linhas, com o celular deitado: as opções na coluna da esquerda, e a linha de cima embaixo da prévia. */
const SIDE = 'short:col-start-1 short:row-span-3 short:row-start-2 short:w-24 short:flex-col short:border-t-0 short:border-r'

interface DockProps {
  title: string
  /** A opção que já vem aberta (Brilho, em Ajustes). */
  start?: string
  /** Na linha de cima, enquanto nada está aberto nem selecionado: o que fazer e, onde houver, a medida que vai sair. */
  hint?: ReactNode
  onBack: () => void
  children: ReactNode
}

/** As duas linhas, com as opções de um grupo do editor. */
export function Dock({ title, start, hint = 'Escolha uma opção abaixo.', onBack, children }: DockProps) {
  const [control, setControl] = useState<HTMLElement | null>(null)
  const [actions, setActions] = useState<HTMLElement | null>(null)
  const [open, setOpen] = useState<string | null>(start === undefined ? null : `panel:${start}`)
  const [folder, setFolder] = useState<string | null>(null)
  const back = useRef<HTMLButtonElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const actionRow = useRef<HTMLDivElement>(null)
  const { sides } = useHiddenSides(row, true)
  const { sides: actionSides } = useHiddenSides(actionRow, true)
  const value = useMemo<DockValue>(() => ({ control, actions, open, setOpen, folder, setFolder, scope: 'panel' }), [control, actions, open, folder])

  // O botão do grupo saiu da tela com o toque: pelo teclado, o foco continua na barra.
  useEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body) back.current?.focus({ preventScroll: true })
  }, [])

  function goBack() {
    setOpen(null)
    if (folder === null) onBack()
    else setFolder(null)
  }

  return (
    <>
      <div className="flex min-h-18 shrink-0 items-center border-t border-border bg-surface-1 short:col-start-2 short:row-start-4 short:min-h-0 short:min-w-0">
        <div ref={setControl} data-dock-control="" className="max-h-[34dvh] min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-1.5" />
        <div
          ref={(element) => {
            actionRow.current = element
            setActions(element)
          }}
          data-dock-actions=""
          className={cx('flex min-w-0 flex-1 overflow-x-auto overscroll-contain px-1 [scrollbar-width:none]', actionSides && FADE[actionSides])}
        />
        <p data-dock-hint="" className="flex-1 px-4 py-2 text-center text-caption font-normal text-fg-muted short:hidden">
          {hint}
        </p>
      </div>
      <div
        role="group"
        aria-label={title}
        data-editor-bar=""
        className={cx('flex shrink-0 border-t border-border px-1 pb-[env(safe-area-inset-bottom)]', SIDE)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.defaultPrevented) return
          event.preventDefault()
          if (open === null) goBack()
          else setOpen(null)
        }}
      >
        <button ref={back} type="button" aria-label={folder === null ? 'Voltar aos grupos' : `Voltar a ${title}`} onClick={goBack} className={cx(CHIP, 'min-w-14 border-r border-border text-fg-muted short:border-r-0 short:border-b')}>
          <Icon icon={ChevronLeft} />
          Voltar
        </button>
        <div ref={row} data-dock-row="" data-folder={folder ?? undefined} className={cx('flex min-w-0 flex-1 overflow-x-auto overscroll-contain [scrollbar-width:none] short:min-h-0 short:flex-col short:overflow-x-hidden short:overflow-y-auto', sides && FADE[sides], 'short:[mask-image:none]')}>
          <DockContext value={value}>{children}</DockContext>
        </div>
      </div>
    </>
  )
}
