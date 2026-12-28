import { Eraser } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { ResultView } from '../../kit/ResultView'
import type { ResultPreviewProps } from '../../kit/types'
import { RetouchSheet, type Retouch } from './RetouchSheet'

/** O resultado do Remover fundo, com a borracha para cada foto. `extra`: o que retocar cada arquivo pede. */
export function CutoutResult<O, I>({ result, onReplace }: ResultPreviewProps<O, I>) {
  const [cuts, setCuts] = useState(result.extra as readonly Retouch[])
  const [editing, setEditing] = useState<number | null>(null)
  const chosen = editing === null ? undefined : cuts[editing]
  return (
    <div className="grid gap-4">
      <ResultView result={result} />
      <div className="flex flex-wrap gap-2">
        {result.files.map((file, index) => (
          <Button key={file.name} icon={Eraser} onClick={() => setEditing(index)} className="max-w-full">
            <span className="truncate">{result.files.length === 1 ? 'Apagar ou restaurar partes' : `Retocar ${file.name}`}</span>
          </Button>
        ))}
      </div>
      {chosen && editing !== null && (
        <RetouchSheet
          retouch={chosen}
          onClose={() => setEditing(null)}
          onDone={(blob, mask) => {
            // A próxima retocada parte desta.
            setCuts((list) => list.map((cut, index) => (index === editing ? { ...cut, mask } : cut)))
            onReplace(editing, blob)
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
