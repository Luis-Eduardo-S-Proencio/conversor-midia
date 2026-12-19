import { afterEach, describe, expect, it, vi } from 'vitest'
import { siteState } from '../workers/site-version'
import { prepareUpdate } from './app-update'

vi.mock('../workers/site-version', () => ({ siteState: vi.fn() }))

/** Um service worker de mentira, com o estado trocado pelo teste. */
function fakeWorker(state: ServiceWorkerState) {
  const target = new EventTarget() as EventTarget & { state: ServiceWorkerState }
  target.state = state
  return {
    worker: target as unknown as ServiceWorker,
    become(next: ServiceWorkerState) {
      target.state = next
      target.dispatchEvent(new Event('statechange'))
    },
  }
}

function fakeRegistration(installing: ServiceWorker | null, update = vi.fn(() => Promise.resolve())) {
  const registration = { installing, waiting: null, update } as unknown as ServiceWorkerRegistration
  vi.spyOn(navigator.serviceWorker, 'getRegistration').mockResolvedValue(registration)
  return update
}

describe('prepareUpdate', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('a mesma versão do servidor: nada a baixar', async () => {
    vi.mocked(siteState).mockResolvedValue('current')
    const update = fakeRegistration(null)
    expect(await prepareUpdate()).toBe('current')
    expect(update).not.toHaveBeenCalled()
  })

  it('sem internet: falha', async () => {
    vi.mocked(siteState).mockResolvedValue('unreachable')
    expect(await prepareUpdate()).toBe('failed')
  })

  it('versão nova: só fica pronta depois de guardada e ativa', async () => {
    vi.mocked(siteState).mockResolvedValue('updated')
    const { worker, become } = fakeWorker('installing')
    const update = fakeRegistration(worker)
    let result: string | undefined
    const pending = prepareUpdate().then((value) => {
      result = value
    })
    await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
    become('installed')
    become('activating')
    await Promise.resolve()
    expect(result).toBeUndefined()
    become('activated')
    await pending
    expect(result).toBe('ready')
  })

  it('a instalação não termina (a internet caiu no meio): falha, e a versão de antes continua', async () => {
    vi.mocked(siteState).mockResolvedValue('updated')
    const { worker, become } = fakeWorker('installing')
    const update = fakeRegistration(worker)
    const pending = prepareUpdate()
    await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
    become('redundant')
    expect(await pending).toBe('failed')
  })

  it('a versão nova já estava guardada: basta recarregar', async () => {
    vi.mocked(siteState).mockResolvedValue('updated')
    fakeRegistration(null)
    expect(await prepareUpdate()).toBe('ready')
  })
})
