/** Worker do Transcrever áudio (Transformers.js com o Whisper): carregado só nesta ferramenta. */
import { watchDecoders } from './decode-errors'
import { serveTasks } from './rpc-host'
import { prepareModel, transcribe } from './transcribe/transcribe'

const tasks = { prepareModel, transcribe }

export type TranscribeTasks = typeof tasks

watchDecoders()
serveTasks(tasks)
