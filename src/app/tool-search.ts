import type { LucideIcon } from 'lucide-react'
import { featurePath } from './tool-addresses'
import { ALL_TOOLS, categoryInfo, type Category } from './tool-catalog'

/** Um resultado da pesquisa: uma ferramenta ou uma função dentro de uma. */
export interface SearchHit {
  id: string
  title: string
  description: string
  icon: LucideIcon
  to: string
  /** Onde fica: a categoria da ferramenta ou a ferramenta da função. */
  place: string
  /** A categoria (a da ferramenta, também para as funções dela): agrupa as sugestões e dá a cor. */
  category: Category
  /** Uma função dentro de uma ferramenta (`place` é o nome dela), e não a ferramenta. */
  feature?: boolean
}

/** Um grupo de sugestões, com o título que aparece acima dele ("Imagens", "Usadas recentemente"). */
export interface SearchGroup {
  id: string
  title: string
  hits: readonly SearchHit[]
}

/** Os resultados juntos pela categoria, na ordem do melhor de cada uma; dentro de cada, na ordem da pesquisa. */
export function groupHits(hits: readonly SearchHit[]): SearchGroup[] {
  const groups = new Map<Category, SearchHit[]>()
  for (const hit of hits) groups.set(hit.category, [...(groups.get(hit.category) ?? []), hit])
  return [...groups].map(([category, list]) => ({ id: category, title: categoryInfo(category).title, hits: list }))
}

/** Sem acento, sem pontuação e em minúsculas: "Vídeo" e "video" são a mesma busca. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Palavras que não dizem o que a pessoa quer fazer. */
const STOP_WORDS = new Set('a o as os um uma uns umas de do da dos das em no na nos nas para pra por com e ou que se meu minha meus minhas ao aos como quero queria preciso fazer dois duas varios varias este esta esse essa isso mais muito arquivo arquivos ferramenta ferramentas'.split(' '))

/** Jeitos diferentes de dizer a mesma coisa, levados a uma palavra só. */
const SYNONYMS: Record<string, string> = Object.fromEntries(
  Object.entries({
    juntar: 'unir juntar combinar mesclar emendar agrupar unificar fundir merge',
    converter: 'converter conversao conversoes transformar mudar trocar passar virar convert conversor',
    diminuir: 'diminuir reduzir comprimir encolher compactar otimizar minimizar compress menor leve enxugar',
    remover: 'remover tirar apagar excluir deletar eliminar retirar limpar',
    dividir: 'dividir separar partir fatiar split',
    cortar: 'cortar recortar aparar trim crop',
    girar: 'girar rotacionar virar rodar',
    adicionar: 'adicionar colocar inserir por botar incluir acrescentar',
    imagem: 'imagem imagens foto fotos figura figuras fotografia picture',
    video: 'video videos filme filmes filmagem clipe',
    audio: 'audio audios som sons musica musicas mp3',
    senha: 'senha senhas password',
    proteger: 'proteger bloquear travar criptografar trancar',
    desbloquear: 'desbloquear destravar desproteger liberar',
    borrar: 'borrar desfocar pixelar censurar esconder ocultar tampar tapar',
    aumentar: 'aumentar ampliar upscale',
    pagina: 'pagina paginas folha folhas',
    texto: 'texto textos escrita letras',
    planilha: 'planilha planilhas excel xlsx xls',
    word: 'word docx doc',
    slide: 'slide slides powerpoint pptx ppt apresentacao apresentacoes',
    tamanho: 'tamanho peso',
    legenda: 'legenda legendas subtitulo subtitulos srt',
    escaneado: 'escaneado escaneada escaner scan digitalizado digitalizada ocr',
    lento: 'lento lenta devagar slow',
    rapido: 'rapido rapida acelerar acelerado',
  }).flatMap(([root, words]) => words.split(' ').map((word) => [word, root])),
)

/** Palavra na forma em que é comparada: sinônimo conhecido ou, no plural, o singular. */
function stem(word: string): string {
  const known = SYNONYMS[word]
  if (known) return known
  const singular = word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word
  return SYNONYMS[singular] ?? singular
}

const words = (text: string) => normalizeText(text).split(' ').filter(Boolean)

/** Até uma letra de diferença (troca, falta ou sobra): "comprmir" ainda acha "comprimir". */
function almostEqual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1
      j += 1
      continue
    }
    edits += 1
    if (edits > 1) return false
    if (a.length >= b.length) i += 1
    if (b.length >= a.length) j += 1
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/** Palavra digitada: se não é conhecida, vale o sinônimo a uma letra de distância ("comprmir"). */
function queryStem(word: string): string {
  const root = stem(word)
  if (root !== word || word.length < 5 || vocabulary.has(root)) return root
  const close = Object.keys(SYNONYMS).find((known) => known.length >= 5 && almostEqual(known, word))
  return close ? (SYNONYMS[close] ?? root) : root
}

export const searchTerms = (query: string): string[] => words(query).filter((word) => !STOP_WORDS.has(word)).map(queryStem)

interface IndexedHit {
  hit: SearchHit
  keywords: string
  title: string[]
  rest: string[]
  /**
   * As palavras como estão escritas, sem trocar pelo sinônimo: quem ainda está digitando "compri" não chega ao
   * "diminuir" em que "comprimir" vira no índice, mas chega ao "comprimir" daqui.
   */
  typedTitle: string[]
  typedRest: string[]
}

function indexed(hit: SearchHit, keywords: string, about: string): IndexedHit {
  const typedTitle = words(hit.title)
  const typedRest = words([hit.description, keywords, about].join(' '))
  return { hit, keywords, title: typedTitle.map(stem), rest: typedRest.map(stem), typedTitle, typedRest }
}

const index: readonly IndexedHit[] = ALL_TOOLS.flatMap((tool) => {
  const { id, title, description, icon, to, keywords = '' } = tool
  const category = categoryInfo(tool.media).title
  return [
    indexed({ id, title, description, icon, to, place: category, category: tool.media }, keywords, category),
    ...(tool.features ?? []).map((feature) =>
      indexed({ id: feature.id, title: feature.title, description: feature.description, icon: feature.icon ?? icon, to: featurePath(tool, feature), place: title, category: tool.media, feature: true }, feature.keywords ?? '', category),
    ),
  ]
})

const vocabulary = new Set(index.flatMap((entry) => [...entry.title, ...entry.rest]))

/** As palavras aparecem no título na mesma ordem ("foto em PDF" é imagem para PDF, e não o contrário). */
function inOrder(terms: readonly string[], title: readonly string[]): boolean {
  const places = terms.map((term) => title.indexOf(term))
  return places.every((place, at) => place >= 0 && (at === 0 || place > (places[at - 1] ?? -1)))
}

const TITLE_WEIGHT = 6
const KEYWORD_WEIGHT = 3

function termScore(term: string, { title, rest, typedTitle, typedRest }: IndexedHit): number {
  if (title.includes(term)) return TITLE_WEIGHT
  if (rest.includes(term)) return KEYWORD_WEIGHT
  if (term.length >= 2) {
    const starts = (word: string) => word.startsWith(term)
    if (title.some(starts) || typedTitle.some(starts)) return TITLE_WEIGHT * 0.8
    if (rest.some(starts) || typedRest.some(starts)) return KEYWORD_WEIGHT * 0.8
  }
  if (term.length >= 5) {
    if (title.some((word) => almostEqual(word, term))) return TITLE_WEIGHT * 0.5
    if (rest.some((word) => almostEqual(word, term))) return KEYWORD_WEIGHT * 0.5
  }
  return 0
}

/** Uma letra só: os nomes que começam com ela e, depois, os que têm outra palavra começando com ela. */
function searchLetter(letter: string, limit: number): SearchHit[] {
  const at = ({ typedTitle }: IndexedHit) => typedTitle.findIndex((word) => word.startsWith(letter) && !STOP_WORDS.has(word))
  return index
    .filter((entry) => at(entry) >= 0)
    .toSorted((a, b) => Number(at(a) > 0) - Number(at(b) > 0))
    .slice(0, limit)
    .map((entry) => entry.hit)
}

/** Ferramentas e funções que atendem à busca, as melhores primeiro; todas as palavras importantes contam. */
export function searchTools(query: string, limit = 12): SearchHit[] {
  const letter = normalizeText(query)
  if (/^[a-z]$/.test(letter)) return searchLetter(letter, limit)
  const terms = [...new Set(searchTerms(query))]
  if (terms.length === 0) return /\bferramentas?\b/.test(letter) ? index.filter(({ hit }) => !hit.feature).slice(0, limit).map(({ hit }) => hit) : []
  // Os nomes dizem "Converter": "conversão" e "conversor" contam como ele também na comparação com o nome inteiro.
  const phrase = normalizeText(query).replace(/\bconvers(ao|oes|or|ores)\b/g, 'converter')
  const scored = index.flatMap((entry, order) => {
    let score = 0
    let matched = 0
    for (const term of terms) {
      const value = termScore(term, entry)
      if (value > 0) matched += 1
      score += value
    }
    // Metade das palavras, no mínimo: "diminuir tamanho da foto" não deve trazer tudo o que cita "foto".
    if (matched === 0 || matched / terms.length < 0.6) return []
    if (terms.length > 1 && inOrder(terms, entry.title)) score += KEYWORD_WEIGHT
    const title = normalizeText(entry.hit.title)
    if (title.includes(phrase)) score += TITLE_WEIGHT
    // O nome exato ganha de quem só o contém ("cortar vídeo" está dentro de "recortar vídeo").
    if (title === phrase) score += KEYWORD_WEIGHT
    if (normalizeText(entry.keywords).includes(phrase)) score += KEYWORD_WEIGHT
    return [{ hit: entry.hit, score: (score * matched) / terms.length - entry.title.length * 0.01, order }]
  })
  return scored
    .toSorted((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((item) => item.hit)
}
