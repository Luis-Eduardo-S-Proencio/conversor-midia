import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { ColorPickContext, type PickColor } from './color-pick-context'
import { ColorField } from './ColorField'
import { Dock } from './dock'

function Case({ onChange = () => {}, start = '#f01414', clearable = false }: { onChange?: (value: string | null) => void; start?: string | null; clearable?: boolean }) {
  const [value, setValue] = useState(start)
  const set = (next: string | null) => {
    setValue(next)
    onChange(next)
  }
  return (
    <ColorField label="Cor" value={value} onChange={set} onClear={clearable ? () => set(null) : undefined}>
      <p>Espessura</p>
    </ColorField>
  )
}

const inDock = (child: React.ReactNode, pick: PickColor | null = null) => (
  <ColorPickContext value={pick}>
    <Dock title="Texto" onBack={() => {}}>
      {child}
    </Dock>
  </ColorPickContext>
)

describe('ColorField no painel', () => {
  it('cor pronta, código e a roda', async () => {
    const onChange = vi.fn()
    const screen = await render(<Case onChange={onChange} />)
    await screen.getByRole('radio', { name: 'Azul', exact: true }).click()
    expect(onChange).toHaveBeenLastCalledWith('#0a66ff')
    await expect.element(screen.getByRole('radio', { name: 'Azul', exact: true })).toHaveAttribute('aria-checked', 'true')

    await screen.getByRole('textbox', { name: 'Cor' }).fill('0f0')
    expect(onChange).toHaveBeenLastCalledWith('#00ff00')

    await screen.getByRole('button', { name: 'Cor: personalizar' }).click()
    const wheel = screen.getByRole('slider', { name: 'Roda de cores' })
    const { width, height } = wheel.element().getBoundingClientRect()
    // Na beirada da direita, vermelho puro; no meio, branco.
    await wheel.click({ position: { x: width - 2, y: height / 2 } })
    expect(onChange.mock.lastCall?.[0]).toMatch(/^#ff0[0-9a-f]0[0-9a-f]$/)
    await wheel.click({ position: { x: width / 2, y: height / 2 } })
    expect(onChange.mock.lastCall?.[0]).toMatch(/^#f[c-f]f[c-f]f[c-f]$/)
  })

  it('a roda e o brilho pelo teclado; do preto, a roda volta com cor', async () => {
    const onChange = vi.fn()
    const screen = await render(<Case onChange={onChange} start="#ff0000" />)
    await screen.getByRole('button', { name: 'Cor: personalizar' }).click()
    screen.getByRole('slider', { name: 'Roda de cores' }).element().focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('#ff0d00')
    screen.getByRole('slider', { name: 'Brilho da cor' }).element().focus()
    for (let step = 0; step < 40; step += 1) await userEvent.keyboard('{ArrowLeft}')
    expect(onChange).toHaveBeenLastCalledWith('#000000')
    screen.getByRole('slider', { name: 'Roda de cores' }).element().focus()
    await userEvent.keyboard('{ArrowRight}')
    // Sem perder o ponto da roda em que estava.
    expect(onChange).toHaveBeenLastCalledWith('#ff1a00')
  })

  it('as setas andam entre as cores prontas', async () => {
    const onChange = vi.fn()
    const screen = await render(<Case onChange={onChange} start="#000000" />)
    screen.getByRole('radio', { name: 'Preto', exact: true }).element().focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('#ffffff')
    await expect.element(screen.getByRole('radio', { name: 'Branco', exact: true })).toHaveFocus()
  })
})

describe('ColorField na barra do celular', () => {
  it('as cores comuns, a roda com o código e a cor da foto', async () => {
    const onChange = vi.fn()
    const pick: PickColor = (choose) => choose('#123456')
    const screen = await render(inDock(<Case onChange={onChange} />, pick))
    await screen.getByRole('button', { name: 'Cor', exact: true }).click()
    expect([...screen.container.querySelectorAll('[role="radio"]')].slice(0, 5).map((item) => item.getAttribute('aria-label'))).toEqual(['Preto', 'Branco', 'Verde', 'Azul', 'Vermelho'])
    await screen.getByRole('button', { name: 'Personalizada' }).click()
    await expect.element(screen.getByRole('slider', { name: 'Roda de cores' })).toBeVisible()
    await screen.getByRole('textbox', { name: 'Código da cor' }).fill('#abcdef')
    expect(onChange).toHaveBeenLastCalledWith('#abcdef')
    // Escolher uma pronta fecha a roda.
    await screen.getByRole('radio', { name: 'Preto', exact: true }).click()
    await expect.element(screen.getByRole('slider', { name: 'Roda de cores' })).not.toBeInTheDocument()
    await screen.getByRole('button', { name: 'Usar uma cor da foto' }).click()
    expect(onChange).toHaveBeenLastCalledWith('#123456')
  })

  it('"Nenhuma" tira a cor e os ajustes dela', async () => {
    const onChange = vi.fn()
    const screen = await render(inDock(<Case onChange={onChange} clearable />))
    await screen.getByRole('button', { name: 'Cor', exact: true }).click()
    await expect.element(screen.getByText('Espessura')).toBeVisible()
    await screen.getByRole('button', { name: 'Nenhuma' }).click()
    expect(onChange).toHaveBeenLastCalledWith(null)
    await expect.element(screen.getByText('Espessura')).not.toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: 'Nenhuma' })).toHaveAttribute('aria-pressed', 'true')
  })
})
