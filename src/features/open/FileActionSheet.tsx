import { useState } from 'react'
import { RECOMMENDED_TOOL, categoryInfo, toolById, toolsForOpened, toolsInGroup, type ToolEntry } from '../../app/tool-catalog'
import { FilePickerButton } from '../../components/tool/FilePickerButton'
import { ToolList } from '../../components/tool/ToolList'
import { Badge } from '../../components/ui/Badge'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { handOffFiles } from '../shared/file-handoff'
import { OPEN_ACCEPT } from './accept'
import { OpenedSummary } from './OpenedSummary'
import type { OpenedMedia } from './useOpenMedia'

interface FileActionSheetProps {
  /** O que foi aberto; `null` fecha o painel. */
  opened: OpenedMedia | null
  onClose: () => void
  /** "Escolher outro arquivo", sem sair do painel. Sem isso (resultado indo para outra ferramenta), o botão some. */
  onChooseAnother?: (files: File[]) => void
}

/** Até aqui a lista é curta e dispensa os títulos dos grupos. */
const UNGROUPED = 6

/** A recomendada primeiro; as outras, pelos grupos da categoria. */
function groupTools(kind: OpenedMedia['kind'], tools: readonly ToolEntry[], recommended: string | undefined): Array<{ title: string; tools: readonly ToolEntry[] }> {
  if (tools.length <= UNGROUPED) return [{ title: '', tools }]
  const first = recommended === undefined ? undefined : toolById(recommended)
  const rest = tools.filter((tool) => tool !== first)
  const groups = categoryInfo(kind).groups.map((group) => ({ title: group.title, tools: rest.filter((tool) => toolsInGroup(kind, group.id).includes(tool)) }))
  return [...(first && tools.includes(first) ? [{ title: '', tools: [first] }] : []), ...groups.filter((group) => group.tools.length > 0)]
}

/**
 * "O que fazer com este arquivo?": sobe de baixo depois de escolher o arquivo, com a miniatura, os
 * dados dele e as ferramentas que o abrem. A escolhida recebe o arquivo já aberto (só na memória da aba).
 */
export function FileActionSheet({ opened, onClose, onChooseAnother }: FileActionSheetProps) {
  // Mantém o último conteúdo enquanto o painel desce (com `opened` nulo, ele sumiria no meio da saída).
  const [shown, setShown] = useState(opened)
  if (opened && opened !== shown) setShown(opened)
  if (!shown) return null

  const count = shown.files.length
  const tools = toolsForOpened(shown.kind, count, shown.fileKind)
  const recommended = RECOMMENDED_TOOL[shown.kind]
  const sections = groupTools(shown.kind, tools, recommended)
  const title = count > 1 ? (shown.kind === 'image' ? 'O que fazer com estas imagens?' : 'O que fazer com estes arquivos?') : 'O que fazer com este arquivo?'

  return (
    <BottomSheet
      open={opened !== null}
      onClose={onClose}
      closeLabel="Fechar"
      title={title}
      footer={
        onChooseAnother && (
          <FilePickerButton variant="ghost" accept={OPEN_ACCEPT} onFiles={onChooseAnother} className="-ml-2">
            Escolher outro arquivo
          </FilePickerButton>
        )
      }
    >
      <div className="grid gap-4">
        <OpenedSummary opened={shown} />
        {/* A ferramenta toma o lugar do passo do painel no histórico: voltar dela leva ao início, não ao painel. */}
        {sections.map((section) => (
          <section key={section.title} aria-label={section.title || title} className="grid gap-2">
            {section.title && <h3 className="text-caption text-fg-subtle">{section.title}</h3>}
            <ToolList
              tools={section.tools}
              label={section.title || title}
              replace
              raised
              onNavigate={() => handOffFiles(shown.kind, shown.files)}
              badgeFor={(tool) => tool.id === recommended && <Badge variant="accent">Recomendado</Badge>}
            />
          </section>
        ))}
        {count > 1 && shown.kind === 'image' && <p className="text-caption font-normal text-fg-subtle">Para recortar, abra uma imagem de cada vez.</p>}
      </div>
    </BottomSheet>
  )
}
