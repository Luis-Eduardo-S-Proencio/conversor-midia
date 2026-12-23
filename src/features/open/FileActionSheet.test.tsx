import { useState } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { ToastProvider } from '../../components/ui/Toast'
import { clearHandOff, peekHandOff } from '../shared/file-handoff'
import { FileActionSheet } from './FileActionSheet'
import type { OpenedMedia } from './useOpenMedia'

const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'praia.jpg', { type: 'image/jpeg' })
const logo = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', { type: 'image/png' })
const clip = new File([new Uint8Array([0, 0, 0, 8])], 'ferias.mp4', { type: 'video/mp4' })
const movie = new File([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], 'filme.mkv', { type: 'video/x-matroska' })
const song = new File([new Uint8Array([0x49, 0x44, 0x33])], 'musica.mp3', { type: 'audio/mpeg' })
const contract = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'contrato.pdf', { type: 'application/pdf' })
const report = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'relatorio.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })

function Harness({ initial }: { initial: OpenedMedia }) {
  const [opened, setOpened] = useState<OpenedMedia | null>(initial)
  return (
    <>
      <h1>Início</h1>
      <FileActionSheet opened={opened} onClose={() => setOpened(null)} onChooseAnother={() => {}} />
    </>
  )
}

function renderSheet(initial: OpenedMedia) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Harness initial={initial} /> },
      { path: '/imagens/:tool', element: <h1>Ferramenta de imagem</h1> },
      { path: '/videos/:tool', element: <h1>Ferramenta de vídeo</h1> },
      { path: '/audio/:tool', element: <h1>Ferramenta de áudio</h1> },
      { path: '/documentos/:tool', element: <h1>Ferramenta de documento</h1> },
    ],
    { initialEntries: ['/'] },
  )
  return {
    router,
    screenPromise: render(
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>,
    ),
  }
}

afterEach(() => {
  for (const kind of ['image', 'video', 'audio', 'document'] as const) clearHandOff(peekHandOff(kind) ?? [])
})

describe('"O que fazer com este arquivo?"', () => {
  it('uma foto: as ferramentas de imagem, em grupos, com o arquivo e o formato', async () => {
    const { screenPromise } = renderSheet({ kind: 'image', files: [photo], formatLabel: 'JPG' })
    const screen = await screenPromise
    const sheet = screen.getByRole('dialog', { name: 'O que fazer com este arquivo?' })
    await expect.element(sheet).toBeVisible()
    await expect.element(sheet.getByText('praia.jpg')).toBeVisible()
    await expect.element(sheet.getByText('JPG', { exact: true })).toBeVisible()
    const names = sheet.getByRole('link').elements().map((link) => link.textContent ?? '')
    expect(names[0]).toMatch(/^Editar imagem.*Recomendado/)
    // Precisam de duas ou mais.
    expect(names.some((name) => name.startsWith('Criar colagem') || name.startsWith('Comparar imagens'))).toBe(false)
    const groups = sheet.getByRole('heading', { level: 3 }).elements().map((heading) => heading.textContent)
    expect(groups).toEqual(['Principais', 'Mais ferramentas'])
  })

  it('várias fotos: só as ferramentas que trabalham com várias', async () => {
    const { screenPromise } = renderSheet({ kind: 'image', files: [photo, logo], formatLabel: 'JPG' })
    const screen = await screenPromise
    const sheet = screen.getByRole('dialog', { name: 'O que fazer com estas imagens?' })
    await expect.element(sheet).toBeVisible()
    await expect.element(sheet.getByText('2 imagens')).toBeVisible()
    expect(sheet.getByRole('link', { name: /Remover fundo/ }).elements()).toHaveLength(0)
    await expect.element(sheet.getByRole('link', { name: /Criar colagem/ })).toBeVisible()
    await expect.element(sheet.getByRole('link', { name: /Editar imagem/ })).toBeVisible()
  })

  it('um vídeo: o editor vem primeiro, como recomendado', async () => {
    const { screenPromise } = renderSheet({ kind: 'video', files: [clip], formatLabel: 'MP4', fileKind: 'mp4' })
    const screen = await screenPromise
    const links = screen.getByRole('dialog').getByRole('link')
    expect(links.elements().some((link) => (link.textContent ?? '').startsWith('Unir vídeos'))).toBe(false)
    expect(links.elements()[0]?.textContent).toMatch(/^Editar vídeo\s*Recomendado/)
    const names = links.elements().map((link) => link.textContent ?? '')
    for (const title of ['Converter vídeo', 'Comprimir vídeo', 'Criar GIF']) expect(names.some((name) => name.startsWith(title))).toBe(true)
    // Mudar resolução, FPS e bitrate e Extrair áudio entraram no Comprimir e no Converter: não aparecem à parte.
    expect(names.some((name) => /^(Mudar resolução|FPS e bitrate|Extrair áudio)/.test(name))).toBe(false)
  })

  it('um MKV: todas as de vídeo o abrem, o editor primeiro', async () => {
    const { router, screenPromise } = renderSheet({ kind: 'video', files: [movie], formatLabel: 'MKV', fileKind: 'mkv' })
    const screen = await screenPromise
    const names = screen.getByRole('dialog').getByRole('link').elements().map((link) => link.textContent ?? '')
    expect(names[0]).toMatch(/^Editar vídeo\s*Recomendado/)
    expect(names.map((name) => /^(Editar vídeo|Converter vídeo|Comprimir vídeo|Criar GIF)/.exec(name)?.[0]).sort()).toEqual(['Comprimir vídeo', 'Converter vídeo', 'Criar GIF', 'Editar vídeo'])
    await screen.getByRole('link', { name: /^Converter vídeo/ }).click()
    await expect.element(screen.getByRole('heading', { name: 'Ferramenta de vídeo' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/videos/converter')
    expect(peekHandOff('video')?.map((file) => file.name)).toEqual(['filme.mkv'])
  })

  it('sons: o Editar áudio vem primeiro, com Converter e Comprimir; gravar fica de fora', async () => {
    const { screenPromise } = renderSheet({ kind: 'audio', files: [song, song], formatLabel: 'MP3' })
    const screen = await screenPromise
    const names = screen.getByRole('dialog').getByRole('link').elements().map((link) => link.textContent ?? '')
    expect(names[0]).toMatch(/^Editar áudio\s*Recomendado/)
    expect(names.map((name) => /^\p{L}+ áudio/u.exec(name)?.[0])).toEqual(['Editar áudio', 'Converter áudio', 'Comprimir áudio'])
  })

  it('um PDF: as principais primeiro, e as do grupo PDF com o próprio nome', async () => {
    const screen = await renderSheet({ kind: 'document', files: [contract], formatLabel: 'PDF', fileKind: 'pdf' }).screenPromise
    const names = screen.getByRole('dialog').getByRole('link').elements().map((link) => link.textContent ?? '')
    expect(names.slice(0, 3).map((name) => /^\p{L}+ PDF/u.exec(name)?.[0])).toEqual(['Editar PDF', 'Converter PDF', 'Comprimir PDF'])
    for (const title of ['Dividir PDF', 'Girar PDF', 'Organizar páginas', 'Extrair páginas', 'Adicionar marca-d’água', 'Numerar páginas']) expect(names.filter((name) => name.startsWith(title)), title).toHaveLength(1)
    // Juntar pede dois; as outras funções ficam dentro da ferramenta delas.
    const inside = ['Juntar PDF', 'Excluir páginas', 'PDF para Word', 'Desbloquear PDF', 'Extrair texto']
    expect(names.some((name) => inside.some((title) => name.startsWith(title)))).toBe(false)
  })

  it('dois PDFs: Juntar PDF, e não o que trabalha com um só', async () => {
    const screen = await renderSheet({ kind: 'document', files: [contract, contract], formatLabel: 'PDF', fileKind: 'pdf' }).screenPromise
    const names = screen.getByRole('dialog').getByRole('link').elements().map((link) => link.textContent ?? '')
    expect(names.some((name) => name.startsWith('Juntar PDF'))).toBe(true)
    expect(names.some((name) => /^(Dividir|Girar|Editar) PDF/.test(name))).toBe(false)
  })

  it('um documento do Word: só o Converter PDF', async () => {
    const screen = await renderSheet({ kind: 'document', files: [report], formatLabel: 'DOCX', fileKind: 'docx' }).screenPromise
    const names = screen.getByRole('dialog').getByRole('link').elements().map((link) => link.textContent ?? '')
    expect(names).toHaveLength(1)
    expect(names[0]).toMatch(/^Converter PDF/)
  })

  it('fotos em "Imagens para PDF": o Converter PDF abre já nas imagens, com elas', async () => {
    const { router, screenPromise } = renderSheet({ kind: 'image', files: [photo, logo], formatLabel: 'JPG' })
    const screen = await screenPromise
    await screen.getByRole('link', { name: /^Imagens para PDF/ }).click()
    await expect.element(screen.getByRole('heading', { name: 'Ferramenta de documento' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/documentos/converter')
    expect(router.state.location.search).toBe('?de=imagens')
    expect(peekHandOff('image')?.map((file) => file.name)).toEqual(['praia.jpg', 'logo.png'])
  })

  it('a ferramenta escolhida recebe os arquivos e toma o lugar do painel no histórico', async () => {
    const { router, screenPromise } = renderSheet({ kind: 'image', files: [photo, logo], formatLabel: 'JPG' })
    const screen = await screenPromise
    await screen.getByRole('link', { name: /^Comprimir imagem/ }).click()
    await expect.element(screen.getByRole('heading', { name: 'Ferramenta de imagem' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/imagens/comprimir')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(peekHandOff('image')?.map((file) => file.name)).toEqual(['praia.jpg', 'logo.png'])
  })

  it('fechar não entrega nada', async () => {
    const { screenPromise } = renderSheet({ kind: 'image', files: [photo], formatLabel: 'JPG' })
    const screen = await screenPromise
    await screen.getByRole('button', { name: 'Fechar' }).click()
    await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument()
    expect(peekHandOff('image')).toBeNull()
  })
})
