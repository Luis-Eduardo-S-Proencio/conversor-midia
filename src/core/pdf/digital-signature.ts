/*
 * O PDF aberto já tem assinatura digital (GOV.BR, ICP-Brasil)? Toda ferramenta que grava outro arquivo a invalida, e a
 * pessoa precisa saber antes de processar. Toda assinatura digital diz, em `/ByteRange`, que bytes do arquivo ela cobre;
 * como essa conta depende do lugar exato no arquivo, ela nunca fica comprimida nem criptografada: dá para achá-la sem
 * abrir o PDF, inclusive no que pede senha. Uma imagem de assinatura não tem nada disso.
 */

const RANGE = /\/ByteRange\s*\[\s*\d/

const CHUNK_BYTES = 4 * 1024 * 1024
/** Repetido entre um pedaço e o seguinte: a marca pode cair na emenda. */
const OVERLAP_BYTES = 64

export async function hasDigitalSignature(file: Blob, chunkBytes = CHUNK_BYTES): Promise<boolean> {
  const decoder = new TextDecoder('latin1')
  for (let start = 0; start < file.size; start += chunkBytes) {
    const bytes = await file.slice(start, start + chunkBytes + OVERLAP_BYTES).arrayBuffer()
    if (RANGE.test(decoder.decode(bytes))) return true
  }
  return false
}

/** Dito antes de processar, nas ferramentas que gravam outro arquivo a partir do PDF. */
export const SIGNED_PDF_WARNING = {
  title: 'Este PDF tem assinatura digital',
  text: 'O arquivo gerado não terá uma assinatura válida (GOV.BR ou ICP-Brasil), pois qualquer alteração a invalida. O original não é modificado: guarde-o.',
} as const
