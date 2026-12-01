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
