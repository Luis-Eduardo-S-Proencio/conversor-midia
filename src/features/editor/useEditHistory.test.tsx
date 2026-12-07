import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { useEditHistory } from './useEditHistory'

function Counter() {
  const [value, setValue] = useState(0)
  const history = useEditHistory(value, setValue)
  return (
    <>
      <output>{value}</output>
      <button type="button" onClick={() => history.change(value + 1)}>
        Somar
      </button>
      {/* Três mudanças no mesmo evento, antes de a tela redesenhar. */}
      <button
        type="button"
        onClick={() => {
          for (let step = 0; step < 3; step++) history.change((present) => present + 10, 'arrastar')
        }}
      >
        Arrastar
      </button>
      <button type="button" onClick={history.endGroup}>
        Soltar
      </button>
      <button type="button" disabled={!history.canUndo} onClick={history.undo}>
        Desfazer
      </button>
      <button type="button" disabled={!history.canRedo} onClick={history.redo}>
        Refazer
      </button>
    </>
  )
}

describe('useEditHistory', () => {
  it('desfaz e refaz, e os botões ligam e desligam', async () => {
    const screen = await render(<Counter />)
    const value = screen.getByRole('status')
    const [undo, redo] = [screen.getByRole('button', { name: 'Desfazer' }), screen.getByRole('button', { name: 'Refazer' })]
    await expect.element(undo).toBeDisabled()
    await screen.getByRole('button', { name: 'Somar' }).click()
    await screen.getByRole('button', { name: 'Somar' }).click()
    await expect.element(value).toHaveTextContent('2')
    await undo.click()
    await expect.element(value).toHaveTextContent('1')
    await redo.click()
    await expect.element(value).toHaveTextContent('2')
    await expect.element(redo).toBeDisabled()
  })

  it('um gesto é um passo só, mesmo com várias mudanças antes de a tela redesenhar; soltar o encerra', async () => {
    const screen = await render(<Counter />)
    const value = screen.getByRole('status')
    const drag = screen.getByRole('button', { name: 'Arrastar' })
    await drag.click()
    await expect.element(value).toHaveTextContent('30')
    await drag.click()
    await expect.element(value).toHaveTextContent('60')
    await screen.getByRole('button', { name: 'Soltar' }).click()
    await drag.click()
    await expect.element(value).toHaveTextContent('90')
    const undo = screen.getByRole('button', { name: 'Desfazer' })
    await userEvent.click(undo)
    await expect.element(value).toHaveTextContent('60')
    await userEvent.click(undo)
    await expect.element(value).toHaveTextContent('0')
    await expect.element(undo).toBeDisabled()
  })
})
