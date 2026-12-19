import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { SegmentedControl, type SegmentedOption } from './SegmentedControl'

type Format = 'jpg' | 'png' | 'webp'

const OPTIONS: readonly SegmentedOption<Format>[] = [
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WEBP' },
]

function Harness({ initial = 'png', onChange, columns }: { initial?: Format; onChange?: (value: Format) => void; columns?: 3 }) {
  const [value, setValue] = useState<Format>(initial)
  return (
    <SegmentedControl
      label="Converter para"
      options={OPTIONS}
      value={value}
      columns={columns}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
    />
  )
}

/** O indicador da opção marcada (só visual). */
function indicatorOf(group: Element): HTMLElement {
  const element = group.querySelector<HTMLElement>('[aria-hidden="true"]')
  if (!element) throw new Error('sem indicador')
  return element
}

describe('SegmentedControl', () => {
  it('é um grupo de rádio rotulado com a opção atual marcada', async () => {
    const screen = await render(<Harness />)
    await expect.element(screen.getByRole('radiogroup', { name: 'Converter para' })).toBeVisible()
    await expect.element(screen.getByRole('radio', { name: 'PNG' })).toBeChecked()
    await expect.element(screen.getByRole('radio', { name: 'JPG' })).not.toBeChecked()
  })

  it('deixa só a opção marcada na ordem do Tab', async () => {
    const screen = await render(<Harness />)
    await expect.element(screen.getByRole('radio', { name: 'PNG' })).toHaveAttribute('tabindex', '0')
    await expect.element(screen.getByRole('radio', { name: 'JPG' })).toHaveAttribute('tabindex', '-1')
  })

  it('muda a seleção com as setas, circulando nas pontas', async () => {
    const onChange = vi.fn()
    const screen = await render(<Harness onChange={onChange} />)
    await screen.getByRole('radio', { name: 'PNG' }).click()

    await userEvent.keyboard('{ArrowRight}')
    await expect.element(screen.getByRole('radio', { name: 'WEBP' })).toBeChecked()
    await expect.element(screen.getByRole('radio', { name: 'WEBP' })).toHaveFocus()

    await userEvent.keyboard('{ArrowRight}')
    await expect.element(screen.getByRole('radio', { name: 'JPG' })).toBeChecked()
    expect(onChange).toHaveBeenLastCalledWith('jpg')
  })

  it('clicar na opção já marcada não avisa mudança, como no rádio nativo', async () => {
    const onChange = vi.fn()
    const screen = await render(<Harness onChange={onChange} />)
    await screen.getByRole('radio', { name: 'PNG' }).click()
    await expect.element(screen.getByRole('radio', { name: 'PNG' })).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('vai ao início e ao fim com Home e End', async () => {
    const screen = await render(<Harness />)
    await screen.getByRole('radio', { name: 'PNG' }).click()

    await userEvent.keyboard('{End}')
    await expect.element(screen.getByRole('radio', { name: 'WEBP' })).toBeChecked()
    await userEvent.keyboard('{Home}')
    await expect.element(screen.getByRole('radio', { name: 'JPG' })).toBeChecked()
  })

  it('com muitas opções, quebra em linhas de quatro', async () => {
    const options = ['a', 'b', 'c', 'd', 'e', 'f'].map((value) => ({ value, label: value.toUpperCase() }))
    const screen = await render(<SegmentedControl label="Formato" options={options} value="a" onChange={() => {}} columns={4} />)
    const [first, , , , fifth] = screen.getByRole('radio').elements().map((radio) => radio.getBoundingClientRect())
    expect(fifth?.left).toBe(first?.left) // a quinta opção começa a segunda linha
    expect(fifth?.top).toBeGreaterThan(first?.top ?? 0)
  })

  it('nome longo ao lado de um curto: cabe em uma linha; sem espaço, o botão cresce em vez de cortar', async () => {
    const options = [{ value: 'ai', label: 'Inteligência artificial' }, { value: 'math', label: 'Cálculo' }]
    const screen = await render(
      <div data-testid="caixa" style={{ width: '298px' }}>
        <SegmentedControl label="Como ampliar" options={options} value="ai" onChange={() => {}} columns="auto" />
      </div>,
    )
    const long = screen.getByRole('radio', { name: 'Inteligência artificial' }).element() as HTMLElement
    const short = screen.getByRole('radio', { name: 'Cálculo' }).element() as HTMLElement
    const group = screen.getByRole('radiogroup').element()
    const lines = () => {
      const range = document.createRange()
      range.selectNodeContents(long)
      return new Set([...range.getClientRects()].map((rect) => rect.top)).size
    }
    expect(lines()).toBe(1)
    expect(long.offsetWidth).toBeGreaterThan(short.offsetWidth)

    const oneLine = long.offsetHeight
    const box = screen.getByTestId('caixa').element() as HTMLElement
    box.style.width = '190px'
    await expect.poll(lines).toBe(2)
    expect(long.offsetHeight).toBeGreaterThan(oneLine)
    expect(long.scrollHeight).toBeLessThanOrEqual(long.clientHeight)
    expect(short.offsetHeight).toBe(long.offsetHeight)
    // O indicador só acompanha no aviso seguinte do observador: antes disso, a largura antiga dele ainda conta na sobra.
    await expect.poll(() => indicatorOf(group).style.width).toBe(`${long.offsetWidth}px`)
    expect(indicatorOf(group).style.height).toBe(`${long.offsetHeight}px`)
    expect(group.scrollWidth).toBeLessThanOrEqual(group.clientWidth)
  })

  it('desliza só quando a escolha muda; quando só a largura muda, vai direto para o lugar', async () => {
    const screen = await render(
      <div data-testid="caixa" style={{ width: '320px' }}>
        <Harness columns={3} />
      </div>,
    )
    const group = screen.getByRole('radiogroup').element()
    expect(indicatorOf(group).className).not.toContain('transition-')

    await screen.getByRole('radio', { name: 'WEBP' }).click()
    await expect.poll(() => indicatorOf(group).className).toContain('transition-')

    // Girar a tela ou redimensionar a janela: o indicador acompanha sem deslizar (antes, passava da borda por um instante).
    const box = screen.getByTestId('caixa').element() as HTMLElement
    box.style.width = '600px'
    const webp = screen.getByRole('radio', { name: 'WEBP' }).element() as HTMLElement
    await expect.poll(() => indicatorOf(group).style.width).toBe(`${webp.offsetWidth}px`)
    expect(indicatorOf(group).className).not.toContain('transition-')
    expect(indicatorOf(group).style.translate).toBe(`${webp.offsetLeft}px ${webp.offsetTop}px`)
  })

  it('pula opções desativadas', async () => {
    const screen = await render(
      <SegmentedControl
        label="Formato"
        options={[OPTIONS[0]!, { value: 'png', label: 'PNG', disabled: true }, OPTIONS[2]!]}
        value="jpg"
        onChange={() => {}}
      />,
    )
    await screen.getByRole('radio', { name: 'JPG' }).click()
    await userEvent.keyboard('{ArrowRight}')
    await expect.element(screen.getByRole('radio', { name: 'WEBP' })).toHaveFocus()
  })
})
