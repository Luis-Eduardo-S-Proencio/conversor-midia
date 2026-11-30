import { safeBaseName } from '../file-name'

/** "contrato.pdf" → "contrato.docx". Sempre exibido como texto, nunca como HTML. */
export const docxOutputName = (inputName: string) => `${safeBaseName(inputName, 'documento')}.docx`
