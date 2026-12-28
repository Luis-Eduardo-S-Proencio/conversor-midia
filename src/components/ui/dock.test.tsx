import { Copy, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { Button } from './Button'
import { CopyPasteChip } from './CopyPasteChip'
import { Dock, DockChip, DockFolder, DockOnly, DockSelection, NotInDock } from './dock'
import { Slider } from './Slider'
import { Toggle } from './Toggle'

function Panel({ selected }: { selected?: string }) {
  const [light, setLight] = useState(10)
  const [on, setOn] = useState(false)
  return (
    <>
      <Slider label="Brilho" value={light} onChange={setLight} />
      <Toggle label="Repetir" checked={on} onChange={setOn} />
      <DockFolder title="Cabeçalho">
        <Button icon={Copy}>Dentro do conjunto</Button>
      </DockFolder>
      {selected && (
        <DockSelection id={selected} name={selected}>
          <Slider label="Opacidade" value={50} onChange={() => {}} />
          <DockChip label="Excluir" icon={Trash2} danger />
        </DockSelection>
      )}
      <DockOnly>
        <DockChip label="Só na barra" />
      </DockOnly>
      <NotInDock>
        <Button>Só no computador</Button>
      </NotInDock>
    </>
  )
}

const dock = (selected?: string, onBack = () => {}) => (
  <Dock title="Ajustes" hint="Escolha uma opção." onBack={onBack}>
    <Panel selected={selected} />
  </Dock>
)

describe('barra de edição do celular', () => {
  it('cada controle é um botão, que o abre na linha de cima; tocar de novo fecha', async () => {
    const screen = await render(dock())
    await expect.element(screen.getByText('Escolha uma opção.')).toBeVisible()
    await expect.element(screen.getByRole('slider')).not.toBeInTheDocument()
    const chip = screen.getByRole('button', { name: 'Brilho', exact: true })
    await chip.click()
    await expect.element(screen.getByRole('slider', { name: 'Brilho' })).toBeVisible()
    await expect.element(chip).toHaveAttribute('aria-expanded', 'true')
    await expect.element(screen.getByText('Escolha uma opção.')).not.toBeVisible()
    await chip.click()
    await expect.element(screen.getByRole('slider')).not.toBeInTheDocument()
  })

  it('liga e desliga com um toque, sem abrir nada', async () => {
    const screen = await render(dock())
    await screen.getByRole('switch', { name: 'Repetir' }).click()
    await expect.element(screen.getByRole('switch', { name: 'Repetir' })).toBeChecked()
  })

  it('com um item selecionado, as ações dele ficam em cima; outro item fecha o controle do anterior', async () => {
    const screen = await render(dock('Texto 1'))
    const actions = screen.getByRole('group', { name: 'Ações: Texto 1' })
    await expect.element(actions.getByRole('button', { name: 'Excluir' })).toBeVisible()
    await actions.getByRole('button', { name: 'Opacidade' }).click()
    await expect.element(screen.getByRole('slider', { name: 'Opacidade' })).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Voltar às ações' })).toHaveFocus()
    await screen.rerender(dock('Texto 2'))
    await expect.element(screen.getByRole('slider')).not.toBeInTheDocument()
    await expect.element(screen.getByRole('group', { name: 'Ações: Texto 2' }).getByRole('button', { name: 'Excluir' })).toBeVisible()
  })

  it('um conjunto troca as opções da linha, e Voltar sai dele antes de sair do grupo', async () => {
    const onBack = vi.fn()
    const screen = await render(dock(undefined, onBack))
    await screen.getByRole('button', { name: 'Cabeçalho' }).click()
    await expect.element(screen.getByRole('button', { name: 'Dentro do conjunto' })).toBeVisible()
    await screen.getByRole('button', { name: 'Voltar a Ajustes' }).click()
    expect(onBack).not.toHaveBeenCalled()
    await screen.getByRole('button', { name: 'Voltar aos grupos' }).click()
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('Esc fecha o controle e, depois, o grupo', async () => {
    const onBack = vi.fn()
    const screen = await render(dock(undefined, onBack))
    await screen.getByRole('button', { name: 'Brilho', exact: true }).click()
    await userEvent.keyboard('{Escape}')
    await expect.element(screen.getByRole('slider')).not.toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
    await userEvent.keyboard('{Escape}')
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('o que é de uma tela só aparece só nela', async () => {
    const screen = await render(dock())
    await expect.element(screen.getByRole('button', { name: 'Só na barra' })).toBeInTheDocument()
    await expect.element(screen.getByRole('button', { name: 'Só no computador' })).not.toBeInTheDocument()
    await screen.rerender(<Panel />)
    await expect.element(screen.getByRole('button', { name: 'Só no computador' })).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Só na barra' })).not.toBeInTheDocument()
    await expect.element(screen.getByRole('slider', { name: 'Brilho' })).toBeVisible()
  })
})

describe('Copiar e Colar em um botão só', () => {
  function Sample({ onPaste }: { onPaste: () => void }) {
    const [copied, setCopied] = useState('')
    const [selected, setSelected] = useState('a')
    const paste = () => {
      // Como nos editores: a cópia colada fica selecionada e vale como a última copiada.
      setCopied('cópia')
      setSelected('cópia')
      onPaste()
    }
    return (
      <>
        <CopyPasteChip copied={copied === selected} onCopy={() => setCopied(selected)} onPaste={paste} />
        <button type="button" onClick={() => setSelected('b')}>
          Outro item
        </button>
      </>
    )
  }

  it('copiado, vira Colar; ao colar, volta a Copiar, e a cópia pode ser copiada de novo', async () => {
    const onPaste = vi.fn()
    const screen = await render(<Sample onPaste={onPaste} />)
    await screen.getByRole('button', { name: 'Copiar' }).click()
    await expect.element(screen.getByRole('status')).toHaveTextContent('Copiado. O botão agora é Colar.')
    const paste = screen.getByRole('button', { name: 'Colar' })
    await paste.click()
    await expect.element(paste).not.toBeInTheDocument()
    await expect.element(screen.getByRole('status')).toHaveTextContent('Colado. O botão voltou a ser Copiar.')
    await screen.getByRole('button', { name: 'Copiar' }).click()
    await paste.click()
    expect(onPaste).toHaveBeenCalledTimes(2)
  })

  it('copiado, com outro item selecionado, volta a Copiar', async () => {
    const screen = await render(<Sample onPaste={() => {}} />)
    await screen.getByRole('button', { name: 'Copiar' }).click()
    await expect.element(screen.getByRole('button', { name: 'Colar' })).toBeVisible()
    await screen.getByRole('button', { name: 'Outro item' }).click()
    await expect.element(screen.getByRole('button', { name: 'Copiar' })).toBeVisible()
    await expect.element(screen.getByRole('button', { name: 'Colar' })).not.toBeInTheDocument()
  })
})
