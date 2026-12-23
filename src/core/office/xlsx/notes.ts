/** O que dizer à pessoa sobre uma planilha gerada: o que mudou, o que não veio e por quê. Nada some calado. */
import type { MergeReport } from './merge'
import type { RemovalReport } from './remove-rows'

const number = (value: number) => value.toLocaleString('pt-BR')
const count = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`

/** Os primeiros endereços, e quantos mais. */
function places(list: readonly string[]): string {
  const shown = list.slice(0, 4).join(', ')
  return list.length > 4 ? `${shown} e mais ${number(list.length - 4)}` : shown
}

/** "A", "A e B", "A, B e C". */
const joined = (list: readonly string[]) => (list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} e ${list.at(-1)}`)

export function mergeNotes(report: MergeReport, legacy: boolean): string[] {
  const notes: string[] = []
  if (legacy) notes.push('Os arquivos XLS (Excel 97 a 2003) entraram com os valores no lugar das fórmulas.')
  if (report.frozen > 0) notes.push(`${count(report.frozen, 'fórmula citava', 'fórmulas citavam')} outras abas, outros arquivos ou células que não vieram, e ${report.frozen === 1 ? 'ficou com o valor calculado' : 'ficaram com os valores calculados'}.`)
  if (report.lost.length > 0) notes.push(`${count(report.lost.length, 'fórmula não tinha', 'fórmulas não tinham')} o resultado gravado no arquivo, e a célula ficou vazia: ${places(report.lost)}. Abra o arquivo no Excel, salve e junte novamente.`)
  if (report.sums > 0) notes.push(`${count(report.sums, 'linha soma as linhas de cima e entrou', 'linhas somam as linhas de cima e entraram')} junto com os dados. Confira antes de fazer novas somas.`)
  if (report.totals > 0) notes.push(`${count(report.totals, 'linha de totais de tabela não entrou', 'linhas de totais de tabelas não entraram')}, para não se misturar com os dados.`)
  if (report.above > 0) notes.push(`${count(report.above, 'linha acima do cabeçalho não entrou', 'linhas acima dos cabeçalhos não entraram')} (títulos e observações).`)
  if (report.outside > 0) notes.push(`${count(report.outside, 'célula fora da tabela não entrou', 'células fora das tabelas não entraram')}.`)
  if (report.hiddenRows > 0) notes.push(`${count(report.hiddenRows, 'linha oculta entrou e agora aparece', 'linhas ocultas entraram e agora aparecem')}.`)
  if (report.hiddenColumns > 0) notes.push(`${count(report.hiddenColumns, 'coluna oculta entrou e agora aparece', 'colunas ocultas entraram e agora aparecem')}.`)
  const left = [
    ...(report.comments > 0 ? [count(report.comments, 'comentário', 'comentários')] : []),
    ...(report.drawings > 0 ? [count(report.drawings, 'figura ou gráfico', 'figuras ou gráficos')] : []),
    ...(report.rules > 0 ? [count(report.rules, 'regra de formatação', 'regras de formatação')] : []),
    ...(report.validations > 0 ? [count(report.validations, 'lista ou regra de preenchimento', 'listas ou regras de preenchimento')] : []),
    ...(report.links > 0 ? [count(report.links, 'link para outra aba', 'links para outras abas')] : []),
  ]
  if (left.length > 0) notes.push(`Não entraram na planilha unida: ${joined(left)}.`)
  if (report.unmerged > 0) notes.push(`${count(report.unmerged, 'célula mesclada foi separada', 'células mescladas foram separadas')}, porque as colunas mudaram de lugar.`)
  return notes
}

export function removalNotes(report: RemovalReport): string[] {
  const notes: string[] = []
  if (report.frozen.length > 0) notes.push(`${count(report.frozen.length, 'fórmula dependia', 'fórmulas dependiam')} de uma linha removida e ${report.frozen.length === 1 ? 'ficou com o valor que tinha' : 'ficaram com o valor que tinham'}: ${places(report.frozen)}.`)
  if (report.recalculated > 0) notes.push(`${count(report.recalculated, 'fórmula usa', 'fórmulas usam')} os dados que mudaram (como totais). O Excel calcula o novo resultado ao abrir o arquivo.`)
  if (report.indirect > 0) notes.push(`${count(report.indirect, 'fórmula com INDIRETO cita', 'fórmulas com INDIRETO citam')} endereços escritos em texto, que não mudam sozinhos. Confira o resultado delas.`)
  if (report.comments > 0) notes.push(`${count(report.comments, 'comentário estava em uma linha removida e saiu', 'comentários estavam em linhas removidas e saíram')} com ela.`)
  if (report.broken.length > 0) notes.push(`Apenas citavam linhas removidas e ficaram sem referência: ${joined([...new Set(report.broken)].slice(0, 5))}.`)
  if (report.pivots > 0) notes.push(`${count(report.pivots, 'tabela dinâmica será atualizada', 'tabelas dinâmicas serão atualizadas')} pelo Excel ao abrir o arquivo.`)
  if (report.protectedSheet) notes.push('A aba continua protegida contra edição, como no arquivo original.')
  if (report.signature) notes.push('A assinatura digital do arquivo foi retirada: ela não vale mais depois de uma mudança.')
  return notes
}
