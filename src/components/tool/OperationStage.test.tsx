import { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import type { Operation } from '../../core/operation'
import { Button } from '../ui/Button'
import { OperationSlot } from './OperationPanel'
import { OperationStage } from './OperationStage'

const VIDEO: Operation = { id: 1, title: 'Comprimindo o vídeo', subject: 'video-familia.mp4', value: 0.4 }

async function photo(width: number, height: number): Promise<string> {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ff0000'
  context.fillRect(0, 0, width, height)
  return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/png' }))
}

/** Como nas ferramentas: a prévia no alto e o botão no fim de opções compridas. */
function Tool({ src, look = 'picture' }: { src?: string; look?: 'picture' | 'live' }) {
  const [operation, setOperation] = useState<Operation | null>(null)
  const cancel = () => setOperation(null)
  return (
    <>
      <OperationStage operation={operation} onCancel={cancel} look={look}>
        {src && <img src={src} alt="Prévia" style={{ width: 400, height: 300, objectFit: 'contain' }} />}
      </OperationStage>
      <div style={{ height: 1500 }} />
      <OperationSlot onStage operation={operation} onCancel={cancel}>
        {(starting) => (
          <Button loading={starting} onClick={() => setOperation(VIDEO)}>
            Comprimir
          </Button>
        )}
      </OperationSlot>
    </>
  )
}

const loaded = () => expect.poll(() => (document.querySelector('img') as HTMLImageElement).complete).toBe(true)

describe('OperationStage', () => {
  beforeEach(() => page.viewport(1030, 640))

  it('o progresso aparece uma vez só, no lugar da prévia e inteiro na tela; cancelar volta ao botão', async () => {
    const screen = await render(<Tool src={await photo(800, 600)} />)
    await loaded()
    await screen.getByRole('button', { name: 'Comprimir' }).click()
    const group = screen.getByRole('group', { name: 'Comprimindo o vídeo' })
    await expect.element(group).toHaveFocus()
    expect(screen.getByRole('progressbar').elements()).toHaveLength(1)
    await expect.element(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
    await expect.poll(() => group.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(0)
    expect(group.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(640)
    // A prévia continua montada, mas fora do teclado e do leitor de tela.
    expect(screen.getByRole('img').elements()).toHaveLength(0)
    expect(document.querySelector('img')).not.toBeNull()

    await screen.getByRole('button', { name: 'Cancelar' }).click()
    const button = screen.getByRole('button', { name: 'Comprimir' })
    await expect.element(button).toHaveFocus()
    await expect.poll(() => button.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(640)
    expect(screen.getByRole('progressbar').elements()).toHaveLength(0)
    await expect.element(screen.getByRole('img', { name: 'Prévia' })).toBeInTheDocument()
  })

  it('a foto da prévia vira o fundo, inteira', async () => {
    const screen = await render(<Tool src={await photo(800, 600)} />)
    await loaded()
    await screen.getByRole('button', { name: 'Comprimir' }).click()
    await expect.element(screen.getByRole('progressbar')).toBeInTheDocument()
    const canvas = document.querySelector('canvas')!
    expect([...canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data]).toEqual([255, 0, 0, 255])
  })

  it('imagem que o navegador não mostra: o painel, sem quadro vazio', async () => {
    const broken = URL.createObjectURL(new Blob(['II*\0'], { type: 'image/tiff' }))
    const screen = await render(<Tool src={broken} />)
    await loaded()
    await screen.getByRole('button', { name: 'Comprimir' }).click()
    await expect.element(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
    expect(document.querySelector('canvas')).toBeNull()
  })

  it('sem prévia (áudio, ZIP): não ocupa lugar até começar, e o painel aparece', async () => {
    const screen = await render(<Tool />)
    expect(document.querySelector('.op-stage')).toBeNull()
    await screen.getByRole('button', { name: 'Comprimir' }).click()
    await expect.element(screen.getByRole('group', { name: 'Comprimindo o vídeo' })).toHaveFocus()
  })

  it('sobre a própria prévia (colagem): ela continua à vista, sem responder', async () => {
    const screen = await render(<Tool look="live" src={await photo(800, 600)} />)
    await loaded()
    await screen.getByRole('button', { name: 'Comprimir' }).click()
    await expect.element(screen.getByRole('progressbar')).toBeInTheDocument()
    const image = document.querySelector('img')!
    expect(getComputedStyle(image).visibility).toBe('visible')
    expect(image.closest('[inert]')).not.toBeNull()
  })
})
