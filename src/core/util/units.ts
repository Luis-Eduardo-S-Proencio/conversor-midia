/** Conversão de unidades: cada grandeza tem uma unidade base; temperatura usa contas próprias. */

export interface Unit {
  id: string
  label: string
  /** Quantas unidades base cabem em uma desta. */
  factor: number
}

export interface Quantity {
  id: string
  label: string
  units: readonly Unit[]
  /** De e Para ao escolher a grandeza: um par do dia a dia. */
  start: readonly [string, string]
}

const unit = (id: string, label: string, factor: number): Unit => ({ id, label, factor })

export const QUANTITIES: readonly Quantity[] = [
  { id: 'length', start: ['m', 'ft'], label: 'Comprimento', units: [unit('mm', 'Milímetro (mm)', 0.001), unit('cm', 'Centímetro (cm)', 0.01), unit('m', 'Metro (m)', 1), unit('km', 'Quilômetro (km)', 1000), unit('in', 'Polegada (in)', 0.0254), unit('ft', 'Pé (ft)', 0.3048), unit('yd', 'Jarda (yd)', 0.9144), unit('mi', 'Milha (mi)', 1609.344), unit('nmi', 'Milha náutica', 1852)] },
  { id: 'mass', start: ['kg', 'lb'], label: 'Peso', units: [unit('mg', 'Miligrama (mg)', 0.000001), unit('g', 'Grama (g)', 0.001), unit('kg', 'Quilograma (kg)', 1), unit('t', 'Tonelada (t)', 1000), unit('oz', 'Onça (oz)', 0.028349523125), unit('lb', 'Libra (lb)', 0.45359237), unit('arroba', 'Arroba (15 kg)', 15)] },
  { id: 'temperature', start: ['c', 'f'], label: 'Temperatura', units: [unit('c', 'Celsius (°C)', 1), unit('f', 'Fahrenheit (°F)', 1), unit('k', 'Kelvin (K)', 1)] },
  { id: 'area', start: ['m2', 'ha'], label: 'Área', units: [unit('cm2', 'Centímetro quadrado', 0.0001), unit('m2', 'Metro quadrado', 1), unit('ha', 'Hectare', 10_000), unit('km2', 'Quilômetro quadrado', 1_000_000), unit('ft2', 'Pé quadrado', 0.09290304), unit('ac', 'Acre', 4046.8564224), unit('alqsp', 'Alqueire paulista', 24_200), unit('alqmg', 'Alqueire mineiro', 48_400)] },
  { id: 'volume', start: ['l', 'ml'], label: 'Volume', units: [unit('ml', 'Mililitro (ml)', 0.001), unit('l', 'Litro (l)', 1), unit('m3', 'Metro cúbico (m³)', 1000), unit('tsp', 'Colher de chá (5 ml)', 0.005), unit('tbsp', 'Colher de sopa (15 ml)', 0.015), unit('cup', 'Xícara (240 ml)', 0.24), unit('floz', 'Onça líquida (EUA)', 0.0295735295625), unit('gal', 'Galão (EUA)', 3.785411784)] },
  { id: 'speed', start: ['kmh', 'mph'], label: 'Velocidade', units: [unit('kmh', 'km/h', 1 / 3.6), unit('ms', 'm/s', 1), unit('mph', 'Milha por hora (mph)', 0.44704), unit('kn', 'Nó', 1852 / 3600)] },
  { id: 'data', start: ['mb', 'gb'], label: 'Dados', units: [unit('b', 'Byte', 1), unit('kb', 'Kilobyte (KB, 1000)', 1000), unit('mb', 'Megabyte (MB, 1000)', 1e6), unit('gb', 'Gigabyte (GB, 1000)', 1e9), unit('tb', 'Terabyte (TB, 1000)', 1e12), unit('kib', 'Kibibyte (KiB, 1024)', 1024), unit('mib', 'Mebibyte (MiB, 1024)', 1024 ** 2), unit('gib', 'Gibibyte (GiB, 1024)', 1024 ** 3), unit('tib', 'Tebibyte (TiB, 1024)', 1024 ** 4)] },
  { id: 'time', start: ['h', 'min'], label: 'Tempo', units: [unit('s', 'Segundo', 1), unit('min', 'Minuto', 60), unit('h', 'Hora', 3600), unit('d', 'Dia', 86_400), unit('w', 'Semana', 604_800), unit('y', 'Ano (365 dias)', 31_536_000)] },
  { id: 'energy', start: ['kcal', 'kj'], label: 'Energia', units: [unit('j', 'Joule (J)', 1), unit('kj', 'Quilojoule (kJ)', 1000), unit('cal', 'Caloria (cal)', 4.184), unit('kcal', 'Quilocaloria (kcal)', 4184), unit('wh', 'Watt-hora (Wh)', 3600), unit('kwh', 'Quilowatt-hora (kWh)', 3_600_000)] },
  { id: 'pressure', start: ['bar', 'psi'], label: 'Pressão', units: [unit('pa', 'Pascal (Pa)', 1), unit('kpa', 'Quilopascal (kPa)', 1000), unit('bar', 'Bar', 100_000), unit('psi', 'Libra por polegada² (psi)', 6894.757293168), unit('atm', 'Atmosfera (atm)', 101_325), unit('mmhg', 'mmHg', 133.322387415)] },
]

const toCelsius: Record<string, (value: number) => number> = { c: (v) => v, f: (v) => ((v - 32) * 5) / 9, k: (v) => v - 273.15 }
const fromCelsius: Record<string, (value: number) => number> = { c: (v) => v, f: (v) => (v * 9) / 5 + 32, k: (v) => v + 273.15 }

export function convertUnit(quantityId: string, value: number, from: string, to: string): number {
  if (quantityId === 'temperature') return fromCelsius[to]?.(toCelsius[from]?.(value) ?? value) ?? value
  const quantity = QUANTITIES.find((item) => item.id === quantityId)
  const source = quantity?.units.find((item) => item.id === from)
  const target = quantity?.units.find((item) => item.id === to)
  return source && target ? (value * source.factor) / target.factor : Number.NaN
}

/** Zero absoluto: nada fica mais frio. */
const ABSOLUTE_ZERO = -273.15
/** O que só se mede para cima (diferença de tempo, energia e pressão relativa podem ser negativas). */
const NEVER_NEGATIVE: ReadonlySet<string> = new Set(['length', 'mass', 'area', 'volume', 'data'])

/** O valor digitado não existe no mundo físico: a conta sai, com este aviso. */
export function unitWarning(quantityId: string, value: number, from: string): string | null {
  if (quantityId === 'temperature') return (toCelsius[from]?.(value) ?? value) < ABSOLUTE_ZERO - 1e-9 ? 'Esta temperatura não existe: está abaixo do zero absoluto (−273,15 °C).' : null
  return value < 0 && NEVER_NEGATIVE.has(quantityId) ? 'Esta grandeza não tem valores negativos: confira o número.' : null
}

/** Algarismos da parte inteira, que nunca são cortados (1 GiB tem 1.073.741.824 bytes). */
const wholeDigits = (value: number) => Math.trunc(Math.abs(value)).toString().length

/** Só com os algarismos pedidos, ou mais, se a parte inteira tiver mais. */
function withDigits(value: number, digits: number): string {
  if (!Number.isFinite(value)) return ''
  const size = Math.abs(value)
  if (size !== 0 && (size >= 1e15 || size < 1e-7)) return value.toExponential(5).replace('.', ',')
  return value.toLocaleString('pt-BR', { maximumSignificantDigits: Math.max(digits, wholeDigits(value)) })
}

/** O valor digitado, sem a sobra das contas com decimais. */
export const formatExact = (value: number): string => withDigits(value, 10)

/**
 * O resultado de uma conversão: o que é exato aparece inteiro (1 milha = 1.609,344 m), e a dízima, com 6 algarismos
 * (1 m = 3,28084 pés).
 */
export function formatUnit(value: number): string {
  const digits = value.toPrecision(10).replace(/e.*$/, '').replace(/\D/g, '').replace(/^0+|0+$/g, '').length
  return withDigits(value, digits <= 8 ? 10 : 6)
}

/** "1.234,5" e "1234.5" valem o mesmo número. */
export function parseNumber(text: string): number | null {
  const clean = text.trim().replace(/\s/g, '')
  if (clean === '') return null
  const normal = clean.includes(',') ? clean.replaceAll('.', '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(clean) ? clean.replaceAll('.', '') : clean
  const number = Number(normal)
  return Number.isFinite(number) ? number : null
}
