/** Worker do Melhorar imagem com inteligência artificial (o Real-ESRGAN no ONNX Runtime): carregado só quando a pessoa o usa. */
import { serveTasks } from './rpc-host'
import { prepareModel, upscale } from './upscale/upscale'

const tasks = { prepareModel, upscale }

export type UpscaleTasks = typeof tasks

serveTasks(tasks)
