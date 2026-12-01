import { IMAGE_KINDS, acceptOf, kindList } from '../../../core/file-kind'

/** Maior lado da prévia (arquivo único) e da miniatura (lista), em pixels. */
export const PREVIEW_SIZE = 1024
export const THUMBNAIL_SIZE = 96

export const ACCEPTED_TYPES = acceptOf(IMAGE_KINDS)

/** Formatos aceitos, para a dica da área de abrir. */
export const ACCEPTED_LABEL = kindList(IMAGE_KINDS)

/** Textos que mudam de uma ferramenta para outra ("Converter" / "Comprimir"). */
export interface BatchLabels {
  /** Verbo da ação principal: "Converter". */
  action: string
  /** Gerúndio para o progresso: "Convertendo". */
  progress: string
  /** Particípio no feminino singular: "convertida" (o plural ganha "s"). */
  done: string
  /** Substantivo feminino da operação: "Conversão" (o anúncio de cancelamento diz "Conversão cancelada."). */
  noun: string
  /** Botão para recomeçar depois do resultado; o padrão é "Converter outras". */
  again?: string
}
