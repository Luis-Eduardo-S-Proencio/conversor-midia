/**
 * Versão nova do app. O service worker baixa e assume a versão nova sozinho, mas a tela aberta continua com o código
 * antigo até recarregar, e no celular o app instalado pode ficar dias em segundo plano. Aqui: procura versão nova
 * quando o app volta para a frente, avisa quando ela está pronta e atende o "Atualizar app" do menu.
 */
import { useSyncExternalStore } from 'react'
import { siteState } from '../workers/site-version'

/** Intervalo mínimo entre as procuras ao voltar para o app. */
const CHECK_EVERY_MS = 30 * 60 * 1000

let ready = false
const listeners = new Set<() => void>()

function markReady(): void {
  if (ready) return
  ready = true
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Há uma versão nova guardada no aparelho, e esta tela ainda usa a anterior. */
export const useUpdateReady = (): boolean => useSyncExternalStore(subscribe, () => ready)

/** Acompanha as versões novas enquanto o app está aberto. Chamado uma vez, ao abrir. */
export function watchForUpdates(): void {
  const container = navigator.serviceWorker
  // Na primeira visita o service worker também "assume", mas não há versão anterior: não é atualização.
  let controlled = container.controller !== null
  container.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true
      return
    }
    // Confere se o código desta tela mudou mesmo: uma versão que só mexe em outro arquivo não pede nada à pessoa.
    void siteState().then((state) => {
      if (state === 'updated') markReady()
    })
  })

  let checkedAt = Date.now()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - checkedAt < CHECK_EVERY_MS) return
    checkedAt = Date.now()
    container
      .getRegistration()
      .then((registration) => registration?.update())
      .catch((error: unknown) => {
        // Sem internet: tenta de novo na próxima volta.
        if (import.meta.env.DEV) console.error(error)
      })
  })
}

/** Espera a versão nova terminar de ser guardada e assumir. */
function activated(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === 'activated') resolve()
      if (worker.state === 'redundant') reject(new Error('A versão nova não foi instalada.'))
    }
    worker.addEventListener('statechange', check)
    check()
  })
}

export type UpdateResult = 'ready' | 'current' | 'failed'

/** Procura uma versão nova e, se houver, deixa tudo guardado: com "ready", basta recarregar (`reloadApp`). */
export async function prepareUpdate(): Promise<UpdateResult> {
  const state = await siteState()
  if (state === 'current') return 'current'
  if (state === 'unreachable') return 'failed'
  try {
    const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (registration) {
      await registration.update()
      const worker = registration.installing ?? registration.waiting
      if (worker) await activated(worker)
    }
  } catch (error) {
    if (import.meta.env.DEV) console.error(error)
    return 'failed'
  }
  markReady()
  return 'ready'
}

export function reloadApp(): void {
  window.location.reload()
}
