import { describe, expect, it } from 'vitest'
import { mapReferences, moveFormula, sheetPrefix, tokens } from './formula'

const references = (source: string) => tokens(source).filter((token) => token.type === 'reference').map(({ text }) => text)

describe('endereços de uma fórmula', () => {
  it('acha células, áreas, colunas e linhas inteiras, e as de outras abas', () => {
    expect(references("SUM(A1:B2)+$C$3*Resumo!D4+SUM(E:E,3:4)+'Vendas do mês'!F5")).toEqual(['A1:B2', '$C$3', 'Resumo!D4', 'E:E', '3:4', "'Vendas do mês'!F5"])
  })

  it('não confunde textos, nomes, funções, tabelas e números com endereços', () => {
    expect(references('IF(A1="B2",LOG10(5),Taxa2024+Vendas[Valor])&"C3"')).toEqual(['A1'])
    expect(references('1E5+2.5')).toEqual([])
  })

  it('devolve a fórmula igual, letra por letra, quando nada muda', () => {
    const source = "IFERROR(VLOOKUP($A2,'Preços d''água'!$A:$C,3,FALSE),\"não \"\"há\"\"\") + [1]Dados!B2 + #REF!"
    expect(mapReferences(source, () => null)).toBe(source)
  })

  it('anda só com o que não está preso por "$", como ao copiar a célula', () => {
    expect(moveFormula('A1*$B$2+C$3+$D4', 2, 1)).toBe('B3*$B$2+D$3+$D6')
    expect(moveFormula('SUM(A:A)+SUM(2:3)', 1, 1)).toBe('SUM(B:B)+SUM(3:4)')
  })

  it('põe o nome da aba entre aspas só quando precisa', () => {
    expect(sheetPrefix('Resumo')).toBe('Resumo')
    expect(sheetPrefix('Vendas do mês')).toBe("'Vendas do mês'")
    expect(sheetPrefix("Copo d'água")).toBe("'Copo d''água'")
    expect(sheetPrefix('AB12')).toBe("'AB12'")
  })
})
