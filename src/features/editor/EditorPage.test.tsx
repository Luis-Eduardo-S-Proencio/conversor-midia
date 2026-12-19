import { createRef } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { PANEL_DELAY } from '../../components/ui/useDelayedFlag'
import type { KitFile } from '../kit/types'
import { EditorPage } from './EditorPage'

const file = (id: string, changes: Partial<KitFile>): KitFile => ({ id, file: new File(['x'], `${id}.mp4`), kind: 'mp4', status: 'opening', ...changes })

function screenWith(opened: KitFile[], editor: React.ReactNode = null) {
  const page = (
    <EditorPage
      editor={editor}
      title="Editar vídeo"
      backTo="/videos"
      media="video"
      lead="Corte e una vídeos."
      input={{ kinds: ['mp4'], max: 5, noun: { one: 'vídeo', many: 'vídeos' } }}
      supported
      problems={[]}
      opened={opened}
      readingStep="Lendo a duração"
      onFiles={() => {}}
      pickerButton={createRef()}
      buttonLabel="Selecionar vídeos"
      dragLabel="Arraste vídeos para cá"
      dragging={false}
      announcement=""
    />
  )
  return render(<RouterProvider router={createMemoryRouter([{ path: '/', element: page }])} />)
}

describe('EditorPage: abrindo', () => {
  it('no primeiro instante só o botão se desliga; se demorar, entra a espera com a etapa de verdade', async () => {
    const screen = await screenWith([file('ferias', {})])
    await expect.element(screen.getByRole('button', { name: 'Selecionar vídeos' })).toBeDisabled()
    expect(screen.getByRole('progressbar').elements()).toHaveLength(0)
    await expect.element(screen.getByRole('progressbar', { name: 'Abrindo o vídeo' }), { timeout: PANEL_DELAY + 2000 }).toBeVisible()
    await expect.element(screen.getByText('ferias.mp4')).toBeVisible()
    await expect.element(screen.getByText('Verificando o formato do arquivo')).toBeVisible()
    await expect.element(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
  })

  it('vários arquivos: conta os que já abriram', async () => {
    const screen = await screenWith([file('a', { status: 'ready' }), file('b', { reading: true }), file('c', {}), file('d', {})])
    await expect.element(screen.getByRole('progressbar', { name: 'Abrindo vídeos' })).toHaveAttribute('aria-valuenow', '25')
    await expect.element(screen.getByText('Lendo a duração (1 de 4)')).toBeVisible()
  })

  it('pronto, o editor aparece na hora', async () => {
    const screen = await screenWith([file('a', { status: 'ready' })], <p>Editor</p>)
    await expect.element(screen.getByText('Editor')).toBeVisible()
    expect(screen.getByRole('progressbar').elements()).toHaveLength(0)
  })
})
