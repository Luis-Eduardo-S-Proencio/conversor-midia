import { Copy, Download, FileDown } from 'lucide-react'
import { useState } from 'react'
import { saveBlob } from '../../components/tool/download'
import { ResultAudio, ResultGif, ResultImage, ResultVideo } from '../../components/tool/ResultMedia'
import { Button, IconButton } from '../../components/ui/Button'
import { Icon } from '../../components/ui/Icon'
import { useToast } from '../../components/ui/toast-context'
import { formatBytes } from '../../core/format'
import { canPreview } from './can-preview'
import { PdfPreview } from './PdfPreview'
import type { DoneResult } from './useRun'

type ResultFile = DoneResult['files'][number]

/** Linhas que o texto ocupa, contando as quebras e as linhas longas (cerca de 60 letras cada), de 2 a 18. */
const rowsFor = (text: string) => Math.min(18, Math.max(2, text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 60)), 0)))

/** Texto do resultado, para ler e copiar. */
export function ResultText({ text }: { text: string }) {
  const toast = useToast()
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast({ message: 'Texto copiado.', tone: 'success' })
    } catch {
      toast({ message: 'O navegador não deixou copiar. Selecione o texto e copie.' })
    }
  }
  return (
    <div className="grid gap-3">
      {/* Do tamanho do texto (uma senha não pede meia tela), até metade da tela. `field-sizing` onde existe; nos outros, as linhas contadas. */}
      <textarea readOnly aria-label="Texto do resultado" value={text} rows={rowsFor(text)} className="max-h-[50dvh] w-full resize-y rounded-lg border border-border bg-bg p-4 text-sm leading-relaxed text-fg field-sizing-content" />
      <Button icon={Copy} onClick={() => void copy()} className="justify-self-start">
        Copiar texto
      </Button>
    </div>
  )
}

function FilePreview({ file, short }: { file: ResultFile; short: boolean }) {
  const { type } = file.blob
  if (type === 'application/pdf') return <PdfPreview file={file.blob} name={file.name} short={short} />
  if (type === 'image/gif') return <ResultGif key={file.url} src={file.url} name={file.name} />
  if (type.startsWith('image/')) return <ResultImage key={file.url} src={file.url} name={file.name} />
  if (type.startsWith('video/')) return <ResultVideo key={file.url} src={file.url} name={file.name} />
  if (type.startsWith('audio/')) return <ResultAudio key={file.url} src={file.url} name={file.name} />
  return (
    <div className="grid min-h-48 place-items-center rounded-lg border border-border bg-bg p-6">
      <div className="grid justify-items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-surface-3 text-fg">
          <Icon icon={FileDown} size="lg" />
        </span>
        <p className="max-w-full text-sm font-medium break-all text-fg">{file.name}</p>
        <p className="text-caption font-normal text-fg-subtle tabular-nums">{formatBytes(file.blob.size)}</p>
      </div>
    </div>
  )
}

/** O resultado: a prévia do arquivo e, com vários, a lista para escolher qual ver e baixar um a um. */
/** `short`: prévias mais baixas, no painel de exportar dos editores. */
export function ResultView({ result, short = false }: { result: DoneResult; short?: boolean }) {
  const [chosen, setChosen] = useState(0)
  const file = result.files[Math.min(chosen, result.files.length - 1)]
  return (
    <div className="grid gap-4">
      {result.message !== undefined ? <p className="rounded-lg border border-border bg-bg p-6 text-sm text-fg-muted">{result.message}</p> : result.text !== undefined ? <ResultText text={result.text} /> : file && (result.files.length === 1 || canPreview(file)) && <FilePreview file={file} short={short} />}
      {result.files.length > 1 && (
        <ul aria-label="Arquivos prontos" className="grid max-h-96 gap-px overflow-y-auto rounded-lg border border-border bg-border">
          {result.files.map((item, index) => (
            <li key={item.url} className="flex items-center gap-3 bg-surface-1 py-1 pr-1 pl-4">
              <button
                type="button"
                aria-pressed={canPreview(item) ? index === chosen : undefined}
                disabled={!canPreview(item)}
                onClick={() => setChosen(index)}
                className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 text-left text-sm text-fg-muted aria-pressed:font-semibold aria-pressed:text-fg"
              >
                {/* No celular, o nome quebra a linha: cortado no fim, os arquivos de uma divisão ficavam todos iguais. */}
                <span className="truncate max-md:wrap-anywhere max-md:whitespace-normal">{item.name}</span>
                <span className="shrink-0 text-xs text-fg-subtle tabular-nums">{formatBytes(item.blob.size)}</span>
              </button>
              <IconButton icon={Download} label={`Baixar ${item.name}`} tooltipAlign="end" onClick={() => saveBlob(item.blob, item.name)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
