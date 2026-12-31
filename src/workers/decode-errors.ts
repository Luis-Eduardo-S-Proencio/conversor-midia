/**
 * Lembra quais erros vieram do leitor de quadros ou de som do navegador: os dados do arquivo estão estragados. Só pelo
 * erro não dá para saber: o nome é o mesmo de quando a gravação falha (EncodingError), e cada navegador escreve um texto
 * ("Decoding error." no Chrome; "The given encoding is not supported." no Firefox).
 */
const decodeErrors = new WeakSet<object>()

/** Vale para os leitores que o Mediabunny criar neste Worker daqui em diante. */
export function watchDecoders(): void {
  // Navegador sem WebCodecs (ou sem a parte do áudio) não tem o que observar.
  if (typeof VideoDecoder !== 'undefined') {
    const Native = VideoDecoder
    globalThis.VideoDecoder = class extends Native {
      constructor(init: VideoDecoderInit) {
        super({ output: init.output, error: noting(init.error) })
      }
    }
  }
  if (typeof AudioDecoder !== 'undefined') {
    const Native = AudioDecoder
    globalThis.AudioDecoder = class extends Native {
      constructor(init: AudioDecoderInit) {
        super({ output: init.output, error: noting(init.error) })
      }
    }
  }
}

/** O navegador também fecha o leitor por falta de recurso (QuotaExceededError): isso não é defeito do arquivo. */
function noting(report: (error: DOMException) => void) {
  return (error: DOMException) => {
    if (error.name === 'EncodingError') decodeErrors.add(error)
    report(error)
  }
}

export const isDecodeError = (error: unknown): boolean => typeof error === 'object' && error !== null && decodeErrors.has(error)
