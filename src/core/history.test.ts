import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT, canRedo, canUndo, commit, endGroup, redo, startHistory, undo } from './history'

describe('desfazer e refazer', () => {
  it('vai e volta pelos passos', () => {
    let history = commit(commit(startHistory(1), 2), 3)
    history = undo(history)
    expect(history.present).toBe(2)
    history = undo(history)
    expect(history.present).toBe(1)
    history = redo(redo(history))
    expect(history.present).toBe(3)
  })

  it('sem passos, devolve o mesmo histórico', () => {
    const history = startHistory('a')
    expect(undo(history)).toBe(history)
    expect(redo(history)).toBe(history)
    expect(canUndo(history)).toBe(false)
    expect(canRedo(history)).toBe(false)
  })

  it('mudar depois de desfazer descarta o que podia ser refeito', () => {
    const history = commit(undo(commit(startHistory(1), 2)), 3)
    expect(canRedo(history)).toBe(false)
    expect(undo(history).present).toBe(1)
  })

  it('mudança que não muda nada não vira passo', () => {
    const state = { a: 1 }
    const history = startHistory(state)
    expect(commit(history, state)).toBe(history)
  })

  it(`guarda até ${HISTORY_LIMIT} passos: os mais antigos se perdem`, () => {
    let history = startHistory(0)
    for (let value = 1; value <= HISTORY_LIMIT + 5; value++) history = commit(history, value)
    expect(history.past).toHaveLength(HISTORY_LIMIT)
    while (canUndo(history)) history = undo(history)
    expect(history.present).toBe(5)
  })
})

describe('agrupar um gesto num passo só', () => {
  it('mudanças seguidas do mesmo grupo são um passo', () => {
    let history = startHistory(0)
    for (const value of [1, 2, 3]) history = commit(history, value, 'arrastar')
    expect(history.past).toEqual([0])
    expect(undo(history).present).toBe(0)
  })

  it('outro grupo, ou nenhum, abre outro passo', () => {
    let history = commit(commit(startHistory(0), 1, 'brilho'), 2, 'contraste')
    history = commit(history, 3)
    history = commit(history, 4)
    expect(history.past).toEqual([0, 1, 2, 3])
  })

  it('terminado o gesto, o mesmo grupo abre outro passo', () => {
    const history = commit(endGroup(commit(startHistory(0), 1, 'brilho')), 2, 'brilho')
    expect(history.past).toEqual([0, 1])
  })

  it('terminar sem gesto aberto devolve o mesmo histórico', () => {
    const history = commit(startHistory(0), 1)
    expect(endGroup(history)).toBe(history)
  })

  it('desfazer fecha o gesto: mexer de novo é outro passo, a partir do estado desfeito', () => {
    let history = commit(commit(startHistory(0), 1, 'brilho'), 2, 'brilho')
    history = commit(undo(history), 5, 'brilho')
    expect(history.past).toEqual([0])
    expect(history.present).toBe(5)
    expect(canRedo(history)).toBe(false)
  })
})
