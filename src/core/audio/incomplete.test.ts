import { describe, expect, it } from 'vitest'
import { incompleteAudio } from './incomplete'

describe('aviso de áudio incompleto', () => {
  it('diz quanto dá para usar', () => {
    expect(incompleteAudio([{ name: 'aula.wav', duration: 20, declaredDuration: 60 }])).toBe('Este arquivo está incompleto ou danificado: apenas 0:20 de 1:00 podem ser usados. Se possível, use outra cópia do áudio.')
  })

  it('com vários abertos, diz qual ou quais', () => {
    expect(incompleteAudio([{ name: 'aula.wav', duration: 20, declaredDuration: 60 }, { name: 'inteiro.wav', duration: 5 }])).toBe('aula.wav está incompleto ou danificado: apenas 0:20 de 1:00 podem ser usados. Se possível, use outra cópia do áudio.')
    expect(incompleteAudio([{ name: 'a.wav', duration: 20, declaredDuration: 60 }, { name: 'b.mp3', duration: 48, declaredDuration: 60.03 }])).toBe('2 arquivos estão incompletos ou danificados: a.wav (0:20 de 1:00) e b.mp3 (0:48 de 1:00). Se possível, use outras cópias.')
  })

  it('todos inteiros: nenhum aviso', () => {
    expect(incompleteAudio([{ name: 'a.wav', duration: 20 }])).toBeNull()
  })
})
