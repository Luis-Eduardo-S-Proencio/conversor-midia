/**
 * Arquivos das fontes dos textos (só as letras do português), servidos pelo próprio site. Usados pela prévia
 * (thread principal) e pelos Workers, que registram cada arquivo só quando um texto o usa.
 */
import interItalic from '@fontsource-variable/inter/files/inter-latin-wght-italic.woff2?url'
import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import abrilFatface400 from '@fontsource/abril-fatface/files/abril-fatface-latin-400-normal.woff2?url'
import amaticSc400 from '@fontsource/amatic-sc/files/amatic-sc-latin-400-normal.woff2?url'
import amaticSc700 from '@fontsource/amatic-sc/files/amatic-sc-latin-700-normal.woff2?url'
import anton400 from '@fontsource/anton/files/anton-latin-400-normal.woff2?url'
import arimo400 from '@fontsource/arimo/files/arimo-latin-400-normal.woff2?url'
import arimo400Italic from '@fontsource/arimo/files/arimo-latin-400-italic.woff2?url'
import arimo700 from '@fontsource/arimo/files/arimo-latin-700-normal.woff2?url'
import arimo700Italic from '@fontsource/arimo/files/arimo-latin-700-italic.woff2?url'
import bangers400 from '@fontsource/bangers/files/bangers-latin-400-normal.woff2?url'
import bebasNeue400 from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url'
import carlito400 from '@fontsource/carlito/files/carlito-latin-400-normal.woff2?url'
import carlito400Italic from '@fontsource/carlito/files/carlito-latin-400-italic.woff2?url'
import carlito700 from '@fontsource/carlito/files/carlito-latin-700-normal.woff2?url'
import carlito700Italic from '@fontsource/carlito/files/carlito-latin-700-italic.woff2?url'
import caveat400 from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url'
import caveat700 from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url'
import cinzel400 from '@fontsource/cinzel/files/cinzel-latin-400-normal.woff2?url'
import cinzel700 from '@fontsource/cinzel/files/cinzel-latin-700-normal.woff2?url'
import courierPrime400 from '@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2?url'
import courierPrime400Italic from '@fontsource/courier-prime/files/courier-prime-latin-400-italic.woff2?url'
import courierPrime700 from '@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2?url'
import courierPrime700Italic from '@fontsource/courier-prime/files/courier-prime-latin-700-italic.woff2?url'
import creepster400 from '@fontsource/creepster/files/creepster-latin-400-normal.woff2?url'
import dancingScript400 from '@fontsource/dancing-script/files/dancing-script-latin-400-normal.woff2?url'
import dancingScript700 from '@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2?url'
import fredoka400 from '@fontsource/fredoka/files/fredoka-latin-400-normal.woff2?url'
import fredoka600 from '@fontsource/fredoka/files/fredoka-latin-600-normal.woff2?url'
import greatVibes400 from '@fontsource/great-vibes/files/great-vibes-latin-400-normal.woff2?url'
import lobster400 from '@fontsource/lobster/files/lobster-latin-400-normal.woff2?url'
import montserrat400 from '@fontsource/montserrat/files/montserrat-latin-400-normal.woff2?url'
import montserrat400Italic from '@fontsource/montserrat/files/montserrat-latin-400-italic.woff2?url'
import montserrat700 from '@fontsource/montserrat/files/montserrat-latin-700-normal.woff2?url'
import montserrat700Italic from '@fontsource/montserrat/files/montserrat-latin-700-italic.woff2?url'
import oswald400 from '@fontsource/oswald/files/oswald-latin-400-normal.woff2?url'
import oswald700 from '@fontsource/oswald/files/oswald-latin-700-normal.woff2?url'
import pacifico400 from '@fontsource/pacifico/files/pacifico-latin-400-normal.woff2?url'
import permanentMarker400 from '@fontsource/permanent-marker/files/permanent-marker-latin-400-normal.woff2?url'
import playfairDisplay400 from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url'
import playfairDisplay400Italic from '@fontsource/playfair-display/files/playfair-display-latin-400-italic.woff2?url'
import playfairDisplay700 from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url'
import playfairDisplay700Italic from '@fontsource/playfair-display/files/playfair-display-latin-700-italic.woff2?url'
import pressStart2p400 from '@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2?url'
import righteous400 from '@fontsource/righteous/files/righteous-latin-400-normal.woff2?url'
import tinos400 from '@fontsource/tinos/files/tinos-latin-400-normal.woff2?url'
import tinos400Italic from '@fontsource/tinos/files/tinos-latin-400-italic.woff2?url'
import tinos700 from '@fontsource/tinos/files/tinos-latin-700-normal.woff2?url'
import tinos700Italic from '@fontsource/tinos/files/tinos-latin-700-italic.woff2?url'
import { fontOf, type TextFontId } from '../core/video/text'

interface FontFiles {
  regular: string
  bold?: string
  italic?: string
  boldItalic?: string
}

/** Sem o arquivo do negrito ou do itálico, o navegador engrossa ou inclina o normal. */
const FILES: Record<TextFontId, FontFiles> = {
  inter: { regular: inter, italic: interItalic },
  cursiva: { regular: dancingScript400, bold: dancingScript700 },
  classica: { regular: playfairDisplay400, italic: playfairDisplay400Italic, bold: playfairDisplay700, boldItalic: playfairDisplay700Italic },
  maquina: { regular: courierPrime400, italic: courierPrime400Italic, bold: courierPrime700, boldItalic: courierPrime700Italic },
  redonda: { regular: fredoka400, bold: fredoka600 },
  condensada: { regular: bebasNeue400 },
  caneta: { regular: caveat400, bold: caveat700 },
  simples: { regular: arimo400, italic: arimo400Italic, bold: arimo700, boldItalic: arimo700Italic },
  leve: { regular: carlito400, italic: carlito400Italic, bold: carlito700, boldItalic: carlito700Italic },
  jornal: { regular: tinos400, italic: tinos400Italic, bold: tinos700, boldItalic: tinos700Italic },
  moderna: { regular: montserrat400, italic: montserrat400Italic, bold: montserrat700, boldItalic: montserrat700Italic },
  impacto: { regular: anton400 },
  alta: { regular: oswald400, bold: oswald700 },
  letreiro: { regular: lobster400 },
  praia: { regular: pacifico400 },
  convite: { regular: greatVibes400 },
  pincel: { regular: permanentMarker400 },
  quadrinhos: { regular: bangers400 },
  revista: { regular: abrilFatface400 },
  videogame: { regular: pressStart2p400 },
  cinema: { regular: cinzel400, bold: cinzel700 },
  terror: { regular: creepster400 },
  'anos-70': { regular: righteous400 },
  cartaz: { regular: amaticSc400, bold: amaticSc700 },
}

/** O negrito da Redonda (Fredoka) é o seminegrito dela, como desde a primeira versão. */
const boldWeight = (id: TextFontId) => (id === 'redonda' ? 600 : 700)

/** Tem negrito desenhado (e não engrossado pelo navegador). */
export const hasBold = (id: TextFontId): boolean => id === 'inter' || FILES[id].bold !== undefined

export interface TextFace {
  font: TextFontId
  bold?: boolean
  italic?: boolean
}

interface FontRegistry {
  add(face: FontFace): unknown
}

function fileOf({ font, bold = false, italic = false }: TextFace): { url: string; weight: string; style: 'normal' | 'italic' } {
  const files = FILES[font]
  const style = italic && files.italic ? 'italic' : 'normal'
  if (font === 'inter') return { url: (style === 'italic' ? files.italic : undefined) ?? files.regular, weight: '100 900', style }
  const heavy = bold && files.bold !== undefined
  const url = (style === 'italic' ? (heavy ? files.boldItalic : files.italic) : heavy ? files.bold : undefined) ?? files.regular
  return { url, weight: String(heavy ? boldWeight(font) : 400), style }
}

/** Só a fonte: o arquivo do vídeo e das marcas, no peso dela (`TextFont.weight`). */
const faceOf = (face: TextFontId | TextFace): TextFace => (typeof face === 'string' ? { font: face, bold: (fontOf(face).weight ?? 0) > 400 } : face)

/**
 * Registra e carrega cada arquivo uma vez por lugar (página ou Worker). Sem suporte a fontes (alguns Safari no
 * Worker), o texto sai na reserva da lista (`family`), sem erro.
 */
export function textFontLoader(registry: FontRegistry | undefined) {
  const loading = new Map<string, Promise<void>>()
  return (face: TextFontId | TextFace = 'inter'): Promise<void> => {
    const wanted = faceOf(face)
    const { url, weight, style } = fileOf(wanted)
    const cached = loading.get(url)
    if (cached) return cached
    const task = (async () => {
      if (typeof FontFace === 'undefined' || !registry) return
      try {
        registry.add(await new FontFace(fontOf(wanted.font).face, `url(${url})`, { weight, style }).load())
      } catch (error) {
        if (import.meta.env.DEV) console.error(error) // sem a fonte, o texto sai na reserva
      }
    })()
    loading.set(url, task)
    return task
  }
}
