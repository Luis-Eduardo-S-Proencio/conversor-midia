import type { CSSProperties, ReactNode } from 'react'
import { naturalLineHeight } from '../../../core/document/fonts'
import type { Border } from '../../../core/document/grid'
import type { Cell, DocBlock, Inline, Paragraph, Table, TextProps } from '../../../core/document/model'
import { formatMarker } from '../../../core/document/numbering'
import type { DocumentPreview as PreviewData } from '../../../workers/document-protocol'

interface DocumentPreviewProps {
  preview: PreviewData
  imageUrls: ReadonlyMap<number, string>
  /** Nome do arquivo gerado, para o nome acessível. */
  name: string
}

/** Pixels por ponto: o tamanho real do documento na tela. */
const MAX_SCALE = 4 / 3
/** No celular a folha encolhe até aqui; daí em diante o texto quebra antes, para continuar legível. */
const MIN_SCALE = 0.9

/** Medida do documento (em pontos) na escala da folha: `--pt` é a largura dela dividida pela do texto. */
const pt = (points: number) => `calc(var(--pt) * ${Number(points.toFixed(2))})`

const SERIF = /times|georgia|cambria|garamond|palatino|book|century|roman|serif/i
const MONO = /courier|consolas|mono|console/i

const familyOf = (font: string) => `"${font.replaceAll('"', '')}", ${MONO.test(font) ? 'monospace' : SERIF.test(font) ? 'serif' : 'sans-serif'}`

function textStyle(props: TextProps): CSSProperties {
  const lines = [...(props.underline ? ['underline'] : []), ...(props.strike ? ['line-through'] : [])]
  return {
    fontFamily: familyOf(props.font),
    fontSize: pt(props.vertical ? props.size * 0.65 : props.size),
    fontWeight: props.bold ? 700 : 400,
    fontStyle: props.italic ? 'italic' : 'normal',
    color: `#${props.color}`,
    ...(lines.length > 0 && { textDecoration: lines.join(' ') }),
    ...(props.vertical && { verticalAlign: props.vertical === 'super' ? 'super' : 'sub' }),
    ...(props.shade !== undefined && { backgroundColor: `#${props.shade}` }),
  }
}

const borderStyle = (border: Border | undefined) => (border ? `max(1px, ${pt(border.thickness)}) solid #${border.color}` : undefined)

/** Contagem de cada lista numerada, na ordem em que os itens aparecem. */
function listMarkers(blocks: readonly DocBlock[], lists: PreviewData['lists']): Map<Paragraph, string> {
  const counts = new Map<number, number>()
  const markers = new Map<Paragraph, string>()
  const visit = (list: readonly DocBlock[]) => {
    for (const block of list) {
      if (block.kind === 'table') {
        for (const row of block.rows) for (const cell of row.cells) visit(cell.content)
        continue
      }
      const definition = block.list && lists.find((item) => item.id === block.list?.id)
      if (!definition) continue
      const value = counts.get(definition.id) ?? definition.start
      counts.set(definition.id, value + 1)
      markers.set(block, definition.kind === 'bullet' ? definition.text : definition.text.replace('%1', formatMarker(definition.kind, value)))
    }
  }
  visit(blocks)
  return markers
}

interface RenderContext {
  base: PreviewData['base']
  imageUrls: ReadonlyMap<number, string>
  markers: ReadonlyMap<Paragraph, string>
}

function inlineNode(inline: Inline, key: number, context: RenderContext): ReactNode {
  switch (inline.kind) {
    case 'text':
      // Link aparece como no documento, mas não sai da página.
      return (
        <span key={key} style={textStyle(inline.props)}>
          {inline.text}
        </span>
      )
    case 'tab':
      return <span key={key} className="inline-block" style={{ width: pt(24) }} />
    case 'field':
      return (
        <span key={key} style={textStyle(inline.props)}>
          1
        </span>
      )
    case 'note':
      return (
        <span key={key} style={textStyle(inline.props)}>
          {inline.mark}
        </span>
      )
    case 'image': {
      const url = context.imageUrls.get(inline.image)
      if (!url || inline.float?.behind) return null
      const floating = inline.float ? ({ float: 'left', marginRight: pt(9) } as const) : undefined
      return <img key={key} src={url} alt="" className="inline-block max-w-full" style={{ width: pt(inline.width), ...floating }} />
    }
    case 'shape':
    case 'break':
      return null
  }
}

function ParagraphView({ paragraph, context }: { paragraph: Paragraph; context: RenderContext }) {
  const marker = context.markers.get(paragraph)
  const firstText = paragraph.children.find((child) => child.kind === 'text')
  const size = firstText?.kind === 'text' ? firstText.props.size : context.base.size
  const font = firstText?.kind === 'text' ? firstText.props.font : context.base.font
  const markerProps = paragraph.list?.props
  return (
    <p
      style={{
        margin: 0,
        // O sobrescrito sobe em proporção à letra do parágrafo.
        fontSize: pt(size),
        marginTop: pt(Math.min(paragraph.before, 60)),
        marginBottom: pt(Math.min(paragraph.after, 60)),
        // Recuo negativo (texto que passa da margem) não cabe na folha da prévia. No celular a letra para de encolher
        // antes da folha (MIN_SCALE), e os recuos em pontos tomariam a linha toda: itens de lista com um recuo grande à
        // direita saíam uma letra por linha. Por isso o texto fica sempre com pelo menos 12 letras de largura.
        paddingLeft: `min(${pt(Math.max(0, paragraph.left))}, 40cqw)`,
        paddingRight: paragraph.right > 0 ? `min(${pt(paragraph.right)}, max(0px, 100cqw - ${pt(Math.max(0, paragraph.left))} - 12em))` : 0,
        textIndent: pt(Math.max(paragraph.firstLine, -Math.max(0, paragraph.left))),
        textAlign: paragraph.align === 'both' ? 'justify' : paragraph.align,
        lineHeight: pt(size * naturalLineHeight(font) * paragraph.lineHeight),
        minHeight: paragraph.children.length === 0 && !paragraph.rule ? pt(size) : undefined,
        borderBottom: borderStyle(paragraph.rule),
        overflowWrap: 'break-word',
      }}
    >
      {marker !== undefined && markerProps && (
        <span className="inline-block" style={{ ...textStyle({ ...markerProps, underline: undefined }), minWidth: pt(Math.max(0, -paragraph.firstLine)), textIndent: 0, paddingRight: paragraph.firstLine < 0 ? undefined : pt(4) }}>
          {marker}
        </span>
      )}
      {paragraph.children.map((child, index) => inlineNode(child, index, context))}
    </p>
  )
}

/** `share`: a parte da largura da tabela (de 0 a 1), para a tabela encolher com a folha sem passar da borda. */
function CellView({ cell, share, table, rowSpan, context }: { cell: Cell; share: number; table: Table; rowSpan: number; context: RenderContext }) {
  return (
    <td
      colSpan={cell.columnSpan}
      rowSpan={rowSpan}
      style={{
        width: `${Number((share * 100).toFixed(3))}%`,
        padding: `0 ${pt(table.padding.right)} 0 ${pt(table.padding.left)}`,
        verticalAlign: cell.valign === 'center' ? 'middle' : cell.valign,
        borderTop: borderStyle(cell.borders.top),
        borderRight: borderStyle(cell.borders.right),
        borderBottom: borderStyle(cell.borders.bottom),
        borderLeft: borderStyle(cell.borders.left),
        ...(cell.shade !== undefined && { backgroundColor: `#${cell.shade}` }),
      }}
    >
      <Blocks blocks={cell.content} context={context} />
    </td>
  )
}

/** Quantas linhas a célula mesclada ocupa a partir desta. */
function spanOf(table: Table, rowIndex: number, column: number): number {
  let span = 1
  for (let row = rowIndex + 1; row < table.rows.length; row += 1) {
    let at = 0
    const cell = table.rows[row]?.cells.find((item) => {
      const start = at
      at += item.columnSpan
      return start === column
    })
    if (cell?.merge !== 'continue') break
    span += 1
  }
  return span
}

function TableView({ table, context }: { table: Table; context: RenderContext }) {
  const total = table.widths.reduce((sum, width) => sum + width, 0)
  // Larguras das colunas em proporção: em pontos, no celular (onde a letra para de encolher antes da folha), a tabela
  // passava da borda e a última coluna sumia.
  return (
    <table className="border-collapse" style={{ tableLayout: 'fixed', maxWidth: '100%', width: `min(${pt(total)}, 100%)`, marginLeft: pt(Math.max(0, table.indent)) }}>
      <tbody>
        {table.rows.map((row, rowIndex) => {
          let column = 0
          return (
            // As linhas de uma prévia não mudam de lugar.
            <tr key={rowIndex} style={{ height: pt(row.height) }}>
              {row.cells.map((cell) => {
                const start = column
                column += cell.columnSpan
                if (cell.merge === 'continue') return null
                const width = table.widths.slice(start, column).reduce((sum, value) => sum + value, 0)
                return <CellView key={start} cell={cell} share={total > 0 ? width / total : 0} table={table} rowSpan={cell.merge === 'start' ? spanOf(table, rowIndex, start) : 1} context={context} />
              })}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Blocks({ blocks, context }: { blocks: readonly DocBlock[]; context: RenderContext }) {
  return blocks.map((block, index) =>
    block.kind === 'table' ? <TableView key={index} table={block} context={context} /> : block.frame ? null : <ParagraphView key={index} paragraph={block} context={context} />,
  )
}

/**
 * O começo do documento gerado, numa folha: o mesmo conteúdo que vai no .docx (texto, tabelas, figuras), com as
 * mesmas medidas, encolhidas para caber na tela. Cabeçalho, rodapé e colunas lado a lado só aparecem no Word.
 */
export function DocumentPreview({ preview, imageUrls, name }: DocumentPreviewProps) {
  const context: RenderContext = { base: preview.base, imageUrls, markers: listMarkers(preview.blocks, preview.lists) }
  return (
    <div className="grid gap-2">
      <section
        aria-label={`Resultado: ${name}`}
        // Região que rola precisa receber o foco para quem usa só o teclado.
        tabIndex={0}
        className="max-h-[60dvh] overflow-y-auto rounded-lg border border-border bg-paper p-[6%]"
      >
        {/* No computador, a folha não passa do tamanho que o documento tem no Word. */}
        <div className="mx-auto [container-type:inline-size]" style={{ maxWidth: `${preview.textWidth * MAX_SCALE}px` }}>
          <div style={{ '--pt': `clamp(${MIN_SCALE}px, 100cqw / ${preview.textWidth}, ${MAX_SCALE}px)` } as CSSProperties}>
            <Blocks blocks={preview.blocks} context={context} />
          </div>
        </div>
      </section>
      {preview.truncated && <p className="text-caption font-normal text-fg-subtle">Aqui aparece o começo do documento. O arquivo baixado tem tudo.</p>}
    </div>
  )
}
