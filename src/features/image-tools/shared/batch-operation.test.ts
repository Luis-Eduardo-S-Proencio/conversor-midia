import { describe, expect, it } from 'vitest'
import { batchOperation } from './batch-operation'
import type { BatchItem } from './batch-state'

const items: BatchItem[] = [
  { id: 'a', name: 'a.png', size: 1, status: 'done' },
  { id: 'b', name: 'b.png', size: 1, status: 'processing' },
]

describe('batchOperation', () => {
  it('nada em andamento', () => expect(batchOperation(undefined, items, 'Comprimindo')).toBeNull())

  it('uma imagem só, sem número da ferramenta: indeterminado', () => {
    expect(batchOperation({ total: 1, completed: 0 }, items, 'Comprimindo')).toEqual({ title: 'Comprimindo a imagem', subject: 'b.png', value: undefined })
  })

  it('lote: uma parte por imagem e o nome da que está sendo processada', () => {
    expect(batchOperation({ total: 4, completed: 1, partial: 0.5 }, items, 'Comprimindo')).toEqual({ title: 'Comprimindo 2 de 4', subject: 'b.png', value: 0.375, parts: { total: 4, done: 1 } })
  })

  it('etapa própria: a porcentagem é a dela, sem as partes do lote', () => {
    expect(batchOperation({ total: 4, completed: 0, partial: 0.5, stage: 'Baixando o modelo' }, items, 'Melhorando')).toEqual({ title: 'Melhorando 1 de 4', subject: 'b.png', stage: 'Baixando o modelo', value: 0.5 })
  })
})
