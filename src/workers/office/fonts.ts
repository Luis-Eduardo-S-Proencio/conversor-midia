/**
 * Fontes dos documentos do Office no PDF: famílias livres com as mesmas medidas das do Office, servidas pelo
 * próprio site e baixadas só quando o documento as usa. Letra que falta numa é procurada nas de reserva.
 */
import fontkit from '@pdf-lib/fontkit'
import { StandardFonts, type PDFDocument, type PDFFont } from '@cantoo/pdf-lib'
import { unzlibSync } from 'fflate'
import { woffToSfnt } from '../../core/font/woff'
import type { FontKey, FontName } from '../../core/office/ops'

const URLS = import.meta.glob<string>(
  [
    '../../../node_modules/@fontsource/{carlito,arimo,tinos,cousine}/files/*-latin-{400,700}-{normal,italic}.woff',
    '../../../node_modules/@fontsource/{carlito,arimo}/files/*-{latin-ext,greek,cyrillic}-{400,700}-normal.woff',
  ],
  { query: '?url', import: 'default', eager: true },
)

const FILES = new Map(Object.entries(URLS).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -5), url]))

const faceName = (name: FontName, subset: string, bold: boolean, italic: boolean) => `${name}-${subset}-${bold ? 700 : 400}-${italic ? 'italic' : 'normal'}`

export interface LoadedFont {
  font: PDFFont
  has: (code: number) => boolean
}

const loaded = new Map<string, Promise<Uint8Array | null>>()

function loadBytes(face: string): Promise<Uint8Array | null> {
  const known = loaded.get(face)
  if (known) return known
  const url = FILES.get(face)
  const task = (async () => {
    if (!url) return null
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Não foi possível ler a fonte ${face}`)
    return woffToSfnt(new Uint8Array(await response.arrayBuffer()), (data) => unzlibSync(data))
  })()
  loaded.set(face, task)
  return task
}

type Font = ReturnType<typeof fontkit.create>
interface Subset {
  encode: (stream?: unknown) => unknown
  encodeStream: () => { on: (event: string, listener: (value: Uint8Array) => void) => unknown }
}

/**
 * O fontkit, com o `encode()` da parte usada de uma fonte no jeito que o pdf-lib chama: sem nada, devolvendo os bytes. O
 * desta versão só grava num fluxo, e o pdf-lib falharia ao incorporar só as letras usadas.
 */
const subsettingFontkit = {
  create(data: Uint8Array, name?: string): Font {
    const font = fontkit.create(data, name)
    const createSubset = font.createSubset.bind(font) as unknown as () => Subset
    const adapted = (): Subset => {
      const subset = createSubset()
      const write = subset.encode.bind(subset)
      subset.encode = (stream) =>
        stream
          ? write(stream)
          : new Promise<Uint8Array>((resolve, reject) => {
              const parts: Uint8Array[] = []
              const output = subset.encodeStream()
              output.on('data', (bytes) => parts.push(bytes))
              output.on('end', () => void new Blob(parts as Array<Uint8Array<ArrayBuffer>>).arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject))
              output.on('error', reject)
            })
      return subset
    }
    font.createSubset = adapted as unknown as Font['createSubset']
    return font
  },
}

export interface TextRunPart {
  font: PDFFont
  text: string
}

const FALLBACKS: ReadonlyArray<{ name: FontName; subset: string }> = [
  { name: 'arimo', subset: 'latin-ext' },
  { name: 'arimo', subset: 'cyrillic' },
  { name: 'arimo', subset: 'greek' },
]

/** Letras que as fontes não têm, por outras parecidas. */
const SUBSTITUTES: Record<string, string> = { '‐': '-', '‑': '-', '−': '-', ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', ' ': '  ', '➢': '›', '❖': '•', '❑': '▪', '▪': '•', '■': '•', '○': '°', '◦': '°', '●': '•', '→': '›' }

/** Fontes de um documento. Carregue o que o texto usa (`prepare`) antes de medir e desenhar. */
export class OfficeFonts {
  private readonly doc: PDFDocument
  private readonly fonts = new Map<string, LoadedFont>()
  private readonly symbols: LoadedFont[] = []
  private readonly cache = new Map<string, TextRunPart[]>()
  /** Letras que nenhuma fonte tem (viraram "?"). */
  missing = 0

  constructor(doc: PDFDocument) {
    this.doc = doc
    doc.registerFontkit(subsettingFontkit)
  }

  private async load(face: string): Promise<void> {
    if (this.fonts.has(face)) return
    const bytes = await loadBytes(face)
    if (!bytes) return
    // Só as letras usadas: inteiras, as fontes pesavam mais que o documento (100 a 250 KB em uma página de texto).
    const font = await this.doc.embedFont(bytes, { subset: true, features: { liga: false } })
    const codes = new Set(font.getCharacterSet())
    this.fonts.set(face, { font, has: (code) => codes.has(code) })
  }

  /** Baixa e incorpora as fontes das aparências e das letras do documento. */
  async prepare(keys: Iterable<FontKey>, text: string): Promise<void> {
    for (const key of keys) await this.load(faceName(key.name, 'latin', key.bold, key.italic))
    const codes = new Set(Array.from(text, (char) => char.codePointAt(0) ?? 0))
    const others = [...codes].filter((code) => code > 0xff)
    for (const { name, subset } of FALLBACKS) {
      const range = subset === 'greek' ? [0x370, 0x3ff] : subset === 'cyrillic' ? [0x400, 0x52f] : [0x100, 0x24f]
      const needed = others.some((code) => code >= (range[0] ?? 0) && code <= (range[1] ?? 0))
      if (!needed) continue
      for (const bold of [false, true]) await this.load(faceName(name, subset, bold, false))
    }
    if (others.some((code) => code >= 0x2100) && this.symbols.length === 0) {
      for (const name of [StandardFonts.Symbol, StandardFonts.ZapfDingbats]) {
        const font = await this.doc.embedFont(name)
        const set = new Set(font.getCharacterSet())
        this.symbols.push({ font, has: (code) => set.has(code) })
      }
    }
  }

  private candidates(key: FontKey): LoadedFont[] {
    const faces = [faceName(key.name, 'latin', key.bold, key.italic), ...FALLBACKS.map((item) => faceName(item.name, item.subset, key.bold, false)), faceName('arimo', 'latin', key.bold, false)]
    return [...faces.flatMap((face) => this.fonts.get(face) ?? []), ...this.symbols]
  }

  /** O texto dividido pelas fontes que têm cada letra. */
  parts(text: string, key: FontKey): TextRunPart[] {
    const id = `${key.name}${key.bold ? 'b' : ''}${key.italic ? 'i' : ''}|${text}`
    const known = this.cache.get(id)
    if (known) return known
    const fonts = this.candidates(key)
    const [main] = fonts
    const parts: TextRunPart[] = []
    const push = (font: PDFFont, piece: string) => {
      const last = parts.at(-1)
      if (last && last.font === font) last.text += piece
      else parts.push({ font, text: piece })
    }
    if (main) {
      for (const char of text.normalize('NFC')) {
        const code = char.codePointAt(0) ?? 0
        if (code < 0x20 || code === 0xad || code === 0x200b) continue
        let owner = fonts.find((font) => font.has(code))
        let shown = char
        if (!owner) {
          const substitute = SUBSTITUTES[char]
          shown = substitute !== undefined && Array.from(substitute).every((item) => main.has(item.codePointAt(0) ?? 0)) ? substitute : '?'
          if (shown === '?') this.missing += 1
          owner = main
        }
        push(owner.font, shown)
      }
    }
    if (this.cache.size > 20_000) this.cache.clear()
    this.cache.set(id, parts)
    return parts
  }

  readonly measure = (text: string, key: FontKey, size: number): number => this.parts(text, key).reduce((sum, part) => sum + part.font.widthOfTextAtSize(part.text, size), 0)
}

/** Todas as aparências possíveis das famílias citadas: medir exige a fonte já carregada. */
export function allKeys(names: Iterable<FontName>): FontKey[] {
  return [...names].flatMap((name) => [false, true].flatMap((bold) => [false, true].map((italic) => ({ name, bold, italic }))))
}
