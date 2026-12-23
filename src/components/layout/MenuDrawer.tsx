import { ChevronLeft } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { prepareUpdate, reloadApp } from '../../app/app-update'
import { useTheme, type Theme } from '../../app/theme'
import { PHONE_HOME } from '../../pages/home/home-layout'
import { Button, IconButton } from '../ui/Button'
import { cx } from '../ui/cx'
import { useToast } from '../ui/toast-context'
import { useMediaQuery } from '../ui/useMediaQuery'
import { useModalDialog } from '../ui/useModalDialog'
import { installPlatform, requestInstall, useInstallMode } from './install-app'
import { DrawerContent } from './DrawerContent'
import { InstallSteps } from './InstallSteps'
import { MenuContent } from './MenuContent'
import { appUrl, shareApp } from './share-app'

/** O nome do passo do menu no histórico: com ele, voltar de uma página aberta pelo menu o reabre. */
export const MENU_STEP = 'menu'

interface MenuDrawerProps {
  open: boolean
  onClose: () => void
}

/**
 * Menu (☰): tela inteira no celular (`MenuContent`) e, no computador e no tablet, um cartão que entra pela esquerda
 * (`DrawerContent`), com as mesmas ações: "Instalar app" (enquanto o app não está instalado), "Atualizar app"
 * (procura versão nova e recarrega), "Compartilhar app" (folha do sistema; sem ela, copia o link), o tema e Sobre,
 * Termos e Privacidade.
 * Sem o pedido de instalação do navegador, "Instalar app" mostra o passo a passo do aparelho dentro do próprio menu.
 * A entrada do menu fica no histórico: voltar de uma página aberta por ele o reabre, de onde a pessoa parou.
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

  const Content = phone ? MenuContent : DrawerContent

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
          phone ? 'menu-screen pr-[env(safe-area-inset-right)]' : 'drawer-panel overflow-y-auto overscroll-contain rounded-xl border border-border-strong bg-surface-1 shadow-3',
        )}
      >
        {view === 'menu' ? (
          <Content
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
