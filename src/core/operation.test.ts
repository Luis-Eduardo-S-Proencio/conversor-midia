import { describe, expect, it } from 'vitest'
import { FINISHING, IN_PROGRESS, operationPhase, operationStatus, samePercent, shownPercent, subjectOf } from './operation'

describe('porcentagem', () => {
  it('arredonda para baixo e nunca mostra 100 antes do resultado', () => {
    expect(shownPercent(0.684)).toBe(68)
    expect(shownPercent(0.29)).toBe(29) // 0.29 * 100 = 28.999…
    expect(shownPercent(0.999)).toBe(99)
    expect(shownPercent(1)).toBe(99)
    expect(shownPercent(1.4)).toBe(99)
    expect(shownPercent(-1)).toBe(0)
  })

  it('sem número de verdade não inventa um', () => {
    expect(shownPercent(undefined)).toBeUndefined()
    expect(shownPercent(Number.NaN)).toBeUndefined()
    expect(operationPhase(undefined)).toBe('indeterminate')
    expect(operationPhase(Number.NaN)).toBe('indeterminate')
  })

  it('só muda a tela quando o número mostrado muda', () => {
    expect(samePercent(0.301, 0.309)).toBe(true)
    expect(samePercent(0.309, 0.31)).toBe(false)
    expect(samePercent(0, 0.001)).toBe(false) // o primeiro número liga a porcentagem
    expect(samePercent(0.999, 1)).toBe(false) // começa a finalizar
    expect(samePercent(undefined, 0)).toBe(false)
  })
})

describe('operationStatus', () => {
  it('diz a etapa real; sem etapa, só que está em andamento', () => {
    expect(operationStatus({ value: 0.4, step: 'Gravando o PDF' })).toBe('Gravando o PDF')
    expect(operationStatus({ value: 0.4 })).toBe(IN_PROGRESS)
    expect(operationStatus({})).toBe(IN_PROGRESS)
  })

  it('tudo processado: finalizando, mesmo com uma etapa anunciada antes', () => {
    expect(operationStatus({ value: 1, step: 'Gravando o PDF' })).toBe(FINISHING)
  })

  it('o fim de uma etapa com progresso próprio não é o fim da operação', () => {
    expect(operationStatus({ value: 1, stage: 'Baixando o modelo' })).toBe('Baixando o modelo')
  })
})

it('subjectOf: o nome do único arquivo, ou quantos são', () => {
  expect(subjectOf([])).toBeUndefined()
  expect(subjectOf(['a.pdf'])).toBe('a.pdf')
  expect(subjectOf(['a.jpg', 'b.jpg'], { one: 'imagem', many: 'imagens' })).toBe('2 imagens')
})
