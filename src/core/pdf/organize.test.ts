import { describe, expect, it } from 'vitest'
import { EMPTY_BOARD, appendBlank, boardProblem, duplicateItems, moveItem, moveItems, parseOrganizeMode, removeItems, rotateItems, selectPositions, selectedPositions, sendItems, splitGroups, splitSections, syncBoard, toRef, type BoardItem } from './organize'

const ids = (items: readonly BoardItem[]) => items.map((item) => item.id)
const SPLIT = { split: 'every' as const, every: 1, ranges: '' }

describe('o quadro do Organizar PDF', () => {
  it('o modo vem do endereço; sem ele (ou desconhecido), organizar', () => {
    expect(parseOrganizeMode('unir')).toBe('unir')
    expect(parseOrganizeMode(null)).toBe('organizar')
    expect(parseOrganizeMode('apagar')).toBe('organizar')
  })

  it('as páginas de cada arquivo entram na ordem dele', () => {
    const board = syncBoard(EMPTY_BOARD, [
      { id: 'a', pages: 2 },
      { id: 'b', pages: 1 },
    ])
    expect(ids(board.items)).toEqual(['a:0', 'a:1', 'b:0'])
    expect(board.seen).toEqual(['a', 'b'])
  })

  it('arquivo tirado leva as páginas dele; arquivo novo entra no fim; o que já foi mexido fica', () => {
    const start = syncBoard(EMPTY_BOARD, [
      { id: 'a', pages: 2 },
      { id: 'b', pages: 1 },
    ])
    const moved = { ...start, items: moveItem(start.items, 'b:0', 0) }
    const next = syncBoard(moved, [
      { id: 'b', pages: 1 },
      { id: 'c', pages: 1 },
    ])
    expect(ids(next.items)).toEqual(['b:0', 'c:0'])
    expect(syncBoard(next, [{ id: 'b', pages: 1 }, { id: 'c', pages: 1 }])).toEqual(next)
  })

  it('mudar a ordem dos arquivos na lista muda os blocos; a página em branco acompanha a de antes', () => {
    const start = syncBoard(EMPTY_BOARD, [
      { id: 'a', pages: 2 },
      { id: 'b', pages: 1 },
    ])
    const withBlank = { ...start, items: appendBlank(moveItem(start.items, 'b:0', 0)) }
    const blank = withBlank.items.at(-1)?.id ?? ''
    const next = syncBoard(withBlank, [
      { id: 'b', pages: 1 },
      { id: 'a', pages: 2 },
    ])
    expect(ids(next.items)).toEqual(['b:0', 'a:0', 'a:1', blank])
  })

  it('girar (sempre de 0 a 270), duplicar logo depois e marcar por posição', () => {
    const { items } = syncBoard(EMPTY_BOARD, [{ id: 'a', pages: 3 }])
    expect(rotateItems(items, new Set(['a:1']), -90).map((item) => item.rotation)).toEqual([0, 270, 0])
    expect(rotateItems(rotateItems(items, new Set(['a:0']), 270), new Set(['a:0']), 180)[0]?.rotation).toBe(90)
    const copied = duplicateItems(items, new Set(['a:0']))
    expect(copied.map((item) => item.page)).toEqual([0, 0, 1, 2])
    expect(copied[1]?.id).not.toBe('a:0')
    const marked = selectPositions(items, new Set([1, 3]))
    expect(selectedPositions(marked)).toEqual([1, 3])
    expect(appendBlank(items).at(-1)).toMatchObject({ page: -1, fileId: '' })
  })

  it('várias páginas de uma vez: mover juntas, para o começo, para o fim, duplicar e excluir', () => {
    const { items } = syncBoard(EMPTY_BOARD, [{ id: 'a', pages: 6 }])
    const pages = (list: readonly BoardItem[]) => list.map((item) => item.page)
    const some = new Set(['a:1', 'a:4'])
    // Para a frente, depois da página de destino; para trás, antes dela. A ordem entre elas não muda.
    expect(pages(moveItems(items, some, 'a:5'))).toEqual([0, 2, 3, 5, 1, 4])
    expect(pages(moveItems(items, some, 'a:0'))).toEqual([1, 4, 0, 2, 3, 5])
    expect(pages(moveItems(items, some, 'a:4'))).toEqual([0, 1, 2, 3, 4, 5])
    // Uma só: como mover pelos botões.
    expect(pages(moveItems(items, new Set(['a:1']), 'a:3'))).toEqual(pages(moveItem(items, 'a:1', 3)))
    expect(pages(sendItems(items, some, 'start'))).toEqual([1, 4, 0, 2, 3, 5])
    expect(pages(sendItems(items, some, 'end'))).toEqual([0, 2, 3, 5, 1, 4])
    expect(pages(duplicateItems(items, some))).toEqual([0, 1, 1, 2, 3, 4, 4, 5])
    expect(pages(removeItems(items, some))).toEqual([0, 2, 3, 5])
  })

  it('a prévia da divisão: cada arquivo com as páginas dele e as que ficam de fora', () => {
    expect(splitSections({ ...SPLIT, split: 'ranges', ranges: '1-2, 5' }, 6)).toEqual([{ positions: [1, 2], file: 1 }, { positions: [5], file: 2 }, { positions: [3, 4, 6] }])
    expect(splitSections({ ...SPLIT, split: 'each' }, 3)).toEqual([{ positions: [1], file: 1 }, { positions: [2], file: 2 }, { positions: [3], file: 3 }])
    expect(splitSections({ ...SPLIT, split: 'ranges', ranges: 'x' }, 3)).toHaveProperty('problem')
  })

  it('dividir: a cada tantas, ao meio ou nos intervalos escritos', () => {
    expect(splitGroups({ ...SPLIT, every: 2 }, 5)).toEqual([[1, 2], [3, 4], [5]])
    expect(splitGroups({ ...SPLIT, split: 'half' }, 5)).toEqual([
      [1, 2, 3],
      [4, 5],
    ])
    expect(splitGroups({ ...SPLIT, split: 'ranges', ranges: '1-2, 4-' }, 5)).toEqual([[1, 2], [4, 5]])
    expect(splitGroups({ ...SPLIT, split: 'ranges', ranges: '9' }, 5)).toEqual({ problem: expect.stringContaining('páginas de 1 a 5') })
  })

  it('o que falta para começar, em cada modo, com as mensagens de antes', () => {
    const { items } = syncBoard(EMPTY_BOARD, [{ id: 'a', pages: 3 }])
    expect(boardProblem('unir', items, 1, SPLIT)).toBe('Escolha pelo menos 2 PDFs.')
    expect(boardProblem('unir', items, 2, SPLIT)).toBeNull()
    expect(boardProblem('girar', items, 1, SPLIT)).toBe('Gire pelo menos uma página.')
    expect(boardProblem('girar', rotateItems(items, new Set(['a:0']), 90), 1, SPLIT)).toBeNull()
    expect(boardProblem('extrair', items, 1, SPLIT)).toBe('Marque pelo menos uma página.')
    expect(boardProblem('excluir', selectPositions(items, new Set([1, 2, 3])), 1, SPLIT)).toBe('Pelo menos uma página precisa ser mantida.')
    expect(boardProblem('excluir', selectPositions(items, new Set([2])), 1, SPLIT)).toBeNull()
    expect(boardProblem('dividir', items.slice(0, 1), 1, SPLIT)).toBe('Este PDF tem apenas 1 página.')
    expect(boardProblem('dividir', items, 1, { ...SPLIT, every: 3 })).toBe('Com esse número de páginas por arquivo, o PDF não é dividido.')
    expect(boardProblem('dividir', items, 1, { ...SPLIT, split: 'ranges', ranges: '' })).toMatch(/^Informe as páginas/)
    expect(boardProblem('organizar', [], 1, SPLIT)).toBe('Não há nenhuma página para salvar.')
  })

  it('para o Worker: a posição do arquivo na lista, a página e o giro', () => {
    const item: BoardItem = { id: 'b:2', fileId: 'b', page: 2, rotation: 90, selected: false }
    expect(toRef(item, ['a', 'b'])).toEqual({ file: 1, page: 2, rotation: 90 })
    expect(toRef({ ...item, rotation: 0 }, ['a', 'b'])).toEqual({ file: 1, page: 2 })
    expect(toRef({ ...item, fileId: '', page: -1, rotation: 0 }, ['a', 'b'])).toEqual({ file: 0, page: -1 })
  })
})
