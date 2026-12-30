import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { ToastProvider } from '../../../components/ui/Toast'
import { ACCEPTED_LABEL } from '../shared/constants'
import { CollagePage } from './CollagePage'

function openPage() {
  const router = createMemoryRouter([{ path: '/', element: <CollagePage /> }])
  return render(
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>,
  )
}

describe('Colagem, antes de escolher as fotos', () => {
  it('diz todos os formatos que abre', async () => {
    const screen = await openPage()
    await expect.element(screen.getByText(`${ACCEPTED_LABEL}, de 2 a 15 fotos.`)).toBeInTheDocument()
  })
})

describe('Colagem, com mais fotos que o limite', () => {
  async function photos(count: number): Promise<File[]> {
    const canvas = new OffscreenCanvas(60, 40)
    canvas.getContext('2d')?.fillRect(0, 0, 60, 40)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    return Array.from({ length: count }, (_, index) => new File([blob], `foto-${index + 1}.png`, { type: 'image/png' }))
  }

  async function openWith(count: number) {
    const screen = await openPage()
    const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement
    const transfer = new DataTransfer()
    for (const file of await photos(count)) transfer.items.add(file)
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await expect.poll(() => document.querySelectorAll('button[aria-label^="Foto "]').length, { timeout: 15_000 }).toBe(Math.min(count, 15))
    return screen
  }

  it('com 16, entram 15, e o aviso aparece acima da colagem, sem abrir a aba Fotos', async () => {
    const screen = await openWith(16)
    const notice = screen.getByRole('region', { name: 'Colagem' }).getByText('1 foto ficou de fora: a colagem usa até 15.')
    await expect.element(notice).toBeVisible()
    const board = document.querySelector('[role="group"][aria-label^="Prévia da colagem"]') as HTMLElement
    expect(notice.element().getBoundingClientRect().bottom).toBeLessThan(board.getBoundingClientRect().top)
  })

  it('com 15, entram todas, sem aviso', async () => {
    const screen = await openWith(15)
    expect(screen.getByText(/de fora/).elements()).toHaveLength(0)
  })
})
