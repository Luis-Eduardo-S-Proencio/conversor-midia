import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import type { BatchItem } from './batch-state'
import { BatchFiles } from './BatchFiles'

const image = { format: 'jpeg', width: 64, height: 48, hasAlpha: false, animated: false } as const

const renderFiles = (items: BatchItem[]) =>
  render(
    <BatchFiles
      items={items}
      busy={items.some((item) => item.status === 'processing')}
      operation={null}
      onCancel={() => {}}
      headingRef={createRef()}
      progressVerb="Comprimindo"
      onAdd={() => {}}
      onRemove={() => {}}
      onClear={() => {}}
      onDownload={() => {}}
    />,
  )

describe('BatchFiles', () => {
  it('a barra de progresso diz o que a ferramenta está fazendo', async () => {
    const screen = await renderFiles([
      { id: 'a', name: 'foto.jpg', size: 1000, status: 'processing', image },
      { id: 'b', name: 'outra.jpg', size: 1000, status: 'queued', image },
    ])
    await expect.element(screen.getByRole('progressbar', { name: 'Comprimindo foto.jpg' })).toBeInTheDocument()
  })

  it('várias imagens: o botão adiciona mais', async () => {
    const screen = await renderFiles([{ id: 'a', name: 'foto.jpg', size: 1000, status: 'ready', image }])
    await expect.element(screen.getByRole('button', { name: 'Adicionar' })).toBeVisible()
  })

  it('a ferramenta pode ter a própria prévia, da imagem mostrada, enquanto não processa', async () => {
    const files = (items: BatchItem[]) => (
      <BatchFiles
        items={items}
        busy={false}
        operation={null}
        onCancel={() => {}}
        renderPreview={(previewed) => <p>Antes e depois de {previewed.name}</p>}
        headingRef={createRef()}
        progressVerb="Comprimindo"
        onAdd={() => {}}
        onRemove={() => {}}
        onClear={() => {}}
        onDownload={() => {}}
      />
    )
    const item = (id: string, status: BatchItem['status']): BatchItem => ({ id, name: `${id}.jpg`, size: 1000, status, image, previewUrl: `blob:${id}`, thumbnailUrl: `blob:${id}-mini` })
    const screen = await render(files([item('a', 'ready')]))
    await expect.element(screen.getByText('Antes e depois de a.jpg')).toBeVisible()
    expect(screen.getByRole('img', { name: /Pré-visualização/ }).elements()).toHaveLength(0)

    await screen.rerender(files([item('a', 'ready'), item('b', 'ready')]))
    await screen.getByRole('button', { name: 'Mostrar b.jpg' }).click()
    await expect.element(screen.getByText('Antes e depois de b.jpg')).toBeVisible()

    // Processando, a própria prévia (que usa a memória de uma foto inteira) dá lugar à comum.
    await screen.rerender(files([item('a', 'processing')]))
    await expect.element(screen.getByRole('img', { name: 'Pré-visualização de a.jpg' })).toBeInTheDocument()
    expect(screen.getByText(/Antes e depois/).elements()).toHaveLength(0)
  })

  it('o formato é o do arquivo aberto, e o TIFF de várias páginas avisa que só a primeira vale', async () => {
    const screen = await renderFiles([
      { id: 'a', name: 'foto.heic', size: 1000, status: 'ready', image: { ...image, format: 'heic' } },
      { id: 'b', name: 'scan.tif', size: 1000, status: 'ready', image: { ...image, format: 'tiff', pages: 3 } },
    ])
    await expect.element(screen.getByText(/^HEIC · 64 × 48/)).toBeVisible()
    await expect.element(screen.getByText(/apenas a primeira será usada/)).toBeVisible()
  })

  it('várias imagens: a primeira aparece grande, e tocar noutra miniatura a leva para a prévia', async () => {
    const screen = await renderFiles([
      { id: 'a', name: 'foto.jpg', size: 1000, status: 'ready', image, previewUrl: 'blob:a', thumbnailUrl: 'blob:a-mini' },
      { id: 'b', name: 'outra.jpg', size: 1000, status: 'ready', image, previewUrl: 'blob:b', thumbnailUrl: 'blob:b-mini' },
    ])
    await expect.element(screen.getByRole('img', { name: 'Pré-visualização de foto.jpg' })).toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: 'Mostrar foto.jpg' })).toHaveAttribute('aria-pressed', 'true')

    await screen.getByRole('button', { name: 'Mostrar outra.jpg' }).click()
    await expect.element(screen.getByRole('img', { name: 'Pré-visualização de outra.jpg' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Pré-visualização de foto.jpg' }).elements()).toHaveLength(0)
    await expect.element(screen.getByRole('button', { name: 'Mostrar outra.jpg' })).toHaveAttribute('aria-pressed', 'true')
    await expect.element(screen.getByRole('button', { name: 'Mostrar foto.jpg' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('observação do resultado aparece junto do arquivo, sem tom de erro', async () => {
    const screen = await renderFiles([
      { id: 'a', name: 'foto.jpg', size: 1000, status: 'done', image, output: { name: 'foto.jpg', size: 1000, note: 'Mantida a original.' } },
      { id: 'b', name: 'outra.jpg', size: 1000, status: 'done', image, output: { name: 'outra.jpg', size: 400 } },
    ])
    const note = screen.getByText('Mantida a original.')
    await expect.element(note).toBeVisible()
    expect(note.element().closest('p')?.className).not.toContain('text-danger')
  })
})
