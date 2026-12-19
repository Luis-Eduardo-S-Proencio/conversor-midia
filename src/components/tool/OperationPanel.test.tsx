import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import type { Operation } from '../../core/operation'
import { Button } from '../ui/Button'
import { PANEL_DELAY } from '../ui/useDelayedFlag'
import { OperationError } from './OperationError'
import { OperationPanel, OperationSlot } from './OperationPanel'
import { useOperationTime } from './processing'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const VIDEO: Operation = { id: 1, title: 'Comprimindo o vídeo', subject: 'video-familia.mp4' }

describe('OperationPanel', () => {
  it('mostra a porcentagem real e acompanha as mudanças', async () => {
    const screen = await render(<OperationPanel operation={{ ...VIDEO, value: 0.684, step: 'Gravando', hint: 'Faltam cerca de 30 s' }} onCancel={() => {}} />)
    const bar = screen.getByRole('progressbar', { name: 'Comprimindo o vídeo' })
    await expect.element(bar).toHaveAttribute('aria-valuenow', '68')
    await expect.element(screen.getByText('video-familia.mp4')).toBeVisible()
    await expect.element(screen.getByText('Gravando')).toBeVisible()
    await expect.element(screen.getByText('Faltam cerca de 30 s')).toBeVisible()
    await screen.rerender(<OperationPanel operation={{ ...VIDEO, value: 0.7 }} onCancel={() => {}} />)
    await expect.element(bar).toHaveAttribute('aria-valuenow', '70')
  })

  it('sem número de verdade: barra sem valor, nenhuma porcentagem e uma frase honesta', async () => {
    const screen = await render(<OperationPanel operation={VIDEO} />)
    const bar = screen.getByRole('progressbar', { name: 'Comprimindo o vídeo' })
    await expect.element(bar).not.toHaveAttribute('aria-valuenow')
    await expect.element(screen.getByText('Em andamento')).toBeVisible()
    expect(screen.container.textContent).not.toContain('%')
    // Sem cancelamento seguro, sem botão.
    expect(screen.getByRole('button').elements()).toHaveLength(0)
  })

  it('tudo processado ainda não é 100%: está finalizando', async () => {
    const screen = await render(<OperationPanel operation={{ ...VIDEO, value: 1 }} />)
    await expect.element(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '99')
    await expect.element(screen.getByText('Finalizando o resultado')).toBeVisible()
  })

  it('lote: uma parte da trilha por arquivo', async () => {
    const screen = await render(<OperationPanel operation={{ ...VIDEO, value: 0.48, parts: { total: 5, done: 2 } }} />)
    await expect.element(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '48')
    expect([...screen.container.querySelectorAll('[data-part]')].map((part) => part.getAttribute('data-part'))).toEqual(['done', 'done', 'current', 'waiting', 'waiting'])
  })

  it('cabe de 320 a 1280 px, com nomes longos', async () => {
    const operation = { ...VIDEO, title: 'Transformando as páginas em imagens', subject: `${'nome-muito-longo-'.repeat(8)}.mp4`, value: 0.99, step: 'Compactando o arquivo', hint: 'Faltam cerca de 2 h 30 min' }
    for (const width of [320, 768, 1280]) {
      await page.viewport(width, 800)
      const screen = await render(
        <div className="p-4">
          <OperationPanel operation={operation} onCancel={() => {}} />
        </div>,
      )
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
      await screen.unmount()
    }
  })
})

describe('OperationSlot', () => {
  function Screen({ onStart }: { onStart?: () => void }) {
    const [operation, setOperation] = useState<Operation | null>(null)
    return (
      <>
        <OperationSlot operation={operation} onCancel={() => setOperation(null)}>
          {(starting) => (
            <Button
              loading={starting}
              onClick={() => {
                onStart?.()
                setOperation(VIDEO)
              }}
            >
              Comprimir
            </Button>
          )}
        </OperationSlot>
        <button type="button" onClick={() => setOperation(null)}>
          Terminar
        </button>
      </>
    )
  }

  it('o que termina num instante nunca mostra o painel', async () => {
    const seen = vi.fn()
    const observer = new MutationObserver(() => {
      if (document.querySelector('[role="progressbar"]')) seen()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    const screen = await render(<Screen />)
    const start = screen.getByRole('button', { name: 'Comprimir' }).element() as HTMLButtonElement
    const finish = screen.getByRole('button', { name: 'Terminar' }).element() as HTMLButtonElement
    start.click()
    await expect.poll(() => start.getAttribute('aria-busy')).toBe('true')
    finish.click()
    await wait(PANEL_DELAY + 100)
    observer.disconnect()
    expect(seen).not.toHaveBeenCalled()
    expect(start.isConnected).toBe(true)
    expect(start.getAttribute('aria-busy')).toBeNull()
  })

  it('durou: o painel entra com o foco, e cancelar devolve o foco ao botão', async () => {
    const onStart = vi.fn()
    const screen = await render(<Screen onStart={onStart} />)
    await screen.getByRole('button', { name: 'Comprimir' }).click()
    await expect.element(screen.getByRole('group', { name: 'Comprimindo o vídeo' })).toHaveFocus()
    await screen.getByRole('button', { name: 'Cancelar' }).click()
    await expect.element(screen.getByRole('button', { name: 'Comprimir' })).toHaveFocus()
    expect(screen.getByRole('progressbar').elements()).toHaveLength(0)
    expect(onStart).toHaveBeenCalledOnce()
  })
})

it('OperationError: o motivo é anunciado e a operação pode ser repetida', async () => {
  const onRetry = vi.fn()
  const screen = await render(<OperationError onRetry={onRetry}>Faltou memória.</OperationError>)
  await expect.element(screen.getByRole('alert').getByText('Faltou memória.')).toBeVisible()
  await screen.getByRole('button', { name: 'Tentar novamente' }).click()
  expect(onRetry).toHaveBeenCalledOnce()
})

describe('useOperationTime', () => {
  function Time({ progress, samples }: { progress: number | undefined; samples?: number }) {
    return <p data-testid="time">{useOperationTime({ progress, active: true, samples }) ?? 'nada'}</p>
  }

  it('poucos saltos não dão estimativa; um ritmo de verdade, sim', { timeout: 15_000 }, async () => {
    const jumpy = await render(<Time progress={0.1} />)
    await jumpy.rerender(<Time progress={0.5} />)
    await wait(2300)
    await expect.element(jumpy.getByTestId('time')).toHaveTextContent('nada')
    for (const progress of [0.51, 0.52, 0.53, 0.54]) await jumpy.rerender(<Time progress={progress} />)
    await expect.element(jumpy.getByTestId('time')).toHaveTextContent('Faltam poucos segundos')
  })
})
