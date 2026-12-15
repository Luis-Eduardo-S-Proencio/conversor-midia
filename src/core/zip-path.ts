/**
 * Caminho de um item de ZIP, seguro para virar nome de arquivo: sem raiz, sem letra de disco e sem subir pastas
 * ("../../x"); `null` quando não sobra nada. Os caracteres proibidos no Windows viram "_".
 */
export function safeZipPath(name: string): string | null {
  const parts = name
    .replaceAll('\\', '/')
    .split('/')
    .map((part) =>
      Array.from(part, (char) => ((char.codePointAt(0) ?? 0) < 32 || '<>:"|?*'.includes(char) ? '_' : char))
        .join('')
        .trim(),
    )
    .filter((part) => part !== '' && part !== '.')
  if (parts.length === 0 || parts.includes('..')) return null
  return parts.join('/')
}

/**
 * Contra ZIP armado para estourar o aparelho ao abrir (a "bomba de ZIP": poucos KB que viram GB). Não é um limite de
 * tamanho (decisão do usuário em 11/12/2026): um arquivo de verdade, de qualquer tamanho, abre. Só para quando o
 * conteúdo passa de 1 GB e de 200 vezes o tamanho do próprio ZIP (arquivos comuns comprimem de 1 a 20 vezes), ou
 * quando tem mais itens do que qualquer pasta real. Vale para o ZIP e para os pacotes do Office (DOCX, XLSX e PPTX).
 */
export const ZIP_MAX_ENTRIES = 100_000
const BOMB_FLOOR_BYTES = 1024 * 1024 * 1024
const BOMB_RATIO = 200

/** Até onde o conteúdo pode crescer: 1 GB, ou 200 vezes o ZIP, o que for maior. */
export const maxExtractedBytes = (zipBytes: number): number => Math.max(BOMB_FLOOR_BYTES, zipBytes * BOMB_RATIO)
