import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import type { Draft } from './drafts'

const WHEN = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

interface DraftNoticeProps {
  draft: Draft<unknown>
  onResume: () => void
  onDiscard: () => void
}

/** A edição que ficou guardada neste aparelho quando o editor foi fechado sem querer. */
export function DraftNotice({ draft, onResume, onDiscard }: DraftNoticeProps) {
  const [first] = draft.files
  const name = draft.files.length > 1 ? `${draft.files.length} arquivos` : (first?.file.name ?? '')
  return (
    <Card className="grid gap-3 p-4">
      <div className="grid gap-1">
        <h2 className="text-label font-semibold text-fg">Continuar a edição anterior?</h2>
        <p className="text-secondary break-words text-fg-muted">{`${name}, de ${WHEN.format(draft.savedAt)}. A edição está guardada apenas neste aparelho.`}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={onResume}>
          Continuar edição
        </Button>
        <Button onClick={onDiscard}>Descartar</Button>
      </div>
    </Card>
  )
}
