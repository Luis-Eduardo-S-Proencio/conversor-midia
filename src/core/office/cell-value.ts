/** Do texto de uma célula ao valor do Excel: número, moeda, porcentagem e data, no jeito brasileiro ou americano. */

export interface CellValue {
  text: string
  /** Presente quando o texto é um número (ou uma data, em dias desde 1900). */
  number?: number
  /** Formato do Excel para mostrar como estava. */
  format?: string
}

const CURRENCY = /^(R\$|US\$|\$|€|£)\s*/
const PT = /^\d{1,3}(\.\d{3})+(,\d+)?$|^\d+(,\d+)?$/
const EN = /^\d{1,3}(,\d{3})+(\.\d+)?$|^\d+\.\d+$/
const DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/

/** Dias desde 30/12/1899, como o Excel conta. */
function excelDate(day: number, month: number, year: number): number | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCDate() !== day || date.getUTCMonth() !== month - 1 || year < 1901) return null
  return Math.round((date.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000)
}

const decimals = (digits: string, separator: string) => {
  const at = digits.lastIndexOf(separator)
  return at < 0 ? 0 : digits.length - at - 1
}

export function parseCell(raw: string): CellValue {
  const text = raw.trim()
  const asText: CellValue = { text }
  if (text === '' || text.length > 30) return asText

  const date = DATE.exec(text)
  if (date) {
    const serial = excelDate(Number(date[1]), Number(date[2]), Number(date[3]))
    return serial === null ? asText : { text, number: serial, format: 'dd/mm/yyyy' }
  }

  let body = text.replaceAll('−', '-')
  let negative = false
  const parentheses = /^\((.+)\)$/.exec(body)
  if (parentheses?.[1]) {
    negative = true
    body = parentheses[1].trim()
  }
  if (body.startsWith('-')) {
    negative = !negative
    body = body.slice(1).trim()
  }
  const symbol = CURRENCY.exec(body)
  if (symbol) body = body.slice(symbol[0].length)
  if (body.startsWith('-')) {
    negative = !negative
    body = body.slice(1).trim()
  }
  const percent = body.endsWith('%')
  if (percent) body = body.slice(0, -1).trim()

  // "007", CPF e telefone são códigos, não números: o zero à esquerda se perderia.
  if (/^0\d/.test(body)) return asText
  let digits: string
  let places: number
  if (PT.test(body)) {
    places = decimals(body, ',')
    digits = body.replaceAll('.', '').replace(',', '.')
  } else if (EN.test(body)) {
    places = decimals(body, '.')
    digits = body.replaceAll(',', '')
  } else return asText
  // Mais de 15 algarismos o Excel arredonda (número de cartão, chave de nota).
  if (digits.replace('.', '').length > 15) return asText

  const value = (negative ? -1 : 1) * Number(digits)
  const tail = places > 0 ? `.${'0'.repeat(Math.min(places, 8))}` : ''
  if (percent) return { text, number: Number((value / 100).toPrecision(15)), format: `0${tail}%` }
  const grouped = /[.,]\d{3}/.test(body) || symbol !== null
  const format = `${symbol ? `"${symbol[1]}" ` : ''}${grouped ? '#,##0' : '0'}${tail}`
  return { text, number: value, ...((symbol || grouped || places > 0) && { format }) }
}
