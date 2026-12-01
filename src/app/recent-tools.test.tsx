import { afterAll, describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { useUsedTools } from './recent-tools'

const KEY = 'media-tools:ferramentas'

function Used() {
  const { recent, frequent } = useUsedTools()
  return (
    <>
      <p>{`Recentes: ${recent.map((tool) => tool.id).join(', ')}`}</p>
      <p>{`Mais usadas: ${frequent.map((tool) => tool.id).join(', ')}`}</p>
    </>
  )
}

afterAll(() => localStorage.removeItem(KEY))

describe('ferramentas usadas neste aparelho', () => {
  it('a que entrou num editor vira o editor, sem repetir; a que não existe mais some', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { id: 'video-cut', uses: 3 },
        { id: 'nunca-existiu', uses: 9 },
        { id: 'image-convert', uses: 4 },
        { id: 'video-edit', uses: 1 },
      ]),
    )
    const screen = await render(<Used />)
    await expect.element(screen.getByText('Recentes: video-edit, image-convert', { exact: true })).toBeInTheDocument()
    await expect.element(screen.getByText('Mais usadas: image-convert, video-edit', { exact: true })).toBeInTheDocument()
  })
})
