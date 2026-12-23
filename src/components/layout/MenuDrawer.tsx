import { ChevronLeft, ChevronRight, Download, Moon, RefreshCw, Share2, Sun, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { prepareUpdate, reloadApp } from '../../app/app-update'
import { useTheme, type Theme } from '../../app/theme'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { Logo } from '../brand/Logo'
import { Button, IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { Icon } from '../ui/Icon'
import { SegmentedControl } from '../ui/SegmentedControl'
import { useToast } from '../ui/toast-context'
import { useMediaQuery } from '../ui/useMediaQuery'
import { useModalDialog } from '../ui/useModalDialog'
import { installPlatform, requestInstall, useInstallMode } from './install-app'
import { InstallSteps } from './InstallSteps'
import { PhoneMenu } from './PhoneMenu'
import { appUrl, shareApp } from './share-app'
import { TransitionLink } from './TransitionLink'

const ROW =
  'flex min-h-13 w-full items-center gap-3.5 px-4 py-2 text-left text-label text-fg transition-colors duration-(--dur-1) hover:pointer-fine:bg-surface-3 focus-visible:-outline-offset-2 active:bg-surface-hover'

function RowContent({ icon, busy = false, children }: { icon: LucideIcon; busy?: boolean; children: ReactNode }) {
  return (
    <>
      <Icon icon={icon} className={cx('text-fg-muted', busy && 'animate-spin')} />
      <span className="min-w-0 flex-1">{children}</span>
      <Icon icon={ChevronRight} size="sm" className="text-fg-subtle" />
    </>
  )
}

const THEMES: ReadonlyArray<{ value: Theme; label: ReactNode }> = [
  { value: 'dark', label: <span className="flex items-center gap-2"><Icon icon={Moon} size="sm" />Escuro</span> },
  { value: 'light', label: <span className="flex items-center gap-2"><Icon icon={Sun} size="sm" />Claro</span> },
]

const FOOTER_LINK =
  '-mx-1 flex min-h-11 items-center rounded-sm px-1 text-secondary text-fg-muted underline-offset-4 hover:text-fg hover:underline'

const FOOTER_LINKS = [
  { to: '/sobre', label: 'Sobre o Moldak' },
  { to: '/termos', label: 'Termos de uso' },
  { to: '/privacidade', label: 'Política de privacidade' },
] as const

/** O nome do passo do menu no histórico: com ele, voltar de uma página aberta pelo menu do celular o reabre. */
export const MENU_STEP = 'menu'

interface MenuDrawerProps {
  open: boolean
  onClose: () => void
}

/**
 * Menu (☰). No celular, uma tela inteira (`PhoneMenu`), com as mesmas ações. No computador e no tablet, gaveta que entra pela esquerda com "Instalar app" (enquanto o app não está instalado),
 * "Atualizar app" (procura versão nova e recarrega), "Compartilhar app" (folha do sistema; sem ela, copia o link) e o tema (escuro ou claro); no rodapé,
 * Sobre o Moldak, Termos de uso e Política de privacidade. Sem o pedido de instalação
 * do navegador, "Instalar app" mostra o passo a passo do aparelho dentro do próprio menu.
 * Na gaveta, os links substituem a entrada do menu no histórico: voltar da página aberta leva de volta à tela de antes.
 * No celular, a entrada fica: voltar da página reabre o menu, de onde a pessoa parou (23/12/2026, a pedido).
 */
export function MenuDrawer({ open, onClose }: MenuDrawerProps) {
  const menuTitleId = useId()
  const installTitleId = useId()
  const [view, setView] = useState<'menu' | 'install'>('menu')
  const [wasOpen, setWasOpen] = useState(open)
  const installMode = useInstallMode()
  const [theme, setTheme] = useTheme()
  const toast = useToast()
  const { ref, onCancel, onClick } = useModalDialog(open, onClose, { historyId: MENU_STEP })
  const installRow = useRef<HTMLButtonElement>(null)
  const installHeading = useRef<HTMLHeadingElement>(null)
  const switched = useRef(false)
  const [updating, setUpdating] = useState(false)
  const stillOpen = useRef(open)
  const themeRow = useRef<HTMLDivElement>(null)
  const phone = useMediaQuery(PHONE_HOME)

  // Cada abertura começa pelo menu.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setView('menu')
  }

  useEffect(() => {
    stillOpen.current = open
    return () => {
      stillOpen.current = false
    }
  }, [open])

  // Ao trocar de vista dentro da gaveta, o foco acompanha (título do passo a passo, ou de volta ao item).
  useEffect(() => {
    if (!switched.current) return
    switched.current = false
    if (view === 'install') installHeading.current?.focus()
    else installRow.current?.focus()
  }, [view])

  function showView(next: 'menu' | 'install') {
    switched.current = true
    setView(next)
  }

  function install() {
    if (installMode !== 'prompt') {
      showView('install')
      return
    }
    // Sem esperar nada antes: o navegador só abre o pedido dentro do toque da pessoa.
    requestInstall().then(
      (outcome) => {
        if (outcome === 'accepted') toast({ message: 'O Moldak foi instalado.', tone: 'success' })
      },
      (error: unknown) => {
        if (import.meta.env.DEV) console.error(error)
        toast({ message: 'Não foi possível abrir a instalação. Use o menu do navegador e toque em Instalar app.' })
      },
    )
    onClose()
  }

  function changeTheme(next: Theme) {
    // A opção ainda não marcada é a que a pessoa acabou de escolher: a troca sai dela.
    setTheme(next, themeRow.current?.querySelector('[role="radio"][aria-checked="false"]') ?? themeRow.current)
  }

  async function update() {
    if (updating) return
    setUpdating(true)
    const result = await prepareUpdate()
    setUpdating(false)
    if (result === 'ready') {
      // Com o menu já fechado, a pessoa pode estar com arquivos abertos: quem oferece é o aviso (UpdateNotice).
      if (stillOpen.current) reloadApp()
      return
    }
    // O aviso aparece fora da gaveta.
    if (stillOpen.current) onClose()
    if (result === 'current') toast({ message: 'O app já está na versão mais recente.', tone: 'success' })
    else toast({ message: 'Não foi possível atualizar. Verifique a internet e tente novamente.', tone: 'danger' })
  }

  function share() {
    // A folha do sistema abre já no toque; o menu fecha junto, e o aviso aparece fora da gaveta.
    const outcome = shareApp()
    onClose()
    outcome.then(
      (result) => {
        if (result === 'copied') toast({ message: 'Link copiado.', tone: 'success' })
        if (result === 'failed') toast({ message: `Endereço do app: ${appUrl()}` })
      },
      (error: unknown) => {
        if (import.meta.env.DEV) console.error(error)
      },
    )
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={view === 'menu' ? menuTitleId : installTitleId}
      onCancel={onCancel}
      onClick={onClick}
      className={phone ? 'menu-dialog' : 'drawer-dialog'}
    >
      <div
        className={cx(
          'flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-fg',
          phone ? 'menu-screen pr-[env(safe-area-inset-right)]' : 'drawer-panel border-r border-border bg-surface-1 shadow-2',
        )}
      >
        {view === 'menu' && phone ? (
          <PhoneMenu
            titleId={menuTitleId}
            installable={installMode !== 'installed'}
            installButton={installRow}
            updating={updating}
            theme={theme}
            onInstall={install}
            onUpdate={() => void update()}
            onShare={share}
            themeRow={themeRow}
            onTheme={changeTheme}
            onClose={onClose}
          />
        ) : view === 'menu' ? (
          <>
            <div className="flex h-(--header-h) shrink-0 items-center justify-between gap-2 pr-2 pl-5">
              <h2 id={menuTitleId} className="sr-only">
                Menu
              </h2>
              <Logo />

              <IconButton icon={X} label="Fechar menu" onClick={onClose} />
            </div>
            <div className="px-3 pt-2">
              <ul className="overflow-hidden rounded-lg bg-surface-2">
                {installMode !== 'installed' && (
                  <li className="border-b border-border">
                    <button ref={installRow} type="button" onClick={install} className={ROW}>
                      <RowContent icon={Download}>Instalar app</RowContent>
                    </button>
                  </li>
                )}
                <li className="border-b border-border">
                  <button type="button" onClick={() => void update()} aria-busy={updating || undefined} className={ROW}>
                    <RowContent icon={RefreshCw} busy={updating}>
                      {updating ? 'Verificando atualização...' : 'Atualizar app'}
                    </RowContent>
                  </button>
                </li>
                <li>
                  <button type="button" onClick={share} className={ROW}>
                    <RowContent icon={Share2}>Compartilhar app</RowContent>
                  </button>
                </li>
              </ul>
              <div ref={themeRow} className="mt-5 px-1">
                <SegmentedControl
                  label="Tema"
                  options={THEMES}
                  value={theme}
                  onChange={changeTheme}
                />
              </div>
            </div>
            <nav aria-label="Sobre e documentos" className="mt-auto px-5 pt-6 pb-5">
              <ul className="grid justify-items-start gap-0.5">
                {FOOTER_LINKS.map((link) => (
                  <li key={link.to}>
                    <TransitionLink to={link.to} replace className={FOOTER_LINK}>
                      {link.label}
                    </TransitionLink>
                  </li>
                ))}
              </ul>
            </nav>
          </>
        ) : (
          <>
            <div className="flex h-(--header-h) shrink-0 items-center gap-1 px-2">
              <IconButton icon={ChevronLeft} label="Voltar ao menu" onClick={() => showView('menu')} />
              <h2 ref={installHeading} id={installTitleId} tabIndex={-1} className="text-label font-semibold focus:outline-none">
                Instalar o app
              </h2>
            </div>
            <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain px-4 pt-2 pb-5">
              <p className="text-secondary text-fg-muted">
                Instalado, o Moldak abre pelo ícone na tela inicial, em tela cheia, como os outros apps.
              </p>
              <InstallSteps platform={installPlatform()} />
              <Button block onClick={onClose}>
                Entendi
              </Button>
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
