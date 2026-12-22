/**
 * Gerador de PDF para os testes: arquivos pequenos e sempre iguais, com as fontes padrão (que não vão dentro
 * do arquivo). Coordenadas em pontos, com a origem no canto superior esquerdo.
 */

export type StandardFont = 'Helvetica' | 'Helvetica-Bold' | 'Helvetica-Oblique' | 'Times-Roman' | 'Courier'

export interface TextOptions {
  font?: StandardFont
  size?: number
  /** "RRGGBB". */
  color?: string
  /** Sem tinta, como o texto de um reconhecimento (OCR). */
  hidden?: boolean
  /** Em pé, lido de baixo para cima. */
  upwards?: boolean
}

const FONTS: readonly StandardFont[] = ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Times-Roman', 'Courier']

const number = (value: number) => Number(value.toFixed(3)).toString()

const rgb = (color: string) => [0, 2, 4].map((at) => number(Number.parseInt(color.slice(at, at + 2), 16) / 255)).join(' ')

/** Texto em WinAnsi (Latin-1), com os caracteres especiais escapados. */
function literal(text: string): string {
  let result = ''
  for (const char of text) {
    const code = char === '•' ? 0x95 : char === '–' ? 0x96 : (char.codePointAt(0) ?? 63)
    if (code > 255) throw new Error(`Caractere fora do WinAnsi: ${char}`)
    result += '()\\'.includes(char) ? `\\${char}` : code > 126 ? `\\${code.toString(8).padStart(3, '0')}` : char
  }
  return `(${result})`
}

/** Largura de um texto em Courier (todas as letras têm 0,6 do tamanho). */
export const courierWidth = (text: string, size = 10) => text.length * 0.6 * size

interface ImageData {
  width: number
  height: number
  /** RGB, 3 bytes por pixel. */
  rgb: Uint8Array
}

export class PdfPage {
  readonly width: number
  readonly height: number
  readonly content: string[] = []
  readonly images: ImageData[] = []
  /** Degradês de cima para baixo: onde ficam e as duas cores. */
  readonly gradients: Array<{ y0: number; y1: number; from: string; to: string }> = []
  readonly links: Array<{ rect: [number, number, number, number]; url: string }> = []

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }

  /** `y` é a linha de base. */
  text(text: string, x: number, y: number, { font = 'Courier', size = 10, color = '000000', hidden = false, upwards = false }: TextOptions = {}): this {
    const matrix = upwards ? `0 1 -1 0 ${number(x)} ${number(this.height - y)}` : `1 0 0 1 ${number(x)} ${number(this.height - y)}`
    this.content.push(`BT ${rgb(color)} rg ${hidden ? 3 : 0} Tr /F${FONTS.indexOf(font)} ${number(size)} Tf ${matrix} Tm ${literal(text)} Tj ET`)
    return this
  }

  line(x0: number, y0: number, x1: number, y1: number, width = 0.5): this {
    this.content.push(`0 0 0 RG ${number(width)} w ${number(x0)} ${number(this.height - y0)} m ${number(x1)} ${number(this.height - y1)} l S`)
    return this
  }

  rect(x0: number, y0: number, x1: number, y1: number, color: string): this {
    this.content.push(`${rgb(color)} rg ${number(x0)} ${number(this.height - y1)} ${number(x1 - x0)} ${number(y1 - y0)} re f`)
    return this
  }

  /** Retângulo com degradê, da cor de cima à de baixo. */
  gradient(x0: number, y0: number, x1: number, y1: number, from: string, to: string): this {
    this.gradients.push({ y0: this.height - y0, y1: this.height - y1, from, to })
    this.content.push(`q ${number(x0)} ${number(this.height - y1)} ${number(x1 - x0)} ${number(y1 - y0)} re W n /Sh${this.gradients.length - 1} sh Q`)
    return this
  }

  /** Grade de tabela. */
  grid(xs: readonly number[], ys: readonly number[]): this {
    for (const y of ys) this.line(xs[0] ?? 0, y, xs.at(-1) ?? 0, y)
    for (const x of xs) this.line(x, ys[0] ?? 0, x, ys.at(-1) ?? 0)
    return this
  }

  /** Curva cheia (um círculo aproximado): desenho vetorial. */
  blob(x: number, y: number, radius: number, color = 'CC0000'): this {
    const cy = this.height - y
    const k = radius * 0.5523
    this.content.push(
      `${rgb(color)} rg ${number(x + radius)} ${number(cy)} m ` +
        `${number(x + radius)} ${number(cy + k)} ${number(x + k)} ${number(cy + radius)} ${number(x)} ${number(cy + radius)} c ` +
        `${number(x - k)} ${number(cy + radius)} ${number(x - radius)} ${number(cy + k)} ${number(x - radius)} ${number(cy)} c ` +
        `${number(x - radius)} ${number(cy - k)} ${number(x - k)} ${number(cy - radius)} ${number(x)} ${number(cy - radius)} c ` +
        `${number(x + k)} ${number(cy - radius)} ${number(x + radius)} ${number(cy - k)} ${number(x + radius)} ${number(cy)} c f`,
    )
    return this
  }

  image(image: ImageData, x0: number, y0: number, x1: number, y1: number): this {
    this.images.push(image)
    this.content.push(`q ${number(x1 - x0)} 0 0 ${number(y1 - y0)} ${number(x0)} ${number(this.height - y1)} cm /Im${this.images.length - 1} Do Q`)
    return this
  }

  link(url: string, x0: number, y0: number, x1: number, y1: number): this {
    this.links.push({ rect: [x0, this.height - y1, x1, this.height - y0], url })
    return this
  }
}

export interface PdfOptions {
  /** Dicionário de criptografia com senha desconhecida: o arquivo não abre sem ela. */
  locked?: boolean
  language?: string
}

/** Monta o arquivo. */
export function buildPdf(pages: readonly PdfPage[], { locked = false, language }: PdfOptions = {}): Uint8Array<ArrayBuffer> {
  const objects: string[] = []
  const add = (body: string) => objects.push(body)
  const reserve = () => add('')

  const catalog = reserve()
  const tree = reserve()
  const fonts = FONTS.map((name) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`))
  const fontList = fonts.map((id, index) => `/F${index} ${id} 0 R`).join(' ')
  const kids = pages.map((page) => {
    const images = page.images.map(({ width, height, rgb: data }) => {
      const hex = Array.from(data, (byte) => byte.toString(16).padStart(2, '0')).join('')
      return add(
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${hex.length + 1} >>\nstream\n${hex}>\nendstream`,
      )
    })
    const stream = page.content.join('\n')
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    const annotations = page.links.map(({ rect, url }) => add(`<< /Type /Annot /Subtype /Link /Rect [${rect.map(number).join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${url}) >> >>`))
    const gradients = page.gradients.map(({ y0, y1, from, to }, index) => `/Sh${index} << /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 ${number(y0)} 0 ${number(y1)}] /Function << /FunctionType 2 /Domain [0 1] /C0 [${rgb(from)}] /C1 [${rgb(to)}] /N 1 >> /Extend [true true] >>`)
    const imageList = images.map((id, index) => `/Im${index} ${id} 0 R`).join(' ')
    return add(
      `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${number(page.width)} ${number(page.height)}] /Resources << /Font << ${fontList} >> /XObject << ${imageList} >> /Shading << ${gradients.join(' ')} >> >> /Contents ${content} 0 R` +
        `${annotations.length > 0 ? ` /Annots [${annotations.map((id) => `${id} 0 R`).join(' ')}]` : ''} >>`,
    )
  })
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R${language ? ` /Lang (${language})` : ''} >>`
  objects[tree - 1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] >>`
  const secret = 'ab'.repeat(32)
  const encrypt = locked ? add(`<< /Filter /Standard /V 1 /R 2 /O <${secret}> /U <${secret}> /P -44 >>`) : null

  let file = '%PDF-1.4\n'
  const offsets = objects.map((body, index) => {
    const offset = file.length
    file += `${index + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const start = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`
  file += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R${encrypt === null ? '' : ` /Encrypt ${encrypt} 0 R /ID [<00> <00>]`} >>\nstartxref\n${start}\n%%EOF\n`
  return Uint8Array.from(file, (char) => char.charCodeAt(0))
}

/** Imagem lisa de uma cor, ou metade de cada. */
export function flatImage(width: number, height: number, left: [number, number, number], right = left): ImageData {
  const rgb = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) rgb.set(x < width / 2 ? left : right, (y * width + x) * 3)
  return { width, height, rgb }
}
