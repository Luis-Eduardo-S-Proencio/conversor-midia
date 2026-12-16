import { expect, test, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { LazyPage } from './PdfPreview'

test('página que não pôde ser desenhada: avisa, em vez de ficar em branco', async () => {
  const screen = await render(<LazyPage ratio={0.7} url={undefined} alt="Página 1 de 2" broken onVisible={vi.fn()} className="w-60" />)
  await expect.element(screen.getByText('Não foi possível exibir esta página.')).toBeVisible()
})

test('página ainda por desenhar: pede o desenho e não avisa erro', async () => {
  const onVisible = vi.fn()
  const screen = await render(<LazyPage ratio={0.7} url={undefined} alt="Página 1 de 2" onVisible={onVisible} className="w-60" />)
  await vi.waitFor(() => expect(onVisible).toHaveBeenCalled())
  expect(screen.getByText('Não foi possível exibir esta página.').query()).toBeNull()
})
