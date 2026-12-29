import { UserError, isAbort } from '../../core/user-error'
import { runPdf } from '../../workers/pdf-client'
import { runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { FieldSpec, Inspected, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, pagesLabel, signedWarning, type PdfInfo } from './common'

/* Proteger PDF: pôr senha e limitar o que se pode fazer, ou tirar a senha que se sabe (era o Desbloquear PDF). */

type ProtectMode = 'proteger' | 'desbloquear'

interface ProtectOptions {
  mode: ProtectMode
  /* Proteger */
  password: string
  confirm: string
  restrict: boolean
  owner: string
  print: 'full' | 'low' | 'none'
  modify: 'all' | 'annotate' | 'form' | 'none'
  extract: boolean
  /* Desbloquear */
  /** A senha do PDF. */
  current: string
  authorized: boolean
}

interface ProtectInfo extends PdfInfo {
  /** O leitor de PDF não abriu o arquivo (estragado, páginas demais): só o Desbloquear tenta, como antes. */
  unreadable?: string
}

/**
 * O PDF com senha não se deixa ler: ele abre assim mesmo, marcado como trancado, e vai direto para o Desbloquear.
 * O Desbloquear não lia o arquivo antes de tirar a senha (quem abre é o qpdf): o que o leitor recusa fica, com o
 * motivo, para o Proteger recusar e o Desbloquear tentar.
 */
async function inspect(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<ProtectInfo>> {
  try {
    const { thumbnail, ...info } = await runPdfReader('inspect', { file, allowLocked: true }, { signal })
    if (info.locked) return { info, meta: [{ label: 'Proteção', value: 'Protegido por senha' }] }
    return { info, meta: [{ label: 'Páginas', value: pagesLabel(info.pages.length) }], ...(thumbnail && { thumbnail }) }
  } catch (error) {
    if (isAbort(error) || !(error instanceof UserError)) throw error
    return { info: { pages: [], hasText: false, hasForm: false, unreadable: error.message } }
  }
}

const parseMode = (value: string | null): ProtectMode | undefined => (value === 'desbloquear' || value === 'proteger' ? value : undefined)

/** As páginas, quando dá para mostrá-las (o PDF trancado não abre sem a senha). */
function ProtectWorkspace(props: WorkspaceProps<ProtectOptions, ProtectInfo>) {
  const [item] = props.files
  return item?.info?.locked || item?.info?.unreadable ? null : <PdfWorkspace {...props} />
}

const protecting = (o: ProtectOptions) => o.mode === 'proteger'
const restricting = (o: ProtectOptions) => o.mode === 'proteger' && o.restrict

/** O PDF guarda até 127 bytes da senha (letra com acento ocupa 2): com mais, o arquivo não abriria nem com a senha certa. */
const MAX_PASSWORD_BYTES = 127
const tooLong = (password: string) => new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES
/** Só espaços: parece um campo vazio, e a pessoa não saberia que senha pôs. */
const blank = (password: string) => password !== '' && password.trim() === ''
const BLANK_PASSWORD = 'A senha não pode ter apenas espaços.'
const lengthError = (password: string) => (tooLong(password) ? 'O PDF aceita senhas de até 127 caracteres, e letras com acento contam como dois.' : null)

// Senha sem `maxLength`: ele corta o que foi colado sem avisar, e o arquivo sairia com uma senha que a pessoa não conhece.
const FIELDS: readonly FieldSpec<ProtectOptions>[] = [
  {
    type: 'segmented',
    key: 'mode',
    label: 'O que fazer',
    options: [
      { value: 'proteger', label: 'Proteger' },
      { value: 'desbloquear', label: 'Desbloquear' },
    ],
  },
  { type: 'text', key: 'password', label: 'Senha para abrir', password: true, when: protecting, error: ({ password }) => (blank(password) ? BLANK_PASSWORD : lengthError(password)), hint: 'É o que protege o conteúdo (criptografia AES de 256 bits). Senhas curtas são fáceis de descobrir: prefira 12 caracteres ou mais.' },
  { type: 'text', key: 'confirm', label: 'Repita a senha', password: true, when: (o) => protecting(o) && o.password !== '' },
  { type: 'toggle', key: 'restrict', label: 'Limitar impressão e edição', when: protecting, hint: 'Não é uma proteção de segurança: muitos programas ignoram os limites de impressão, cópia e edição, e quem consegue abrir o arquivo pode removê-los.' },
  {
    type: 'select',
    key: 'print',
    label: 'Imprimir',
    when: restricting,
    options: [
      { value: 'full', label: 'Permitir' },
      { value: 'low', label: 'Apenas em baixa qualidade' },
      { value: 'none', label: 'Não permitir' },
    ],
  },
  {
    type: 'select',
    key: 'modify',
    label: 'Editar',
    when: restricting,
    options: [
      { value: 'none', label: 'Não permitir' },
      { value: 'form', label: 'Apenas preencher formulários' },
      { value: 'annotate', label: 'Comentar e preencher' },
      { value: 'all', label: 'Permitir' },
    ],
  },
  { type: 'toggle', key: 'extract', label: 'Permitir copiar texto e imagens', when: restricting },
  { type: 'text', key: 'owner', label: 'Senha de dono (opcional)', password: true, when: restricting, error: ({ owner }) => (blank(owner) ? BLANK_PASSWORD : lengthError(owner)), hint: 'Permite remover as restrições depois. Se não for informada, uma senha aleatória é usada.' },
  { type: 'text', key: 'current', label: 'Senha do PDF', password: true, when: (o) => o.mode === 'desbloquear', hint: 'Deixe em branco se o PDF abre sem senha e tem apenas restrições de impressão ou edição.' },
  { type: 'toggle', key: 'authorized', label: 'Tenho autorização para remover a proteção deste arquivo', when: (o) => o.mode === 'desbloquear' },
]

const TEXTS: Record<ProtectMode, { caveat: string; action: string; busy: string; done: string }> = {
  proteger: {
    caveat: 'Guarde a senha: sem ela, não é possível abrir o arquivo, e não há como recuperá-la.',
    action: 'Proteger PDF',
    busy: 'Protegendo o PDF',
    done: 'PDF protegido',
  },
  desbloquear: {
    caveat: 'Esta ferramenta não descobre senhas: é necessário saber a senha do arquivo.',
    action: 'Desbloquear PDF',
    busy: 'Desbloqueando o PDF',
    done: 'PDF desbloqueado',
  },
}

function validate(options: ProtectOptions, [item]: ReadonlyArray<{ info?: ProtectInfo }>): string | null {
  if (options.mode === 'desbloquear') return options.authorized ? null : 'Confirme que você tem autorização.'
  if (item?.info?.unreadable) return item.info.unreadable
  if (item?.info?.locked) return 'Este PDF já está protegido por senha. Para protegê-lo novamente, remova a senha antes, em Desbloquear.'
  if (options.password === '' && !options.restrict) return 'Escolha uma senha ou limite o que pode ser feito.'
  if (blank(options.password) || (options.restrict && blank(options.owner))) return BLANK_PASSWORD
  if (options.password !== '' && options.password.length < 4) return 'Use uma senha com pelo menos 4 caracteres.'
  if (tooLong(options.password) || (options.restrict && tooLong(options.owner))) return 'Use uma senha mais curta.'
  if (options.password !== options.confirm && options.password !== '') return 'As duas senhas precisam ser iguais.'
  return null
}

async function protectFile(file: File, options: ProtectOptions, signal: AbortSignal, onProgress: (value: number) => void): Promise<RunResult> {
  const free = !options.restrict
  const { blob, rebuilt } = await runPdf(
    'protect',
    { file, password: options.password, owner: options.restrict ? options.owner : '', print: free ? 'full' : options.print, modify: free ? 'all' : options.modify, extract: free || options.extract },
    { signal, onProgress },
  )
  return { files: [{ name: `${baseName(file)}-protegido.pdf`, blob }], notes: rebuilt ? ['A estrutura deste PDF tinha defeitos e foi reconstruída antes da proteção. Abra o arquivo e confira as páginas.'] : [], message: options.password === '' ? undefined : 'O PDF foi protegido com a senha escolhida. Por isso, não há prévia: ele só pode ser aberto com essa senha.' }
}

async function unlockFile(file: File, options: ProtectOptions, signal: AbortSignal, onProgress: (value: number) => void): Promise<RunResult> {
  const { blob, wasProtected } = await runPdf('unlock', { file, password: options.current }, { signal, onProgress })
  return { files: [{ name: `${baseName(file)}-desbloqueado.pdf`, blob }], notes: wasProtected ? [] : ['Este PDF não tinha nenhuma proteção.'] }
}

export const tool: ToolDefinition<ProtectOptions, ProtectInfo> = {
  id: 'pdf-protect',
  input: PDF_INPUT,
  inspect,
  Workspace: ProtectWorkspace,
  defaults: { mode: 'proteger', password: '', confirm: '', restrict: false, owner: '', print: 'full', modify: 'none', extract: false, current: '', authorized: false },
  fromAddress: (params) => {
    const mode = parseMode(params.get('modo'))
    return mode ? { mode } : {}
  },
  // Quem abre um PDF que pede senha quer tirá-la.
  onFiles: ([item], options) => (item?.info?.locked && options.mode !== 'desbloquear' ? { mode: 'desbloquear' } : null),
  fields: FIELDS,
  caveat: ({ mode }) => TEXTS[mode].caveat,
  warning: signedWarning,
  validate,
  action: ({ mode }) => TEXTS[mode].action,
  busyLabel: ({ mode }) => TEXTS[mode].busy,
  // Sem senha para abrir, o arquivo não está protegido: o título não pode dizer que está.
  doneLabel: ({ mode, password }) => (mode === 'proteger' && password === '' ? 'Limites aplicados ao PDF' : TEXTS[mode].done),
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }) {
    const { file } = firstFile(files)
    return options.mode === 'desbloquear' ? unlockFile(file, options, signal, onProgress) : protectFile(file, options, signal, onProgress)
  },
}
