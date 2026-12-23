import { useEffect, useState } from 'react'
import { Skeleton } from '../../components/ui/Skeleton'
import { isAbort } from '../../core/user-error'
import { runSheet } from '../../workers/sheet-client'
import type { SheetSummary } from '../../workers/sheet.worker'
import type { ResultPreviewProps } from '../kit/types'
import { SheetTable } from './SheetTable'
import { sizeLabel } from './common'

interface ResultExtra {
  /** A aba do resultado que interessa. */
  sheet: number
  header: number
}

/** O começo da planilha gerada, lido do próprio arquivo que vai ser baixado. */
export function SheetResult({ result }: Pick<ResultPreviewProps<object, unknown>, 'result'>) {
  const [sheet, setSheet] = useState<SheetSummary | null>(null)
  const [failed, setFailed] = useState(false)
  const file = result.files[0]?.blob
  const { sheet: index = 0, header } = (result.extra ?? {}) as Partial<ResultExtra>
  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    runSheet('region', { file, id: 'resultado', sheet: index, header: header ?? 1 }, { signal: controller.signal }).then(setSheet, (error: unknown) => {
      if (!isAbort(error)) setFailed(true)
    })
    return () => controller.abort()
  }, [file, index, header])

  if (failed) return null
  return (
    <div className="grid gap-3">
      <p className="text-secondary text-fg-muted">{sheet ? `Aba ${sheet.name}: ${sizeLabel(sheet)}. Cada célula foi comparada com o arquivo original. Estas são as primeiras linhas do arquivo gerado.` : 'Abrindo o arquivo gerado…'}</p>
      {sheet ? (
        <SheetTable label="Primeiras linhas do arquivo gerado" columns={sheet.region.columns.map(({ column, name }) => ({ id: String(column), title: name }))} rows={sheet.sample.map((cells, at) => ({ id: String(at), cells }))} />
      ) : (
        <Skeleton className="h-48 rounded-lg" />
      )}
    </div>
  )
}
