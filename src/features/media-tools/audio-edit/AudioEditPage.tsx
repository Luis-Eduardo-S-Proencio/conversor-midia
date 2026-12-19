import { toolById } from '../../../app/tool-catalog'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import { MANY } from '../../kit/types'
import { audioInput, inspectAudio, type AudioInfo } from '../common'
import { AudioEditor } from './AudioEditor'
import type { SoundFile } from './export-audio'

const TOOL = toolById('audio-edit')
const INPUT = audioInput(MANY)

/** O som é lido e gravado num Worker; o mesmo piso das outras ferramentas de som (Safari a partir do 16.4). */
const SUPPORTED = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

/** Editar áudio: escolher os sons e, com o primeiro aberto, o editor em tela cheia. */
export function AudioEditPage() {
  const files = useEditorFiles<AudioInfo>({ kind: 'audio', input: INPUT, inspect: inspectAudio, supported: SUPPORTED })
  const { ready, opened, problems, add, removeFile, clearRejected, setLocked } = files
  return (
    <EditorPage
      editor={files.editing ? <AudioEditor sounds={ready as readonly SoundFile[]} files={opened} problems={problems} onDismissProblems={clearRejected} input={INPUT} onAdd={add} onRemove={removeFile} onBusy={setLocked} /> : null}
      title={TOOL.title}
      backTo="/audio"
      media="audio"
      lead="Corte, una, divida, ajuste o volume e a velocidade, remova pausas e ruídos e ouça o resultado antes de salvar."
      input={INPUT}
      supported={SUPPORTED}
      problems={problems}
      opened={opened}
      readingStep="Lendo a duração e o formato do áudio"
      onFiles={add}
      pickerButton={files.pickerButton}
      buttonLabel="Selecionar áudios"
      dragLabel="Arraste áudios para cá"
      dragging={files.dragging}
      announcement={files.announcement}
    />
  )
}
