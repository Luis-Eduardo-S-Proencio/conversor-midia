/** O que um PDF novo não pôde levar do original, dito à pessoa no resultado. */
export type Loss = 'signature' | 'links' | 'attachments' | 'tags'

const TEXT: Record<Loss, string> = {
  signature: 'A assinatura digital perdeu a validade, pois qualquer alteração em um PDF assinado a invalida. O desenho da assinatura foi mantido. Guarde também o arquivo original.',
  links: 'Os links para páginas que não fazem parte do novo PDF foram removidos.',
  attachments: 'Os arquivos anexados ao PDF original não foram incluídos.',
  tags: 'A marcação usada por leitores de tela não foi mantida, pois nem todos os PDFs a possuem.',
}

const ORDER: readonly Loss[] = ['signature', 'links', 'attachments', 'tags']

export const lossNotes = (lost: readonly Loss[]): string[] => ORDER.filter((loss) => lost.includes(loss)).map((loss) => TEXT[loss])
