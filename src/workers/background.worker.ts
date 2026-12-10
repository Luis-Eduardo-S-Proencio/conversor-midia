/** Worker do Remover fundo com inteligência artificial (o ISNet no ONNX Runtime): carregado só quando a pessoa o usa. */
import { findSubject, prepareModel } from './background/find-subject'
import { serveTasks } from './rpc-host'

const tasks = { prepareModel, findSubject }

export type BackgroundTasks = typeof tasks

serveTasks(tasks)
