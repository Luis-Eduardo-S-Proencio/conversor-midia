/** Quadros por segundo que o codificador supõe quando ninguém diz. */
const ASSUMED_RATE = 30

/**
 * Diz ao codificador do navegador quantos quadros por segundo ele vai receber. Sem isso, ele supõe 30, e um vídeo de
 * 60 sai com o dobro da taxa pedida (um "Até 64 MB" passava de 64). O Mediabunny só informa esse número junto com
 * `frameRate`, que também encaixa os tempos numa grade: nos vídeos de celular, de tempos irregulares, a imagem sairia
 * do lugar. Aqui só a configuração do codificador muda; os tempos dos quadros continuam os do vídeo.
 *
 * Só acima de 30: abaixo disso, a suposição do codificador apenas deixa o arquivo menor. Vale enquanto `task` roda: o
 * Worker de vídeo executa uma tarefa por vez.
 */
export async function withEncoderRate<T>(frameRate: number, task: () => Promise<T>): Promise<T> {
  const Native = globalThis.VideoEncoder
  if (typeof Native === 'undefined' || !(frameRate > ASSUMED_RATE)) return task()
  globalThis.VideoEncoder = class extends Native {
    override configure(config: VideoEncoderConfig) {
      super.configure({ ...config, framerate: config.framerate ?? frameRate })
    }
  }
  try {
    return await task()
  } finally {
    globalThis.VideoEncoder = Native
  }
}
