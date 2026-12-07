import { Forward } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { detectFileKind } from '../../core/file-kind'
import type { MediaKind } from '../../core/media-kind'
import { FileActionSheet } from './FileActionSheet'
import type { OpenedMedia } from './useOpenMedia'

interface ReuseResultButtonProps {
  kind: MediaKind
  /** Arquivos do resultado, lidos só no toque (não ficam no estado do React). */
  getFiles: () => File[]
  size: 'md' | 'lg'
}

/**
 * "Usar em outra ferramenta": o resultado abre o mesmo painel "O que fazer com este arquivo?", e a
 * ferramenta escolhida o recebe já aberto, sem baixar e escolher de novo.
 */
export function ReuseResultButton({ kind, getFiles, size }: ReuseResultButtonProps) {
  const [opened, setOpened] = useState<OpenedMedia | null>(null)

  async function open() {
    const files = getFiles()
    const [first] = files
    if (!first) return
    // O tipo pelo conteúdo decide as ferramentas: um MKV, por exemplo, só vai para as que o abrem.
    const fileKind = await detectFileKind(first)
    setOpened({ kind, files, formatLabel: first.name.split('.').pop()?.toUpperCase().replace('JPEG', 'JPG') ?? '', fileKind })
  }

  return (
    <>
      <Button size={size} block icon={Forward} onClick={() => void open()}>
        Usar em outra ferramenta
      </Button>
      <FileActionSheet opened={opened} onClose={() => setOpened(null)} />
    </>
  )
}
