import type { ComponentType } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { ToastProvider } from '../../../components/ui/Toast'
import type { KitFile, RunResult, ToolDefinition, WorkspaceProps } from '../../kit/types'
import type { ImageInfo } from './common'
import { colors, compare, favicon } from './info-tools'

type Draw = (context: OffscreenCanvasRenderingContext2D) => void

const SIDE = 120

async function image(name: string, draw: Draw = () => {}): Promise<KitFile<ImageInfo>> {
  const canvas = new OffscreenCanvas(SIDE, SIDE)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  draw(context)
  const file = new File([await canvas.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' })
  return { id: name, file, kind: 'png', status: 'ready', info: { width: SIDE, height: SIDE } }
}

const solid =
  (color: string): Draw =>
  (context) => {
    context.fillStyle = color
    context.fillRect(0, 0, SIDE, SIDE)
  }

function open<O extends object>(tool: ToolDefinition<O, ImageInfo>, files: ReadonlyArray<KitFile<ImageInfo>>, changes: Partial<O> = {}) {
  const Workspace = tool.Workspace as ComponentType<WorkspaceProps<O, ImageInfo>>
  return render(
    <ToastProvider>
      <Workspace files={files} options={{ ...tool.defaults, ...changes }} onChange={() => {}} busy={false} />
    </ToastProvider>,
  )
}

const run = <O extends object>(tool: ToolDefinition<O, ImageInfo>, files: ReadonlyArray<KitFile<ImageInfo>>, changes: Partial<O> = {}): Promise<RunResult> =>
  tool.run({ files, options: { ...tool.defaults, ...changes }, signal: new AbortController().signal, onProgress: () => {}, onStep: () => {} })

describe('Comparar imagens', () => {
  it('só diz que são iguais quando são', async () => {
    const [a, b] = [await image('a.png', solid('#808080')), await image('b.png', solid('#848484'))]
    const screen = await open(compare, [a, b])
    await expect.element(screen.getByRole('status')).toHaveTextContent('Há apenas diferenças pequenas, ignoradas pelo ajuste atual.')
    expect((await run(compare, [a, b])).details).toEqual([{ label: 'Diferença', value: 'Apenas pequenas, ignoradas' }])

    await screen.unmount()
    const same = await open(compare, [a, { ...a, id: 'c' }])
    await expect.element(same.getByRole('status')).toHaveTextContent('As imagens são iguais.')
    expect((await run(compare, [a, a])).details).toEqual([{ label: 'Diferença', value: 'Nenhuma' }])
  })
})

describe('Extrair cores', () => {
  it('imagem toda transparente: explica na tela e ao exportar', async () => {
    const empty = await image('vazia.png')
    const screen = await open(colors, [empty])
    await expect.element(screen.getByText('Esta imagem é totalmente transparente: não há cores para extrair.')).toBeVisible()
    await expect(run(colors, [empty])).rejects.toThrow('Esta imagem é totalmente transparente: não há cores para extrair.')
  })

  it('o ponto transparente não vira preto', async () => {
    const half = await image('metade.png', (context) => {
      context.fillStyle = '#ff0000'
      context.fillRect(0, 0, SIDE / 2, SIDE)
    })
    const screen = await open(colors, [half])
    const picture = screen.getByRole('img', { name: 'metade.png' })
    await expect.element(picture).toBeVisible()
    await picture.click({ position: { x: 100, y: 60 } })
    await expect.element(screen.getByText('Este ponto é transparente.')).toBeVisible()
    await picture.click({ position: { x: 20, y: 60 } })
    await expect.element(screen.getByRole('list', { name: 'Cor do ponto tocado' }).getByText('#ff0000', { exact: true })).toBeVisible()
  })
})

describe('Criar favicon', () => {
  it('a prévia de 180 px é o ícone do arquivo: fundo branco e cantos retos', async () => {
    const icon = await image('logo.png', (context) => {
      context.fillStyle = '#ff0000'
      context.fillRect(40, 40, 40, 40)
    })
    const screen = await open(favicon, [icon], { radius: 50 })
    const preview = screen.getByRole('img', { name: 'Prévia do ícone' })
    await expect.element(preview).toBeVisible()
    const { backgroundColor, borderTopLeftRadius } = getComputedStyle(preview.element())
    expect([backgroundColor, borderTopLeftRadius]).toEqual(['rgb(255, 255, 255)', '0px'])
  })

  it('sem nome do site, o manifesto leva um nome', async () => {
    const icon = await image('logo.png', solid('#ff0000'))
    for (const [name, saved] of [['  ', 'Meu site'], [' Loja ', 'Loja']] as const) {
      const { files } = await run(favicon, [icon], { name })
      const manifest = JSON.parse((await files.find((file) => file.name === 'site.webmanifest')?.blob.text()) ?? '{}') as Record<string, unknown>
      expect(manifest).toMatchObject({ name: saved, short_name: saved })
    }
  })
})
