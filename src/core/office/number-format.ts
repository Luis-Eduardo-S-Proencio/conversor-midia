/** Mostrar o valor de uma célula pelo formato do Excel, em português. Cobre os formatos comuns. */

/** Formatos internos do Excel (os que o arquivo só cita pelo número). */
export const BUILTIN_FORMATS: Record<number, string> = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
  18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'hh:mm', 21: 'hh:mm:ss', 22: 'dd/mm/yyyy hh:mm', 37: '#,##0;-#,##0', 38: '#,##0;[Red]-#,##0', 39: '#,##0.00;-#,##0.00', 40: '#,##0.00;[Red]-#,##0.00',
  44: '"R$" #,##0.00', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss', 48: '0.0E+0', 49: '@',
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const DAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const COLORS: Record<string, string> = { red: '#ff0000', blue: '#0000ff', green: '#00ff00', yellow: '#ffff00', magenta: '#ff00ff', cyan: '#00ffff', black: '#000000', white: '#ffffff' }

export interface Formatted {
  text: string
  color?: string
}

/** Tira as partes que não são valor: textos entre aspas, escapados, espaços de largura e preenchimento. */
interface Part {
  kind: 'literal' | 'code'
  text: string
}

function parts(section: string): Part[] {
  const list: Part[] = []
  const pattern = /"([^"]*)"|\\(.)|_(.)|\*(.)|\[\$([^\]-]*)(?:-[^\]]*)?\]|\[(?!(?:h+|m+|s+)\])[^\]]*\]|((?:\[[hms]+\]|[^"\\_*[])+|\[)/gi
  for (const match of section.matchAll(pattern)) {
    if (match[1] !== undefined) list.push({ kind: 'literal', text: match[1] })
    else if (match[2] !== undefined) list.push({ kind: 'literal', text: match[2] })
    else if (match[3] !== undefined) list.push({ kind: 'literal', text: ' ' })
    else if (match[4] !== undefined) continue
    else if (match[5] !== undefined) list.push({ kind: 'literal', text: match[5] })
    else if (match[6] !== undefined) list.push({ kind: 'code', text: match[6] })
  }
  return list
}

const isDate = (codes: string) => /[dyhs]|m(?!atch)|AM\/PM/i.test(codes.replace(/General|Geral/gi, '').replace(/E[+-]/gi, '')) && !/[0#?]/.test(codes.replace(/\.0+/g, ''))

function general(value: number): string {
  if (!Number.isFinite(value)) return ''
  const absolute = Math.abs(value)
  if (absolute !== 0 && (absolute >= 1e11 || absolute < 1e-9)) return value.toExponential(5).replace('.', ',').replace('e+', 'E+').replace('e-', 'E-')
  return String(Number(value.toPrecision(11))).replace('.', ',')
}

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function formatNumber(value: number, list: readonly Part[]): string {
  const code = list.filter((part) => part.kind === 'code').map((part) => part.text).join('')
  let amount = Math.abs(value)
  const percents = (code.match(/%/g) ?? []).length
  amount *= 100 ** percents
  const exponent = /E[+-]0+/i.exec(code)
  const digits = /[#0?][#0?,]*(?:\.[#0?]*)?,*/.exec(code)?.[0] ?? ''
  // Vírgulas no fim dividem por mil.
  const scale = /,+$/.exec(digits)?.[0].length ?? 0
  const [whole = '', fraction = ''] = digits.replace(/,+$/, '').split('.')
  amount /= 1000 ** scale
  const minimum = (fraction.match(/0/g) ?? []).length
  let body: string
  if (exponent) {
    body = amount.toExponential(fraction.length).replace('.', ',').replace(/e([+-])(\d+)$/, (_, sign: string, power: string) => `E${sign}${power.padStart((exponent[0].match(/0/g) ?? []).length, '0')}`)
  } else {
    let [integer = '0', decimal = ''] = amount.toFixed(Math.min(20, fraction.length)).split('.')
    while (decimal.length > minimum && decimal.endsWith('0')) decimal = decimal.slice(0, -1)
    integer = integer.padStart((whole.replaceAll(',', '').match(/0/g) ?? []).length, '0')
    if (integer === '0' && !/0/.test(whole) && decimal !== '') integer = ''
    if (/[#0?],[#0?]/.test(whole)) integer = group(integer)
    body = decimal === '' ? integer : `${integer},${decimal}`
  }
  let placed = false
  let out = ''
  for (const part of list) {
    if (part.kind === 'literal') {
      out += part.text
      continue
    }
    out += part.text
      .replace(/E[+-]0+/gi, '')
      .replace(/[#0?][#0?,]*(?:\.[#0?]*)?,*/, () => {
        if (placed) return ''
        placed = true
        return body
      })
      .replace(/General|Geral/gi, () => general(amount))
  }
  return out
}

const pad = (value: number, size: number) => String(value).padStart(size, '0')

function formatDate(serial: number, list: readonly Part[], epoch1904: boolean): string {
  const days = serial + (epoch1904 ? 1462 : 0)
  // Arredonda ao segundo: 0,9999 de minuto não pode virar o minuto anterior.
  const total = Math.round(days * 86_400)
  const date = new Date(Date.UTC(1899, 11, 30) + total * 1000)
  const code = list.map((part) => (part.kind === 'code' ? part.text : '')).join('')
  const half = /AM\/PM|A\/P/i.test(code)
  let afterHours = false
  return list
    .map((part) => {
      if (part.kind === 'literal') return part.text
      return part.text.replace(/AM\/PM|A\/P|\[h+\]|\[m+\]|\[s+\]|y+|m+|d+|h+|s+(?:\.0+)?|aa+/gi, (token, position: number) => {
        const lower = token.toLowerCase()
        if (lower.startsWith('am') || lower === 'a/p') return date.getUTCHours() < 12 ? 'AM' : 'PM'
        if (lower.startsWith('[h')) {
          afterHours = true
          return String(Math.floor(total / 3600))
        }
        if (lower.startsWith('[m')) return String(Math.floor(total / 60))
        if (lower.startsWith('[s')) return String(total)
        switch (lower[0]) {
          case 'y':
          case 'a':
            return lower.length > 2 ? pad(date.getUTCFullYear(), 4) : pad(date.getUTCFullYear() % 100, 2)
          case 'd': {
            const day = date.getUTCDate()
            const name = DAYS[date.getUTCDay()] ?? ''
            return lower.length === 1 ? String(day) : lower.length === 2 ? pad(day, 2) : lower.length === 3 ? name.slice(0, 3) : name
          }
          case 'h': {
            afterHours = true
            const hour = half ? date.getUTCHours() % 12 || 12 : date.getUTCHours()
            return lower.length === 1 ? String(hour) : pad(hour, 2)
          }
          case 's':
            return lower.startsWith('ss') ? pad(date.getUTCSeconds(), 2) : String(date.getUTCSeconds())
          default: {
            // "m" é minuto depois das horas ou antes dos segundos; senão, mês.
            const minutes = lower.length <= 2 && (afterHours || /^[^a-z]*s/i.test(part.text.slice(position + token.length)))
            if (minutes) {
              afterHours = false
              return lower.length === 1 ? String(date.getUTCMinutes()) : pad(date.getUTCMinutes(), 2)
            }
            const month = MONTHS[date.getUTCMonth()] ?? ''
            return lower.length === 1 ? String(date.getUTCMonth() + 1) : lower.length === 2 ? pad(date.getUTCMonth() + 1, 2) : lower.length === 3 ? month.slice(0, 3) : lower.length === 5 ? (month[0] ?? '') : month
          }
        }
      })
    })
    .join('')
}

export function formatValue(value: number | string | boolean, format: string, epoch1904 = false): Formatted {
  if (typeof value === 'boolean') return { text: value ? 'VERDADEIRO' : 'FALSO' }
  const sections = format.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/)
  if (typeof value === 'string') {
    const section = sections[3] ?? sections.find((item) => item.includes('@'))
    return { text: section ? parts(section).map((part) => (part.kind === 'literal' ? part.text : part.text.replace('@', () => value))).join('') : value }
  }
  if (/^(general|geral|@|)$/i.test(format.trim())) return { text: general(value) }
  const index = value < 0 && sections.length > 1 ? 1 : value === 0 && sections.length > 2 ? 2 : 0
  const section = sections[index] ?? format
  const colorName = /\[(red|blue|green|yellow|magenta|cyan|black|white)\]/i.exec(section)?.[1]
  const color = colorName ? COLORS[colorName.toLowerCase()] : undefined
  const list = parts(section)
  const codes = list.filter((part) => part.kind === 'code').map((part) => part.text).join('')
  let text: string
  if (isDate(codes)) text = formatDate(value, list, epoch1904)
  else {
    text = formatNumber(value, list)
    // Sem seção própria para negativos, o sinal vem na frente.
    if (value < 0 && index === 0) text = `-${text}`
  }
  return { text, ...(color && { color }) }
}
