/** Do nome da fonte dentro do PDF ("BCDEEE+Arial-BoldMT") para um nome que o Word conhece, com negrito e itálico. */

export interface FontTraits {
  serif: boolean
  monospace: boolean
}

export interface ResolvedFont {
  family: string
  bold: boolean
  italic: boolean
  /** Fonte de fórmulas (ver `isMathFont`). */
  math?: boolean
}

const SANS = 'Arial'
const SERIF = 'Times New Roman'
const MONO = 'Courier New'
/** A fonte de máquina do LaTeX é estreita como esta; a Courier New estouraria as linhas. */
const NARROW_MONO = 'Consolas'

/** Pelo começo do nome, sem espaços nem hífens e em minúsculas. O mais específico vem antes. */
const FAMILIES: ReadonlyArray<readonly [prefix: string, family: string]> = [
  ['arialnarrow', 'Arial Narrow'],
  ['arialblack', 'Arial Black'],
  ['arial', SANS],
  ['helvetica', SANS],
  ['liberationsans', SANS],
  ['nimbussan', SANS],
  ['freesans', SANS],
  ['timesnewroman', SERIF],
  ['times', SERIF],
  ['liberationserif', SERIF],
  ['nimbusrom', SERIF],
  ['tinos', SERIF],
  ['freeserif', SERIF],
  ['couriernew', MONO],
  ['courier', MONO],
  ['liberationmono', MONO],
  ['nimbusmon', MONO],
  ['cousine', MONO],
  ['freemono', MONO],
  ['carlito', 'Calibri'],
  ['calibrilight', 'Calibri Light'],
  ['calibri', 'Calibri'],
  ['caladea', 'Cambria'],
  ['cambriamath', 'Cambria Math'],
  ['cambria', 'Cambria'],
  ['segoeui', 'Segoe UI'],
  ['trebuchet', 'Trebuchet MS'],
  ['verdana', 'Verdana'],
  ['tahoma', 'Tahoma'],
  ['georgia', 'Georgia'],
  ['garamond', 'Garamond'],
  ['bookantiqua', 'Book Antiqua'],
  ['palatino', 'Palatino Linotype'],
  ['bookmanoldstyle', 'Bookman Old Style'],
  ['centurygothic', 'Century Gothic'],
  ['centuryschoolbook', 'Century Schoolbook'],
  ['century', 'Century'],
  ['franklingothic', 'Franklin Gothic Book'],
  ['gillsans', 'Gill Sans MT'],
  ['comicsans', 'Comic Sans MS'],
  ['consolas', 'Consolas'],
  ['lucidaconsole', 'Lucida Console'],
  ['candara', 'Candara'],
  ['constantia', 'Constantia'],
  ['corbel', 'Corbel'],
  ['aptosdisplay', 'Aptos Display'],
  ['aptos', 'Aptos'],
  ['impact', 'Impact'],
  ['symbol', 'Symbol'],
  ['wingdings', 'Wingdings'],
]

/** Fontes que só têm símbolos, com códigos próprios. */
export const isSymbolFont = (family: string) => /^(?:symbol|wingdings|webdings|zapf ?dingbats)/i.test(family)

/** O que usar no lugar delas quando a letra é comum: a marca de lista, uma letra (o alfabeto grego), outro sinal. */
export const SYMBOL_FALLBACK = { mark: 'Arial', letter: 'Times New Roman', sign: 'Segoe UI Symbol' } as const

/** `own`: código da própria fonte de símbolos (área privada do Unicode), que só ela desenha. */
export function symbolKind(text: string): keyof typeof SYMBOL_FALLBACK | 'own' {
  if (/\p{Co}/u.test(text)) return 'own'
  if (/^[•·∙◦▪■]$/.test(text)) return 'mark'
  return /^[\p{L}\p{N}\p{P}]/u.test(text) ? 'letter' : 'sign'
}

/** Fontes do LaTeX (Computer Modern e Latin Modern): CMR10, CMBX12, SFRM1000, LMRoman10-Bold. */
const LATEX = /^(?:cm|sf|lm)(roman|sans|mono|[a-z]{1,5})\d+/

const BOLD = /bold|black|heavy|semibold|demi|-medi(?!um)|[-,]bd?$|[-,]bi$/i
const ITALIC = /italic|oblique|-\w*ital\b|slanted|[-,]b?it?$/i
const STYLE_SUFFIX =
  /(?:bolditalic|boldoblique|semibold|demibold|extrabold|ultrabold|extralight|ultralight|bold|black|heavy|italic|oblique|regular|medium|light|thin|psmt|mt)+$/i

/** Nome genérico que alguns programas põem no lugar do verdadeiro ("CIDFont+F1", "F3", "TT1"). */
const isAnonymous = (name: string) => name === '' || /^cidfont/i.test(name) || /^[a-z]{0,3}\d+$/i.test(name) || name.startsWith('g_')

function fallbackFamily({ serif, monospace }: FontTraits): string {
  if (monospace) return MONO
  return serif ? SERIF : SANS
}

/** "SourceHanSerif" → "Source Han Serif": separa palavras coladas, como nos nomes das fontes instaladas. */
function prettyName(name: string): string {
  return name
    .replaceAll('_', ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
}

function resolveLatex(key: string, kind: string): ResolvedFont {
  const bold = kind.startsWith('b') || kind === 'ssbx' || /bold|demi/.test(key)
  const italic = /^(?:bx)?(?:ti|sl|si|so|mi)$/.test(kind) || /italic|oblique/.test(key)
  if (kind.startsWith('tt') || kind === 'mono' || kind === 'csc') return { family: kind === 'csc' ? SERIF : NARROW_MONO, bold, italic }
  return { family: kind.startsWith('ss') || kind === 'sans' ? SANS : SERIF, bold, italic }
}

/**
 * Nome do PDF → fonte do Word. Tira o prefixo de subconjunto ("ABCDEF+"), separa o estilo do nome e usa a
 * equivalente que vem com o Word (Liberation Sans → Arial). Nome desconhecido é mantido: se a pessoa tiver
 * a fonte, o Word a usa; se não, ele mesmo troca por uma parecida.
 */
export function resolveFont(pdfName: string, traits: FontTraits): ResolvedFont {
  const name = pdfName.replace(/^[A-Z]{6}\+/, '').trim()
  const key = name.toLowerCase().replace(/[\s_]+/g, '')
  const latex = LATEX.exec(key)
  if (latex?.[1]) return resolveLatex(key, latex[1])

  const bold = BOLD.test(name)
  const italic = ITALIC.test(name)
  if (isAnonymous(name)) return { family: fallbackFamily(traits), bold, italic }

  const compact = key.replace(/[-,]/g, '')
  const known = FAMILIES.find(([prefix]) => compact.startsWith(prefix))
  if (known) return { family: known[1], bold: bold && known[1] !== 'Arial Black', italic }

  const [base = name] = name.split(/[-,]/)
  return { family: prettyName(base.replace(STYLE_SUFFIX, '') || base) || fallbackFamily(traits), bold, italic }
}

/**
 * Fontes de fórmulas: as do LaTeX para letras e símbolos da matemática (itálico matemático, símbolos,
 * extensíveis, AMS, fraktur, caligráfica), as OpenType de matemática (a Cambria Math das equações do Word,
 * STIX, Latin Modern Math) e as do MathType. As de texto do LaTeX (CMR10) não entram: escrevem também as
 * frases.
 */
const MATH =
  /^(?:cmmi|cmbsy|cmsy|cmex|lmmi|lmsy|lmex|lmbsy|lmmath|latinmodernmath|msam|msbm|eufm|eufb|eusm|eusb|euex|eurm|eurb|rsfs|txmi|txsy|txex|pxmi|pxsy|pxex|ntxmi|ntxsy|ntxex|zxmi|zxsy|mtmi|mtsy|mtex|stixmath|stixtwomath|xitsmath|cambriamath|asanamath|texgyre\w*math|libertinusmath|firamath|garamondmath|dejavumath|mtextra|euclid|esint|wasy|stmary|bbold|dsrom)/

export const isMathFont = (pdfName: string) => MATH.test(pdfName.replace(/^[A-Z]{6}\+/, '').toLowerCase().replace(/[\s_-]+/g, ''))

/** Altura natural da linha (múltiplo do tamanho da letra), para converter a entrelinha do PDF na do Word. */
const LINE_HEIGHTS: Readonly<Record<string, number>> = {
  Arial: 1.15,
  'Times New Roman': 1.15,
  'Courier New': 1.133,
  Calibri: 1.22,
  'Calibri Light': 1.22,
  Cambria: 1.172,
  Verdana: 1.215,
  Tahoma: 1.207,
  Georgia: 1.136,
  Garamond: 1.125,
  'Segoe UI': 1.33,
  'Trebuchet MS': 1.161,
  'Century Gothic': 1.226,
  Consolas: 1.171,
  Aptos: 1.22,
}

export const naturalLineHeight = (family: string) => LINE_HEIGHTS[family] ?? 1.17

