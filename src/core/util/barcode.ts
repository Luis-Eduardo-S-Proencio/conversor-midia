/** Códigos de barras: do texto às barras (1 = preto, 0 = branco), com a conferência do dígito. */

export type BarcodeKind = 'ean13' | 'ean8' | 'upca' | 'code128' | 'code39' | 'itf'

export interface Barcode {
  /** Uma letra por módulo: "1" barra, "0" espaço. */
  modules: string
  /** Texto escrito embaixo. */
  label: string
  /** Módulos que descem além das barras (guardas do EAN). */
  guards: ReadonlySet<number>
}

export type BarcodeResult = { ok: true; barcode: Barcode } | { ok: false; message: string }

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const invert = (bits: string) => Array.from(bits, (bit) => (bit === '1' ? '0' : '1')).join('')
const reverse = (bits: string) => Array.from(bits).toReversed().join('')
const R = L.map(invert)
const G = R.map(reverse)
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']

/** Dígito verificador do EAN e do UPC. */
export function checkDigit(digits: string): number {
  const sum = Array.from(digits).toReversed().reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10
}

const fail = (message: string): BarcodeResult => ({ ok: false, message })

function withCheck(text: string, length: number, name: string): { ok: true; digits: string } | { ok: false; message: string } {
  if (!/^\d+$/.test(text)) return { ok: false, message: `${name} aceita apenas números.` }
  if (text.length === length - 1) return { ok: true, digits: text + checkDigit(text) }
  if (text.length !== length) return { ok: false, message: `${name} tem ${length - 1} números, mais o dígito verificador (calculado automaticamente).` }
  const expected = checkDigit(text.slice(0, -1))
  return Number(text.at(-1)) === expected ? { ok: true, digits: text } : { ok: false, message: `O último número (dígito verificador) deve ser ${expected}.` }
}

const span = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index)

function ean13(text: string): BarcodeResult {
  const result = withCheck(text, 13, 'O EAN-13')
  if (!result.ok) return fail(result.message)
  const digits = Array.from(result.digits, Number)
  const parity = PARITY[digits[0] ?? 0] ?? 'LLLLLL'
  const left = digits.slice(1, 7).map((digit, index) => (parity[index] === 'L' ? L[digit] : G[digit])).join('')
  const right = digits.slice(7).map((digit) => R[digit]).join('')
  return { ok: true, barcode: { modules: `101${left}01010${right}101`, label: result.digits, guards: new Set([...span(0, 3), ...span(45, 5), ...span(92, 3)]) } }
}

function ean8(text: string): BarcodeResult {
  const result = withCheck(text, 8, 'O EAN-8')
  if (!result.ok) return fail(result.message)
  const digits = Array.from(result.digits, Number)
  const modules = `101${digits.slice(0, 4).map((digit) => L[digit]).join('')}01010${digits.slice(4).map((digit) => R[digit]).join('')}101`
  return { ok: true, barcode: { modules, label: result.digits, guards: new Set([...span(0, 3), ...span(31, 5), ...span(64, 3)]) } }
}

function upca(text: string): BarcodeResult {
  const result = withCheck(text, 12, 'O UPC-A')
  if (!result.ok) return fail(result.message)
  const inner = ean13(`0${result.digits}`)
  return inner.ok ? { ok: true, barcode: { ...inner.barcode, label: result.digits } } : inner
}

/** Larguras de barras e espaços de cada símbolo do Code 128. */
// prettier-ignore
const CODE128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112']
const START_B = 104
const START_C = 105
const SWITCH_B = 100
const SWITCH_C = 99
const STOP = 106

const widthsToModules = (widths: string) => Array.from(widths, (width, index) => (index % 2 === 0 ? '1' : '0').repeat(Number(width))).join('')

function code128(text: string): BarcodeResult {
  if (text === '') return fail('Digite o conteúdo.')
  if (!/^[\x20-\x7e]+$/.test(text)) return fail('O Code 128 aceita letras sem acento, números e sinais comuns.')
  if (text.length > 80) return fail('Use até 80 caracteres.')
  const codes: number[] = []
  let mode: 'B' | 'C' | null = null
  let at = 0
  while (at < text.length) {
    const run = /^\d+/.exec(text.slice(at))?.[0].length ?? 0
    // Números aos pares (modo C) ocupam metade do espaço; só compensa a partir de 4 seguidos.
    const numeric = run >= 4 || (run >= 2 && run === text.length && run % 2 === 0)
    if (numeric && (mode === 'C' || run % 2 === 0 || mode === null || run >= 5)) {
      if (mode !== 'C') {
        // Sequência ímpar: o primeiro número vai no modo B.
        if (run % 2 === 1) {
          if (mode === null) codes.push(START_B)
          mode = 'B'
          codes.push(text.charCodeAt(at) - 32)
          at += 1
        }
        codes.push(codes.length === 0 ? START_C : SWITCH_C)
        mode = 'C'
      }
      while (/^\d\d/.test(text.slice(at))) {
        codes.push(Number(text.slice(at, at + 2)))
        at += 2
      }
      continue
    }
    if (mode !== 'B') {
      codes.push(codes.length === 0 ? START_B : SWITCH_B)
      mode = 'B'
    }
    codes.push(text.charCodeAt(at) - 32)
    at += 1
  }
  const check = codes.reduce((sum, code, index) => sum + code * Math.max(1, index), 0) % 103
  const modules = [...codes, check, STOP].map((code) => widthsToModules(CODE128[code] ?? '')).join('')
  return { ok: true, barcode: { modules, label: text, guards: new Set() } }
}

const CODE39_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*'
// prettier-ignore
const CODE39 = ['nnnwwnwnn','wnnwnnnnw','nnwwnnnnw','wnwwnnnnn','nnnwwnnnw','wnnwwnnnn','nnwwwnnnn','nnnwnnwnw','wnnwnnwnn','nnwwnnwnn','wnnnnwnnw','nnwnnwnnw','wnwnnwnnn','nnnnwwnnw','wnnnwwnnn','nnwnwwnnn','nnnnnwwnw','wnnnnwwnn','nnwnnwwnn','nnnnwwwnn','wnnnnnnww','nnwnnnnww','wnwnnnnwn','nnnnwnnww','wnnnwnnwn','nnwnwnnwn','nnnnnnwww','wnnnnnwwn','nnwnnnwwn','nnnnwnwwn','wwnnnnnnw','nwwnnnnnw','wwwnnnnnn','nwnnwnnnw','wwnnwnnnn','nwwnwnnnn','nwnnnnwnw','wwnnnnwnn','nwwnnnwnn','nwnwnwnnn','nwnwnnnwn','nwnnnwnwn','nnnwnwnwn','nwnnwnwnn']

function code39(text: string): BarcodeResult {
  const upper = text.toUpperCase()
  if (upper === '') return fail('Digite o conteúdo.')
  if (upper.length > 43) return fail('Use até 43 caracteres.')
  if (Array.from(upper).some((char) => char === '*' || !CODE39_CHARS.includes(char))) return fail('O Code 39 aceita letras sem acento, números, espaço e os sinais - . $ / + %.')
  const modules = Array.from(`*${upper}*`, (char) => Array.from(CODE39[CODE39_CHARS.indexOf(char)] ?? '', (size, index) => (index % 2 === 0 ? '1' : '0').repeat(size === 'w' ? 3 : 1)).join('')).join('0')
  return { ok: true, barcode: { modules, label: upper, guards: new Set() } }
}

const ITF = ['nnwwn', 'wnnnw', 'nwnnw', 'wwnnn', 'nnwnw', 'wnwnn', 'nwwnn', 'nnnww', 'wnnwn', 'nwnwn']

function itf(text: string): BarcodeResult {
  if (!/^\d+$/.test(text)) return fail('O ITF aceita apenas números.')
  if (text.length > 80) return fail('Use até 80 números.')
  if (text.length % 2 !== 0) return fail('O ITF precisa de uma quantidade par de números (o ITF-14 tem 14).')
  let modules = '1010'
  for (let at = 0; at < text.length; at += 2) {
    const bars = ITF[Number(text[at])] ?? ''
    const spaces = ITF[Number(text[at + 1])] ?? ''
    for (let index = 0; index < 5; index += 1) modules += '1'.repeat(bars[index] === 'w' ? 3 : 1) + '0'.repeat(spaces[index] === 'w' ? 3 : 1)
  }
  return { ok: true, barcode: { modules: `${modules}11101`, label: text, guards: new Set() } }
}

const ENCODERS: Record<BarcodeKind, (text: string) => BarcodeResult> = { ean13, ean8, upca, code128, code39, itf }

export const makeBarcode = (kind: BarcodeKind, text: string): BarcodeResult => ENCODERS[kind](text.trim())
