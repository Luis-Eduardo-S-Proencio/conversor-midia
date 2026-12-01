import { AppWindow, ArrowLeftRight, Columns2, Crop, Eraser, EyeOff, Frame, Globe, Info, LayoutDashboard, Maximize2, Minimize2, Palette, PencilRuler, RotateCw, Scaling, Share2, SlidersHorizontal, Sparkles, Stamp, Type } from 'lucide-react'
import type { ToolEntry } from './types'

export const IMAGE_TOOLS: readonly ToolEntry[] = [
  {
    id: 'image-edit',
    title: 'Editar imagem',
    description: 'Recorte, texto, filtros e mais',
    icon: PencilRuler,
    media: 'image',
    to: '/imagens/editar',
    keywords: 'editor de fotos editar foto filtro efeito desfoque desenhar forma seta',
    features: [
      { id: 'image-crop', title: 'Recortar imagem', description: 'Corte as bordas da foto', query: 'painel=recorte', icon: Crop, keywords: 'cortar recorte foto enquadrar quadrado' },
      { id: 'image-resize', title: 'Redimensionar imagem', description: 'Em porcentagem ou em pixels', query: 'painel=recorte', icon: Scaling, keywords: 'mudar tamanho medidas largura altura pixels porcentagem diminuir aumentar dimensoes foto' },
      { id: 'image-rotate-flip', title: 'Girar e espelhar', description: 'Acerte a orientação da foto', query: 'painel=recorte', icon: RotateCw, keywords: 'rotacionar virar espelhar horizontal vertical inverter foto' },
      { id: 'image-social', title: 'Para redes sociais', description: 'Medidas de post, story e capa', query: 'painel=recorte', icon: Share2, keywords: 'instagram facebook tiktok youtube linkedin whatsapp post story stories reels capa perfil tamanho dimensoes' },
      { id: 'image-adjust', title: 'Ajustar cores', description: 'Exposição, contraste, saturação', query: 'painel=ajustes', icon: SlidersHorizontal, keywords: 'brilho contraste saturacao temperatura preto e branco filtro clarear escurecer cor exposicao' },
      { id: 'image-text', title: 'Adicionar texto', description: 'Escreva sobre a foto', query: 'painel=texto', icon: Type, keywords: 'escrever legenda frase titulo na foto imagem meme' },
      { id: 'image-watermark', title: 'Marca d’água na imagem', description: 'Texto ou logo nas fotos', query: 'painel=texto', icon: Stamp, keywords: 'marca dagua marca de agua logo assinatura proteger foto' },
      { id: 'image-border', title: 'Bordas e cantos', description: 'Moldura e cantos redondos', query: 'painel=bordas', icon: Frame, keywords: 'arredondar cantos borda moldura contorno redondo circulo' },
      { id: 'image-hide', title: 'Ocultar partes', description: 'Pixelar, desfocar ou tapar', query: 'painel=privacidade', icon: EyeOff, keywords: 'pixelar censurar esconder rosto face placa borrar desfocar tampar informacao privacidade' },
    ],
  },
  { id: 'image-convert', title: 'Converter imagem', description: 'JPG, PNG, WEBP, PDF e mais', icon: ArrowLeftRight, media: 'image', to: '/imagens/converter', keywords: 'jpg para png png para jpg webp para jpg jpg para webp heic para jpg heic para png avif bmp tiff ico gif transformar mudar formato foto iphone' },
  { id: 'image-compress', title: 'Comprimir imagem', description: 'Arquivo menor, mesma aparência', icon: Minimize2, media: 'image', to: '/imagens/comprimir', keywords: 'diminuir reduzir tamanho peso da foto imagem mais leve kb mb' },
  { id: 'image-collage', title: 'Criar colagem', description: 'Junte várias fotos numa só', icon: LayoutDashboard, media: 'image', to: '/imagens/colagem', keywords: 'juntar fotos montagem mosaico grade', minFiles: 2 },
  { id: 'image-web', title: 'Otimizar para sites', description: 'Menor, em WEBP ou AVIF', icon: Globe, media: 'image', to: '/imagens/otimizar-web', keywords: 'imagem para site web seo avif webp leve blog loja' },
  { id: 'image-upscale', title: 'Ampliar imagem', description: 'Mais pixels, até 4 vezes', icon: Maximize2, media: 'image', to: '/imagens/ampliar', keywords: 'upscale aumentar resolucao melhorar qualidade foto maior' },
  { id: 'image-sharpen', title: 'Melhorar nitidez', description: 'Contornos mais definidos', icon: Sparkles, media: 'image', to: '/imagens/nitidez', keywords: 'nitidez foco desfocada embacada melhorar definicao realcar' },
  { id: 'image-background', title: 'Remover fundo', description: 'Fundo liso vira transparente', icon: Eraser, media: 'image', to: '/imagens/remover-fundo', keywords: 'tirar fundo apagar fundo transparente recortar objeto fundo branco png', single: true },
  { id: 'image-colors', title: 'Extrair cores', description: 'Paleta em HEX e RGB', icon: Palette, media: 'image', to: '/imagens/cores', keywords: 'paleta de cores hex rgb conta gotas identificar cor codigo', single: true },
  { id: 'image-favicon', title: 'Criar favicon', description: 'Ícones para site e app', icon: AppWindow, media: 'image', to: '/imagens/favicon', keywords: 'icone site ico favicon pwa apple touch', single: true },
  { id: 'image-metadata', title: 'Metadados da foto', description: 'Veja e remova EXIF e GPS', icon: Info, media: 'image', to: '/imagens/metadados', keywords: 'exif gps localizacao data camera remover apagar metadados privacidade informacoes foto' },
  { id: 'image-compare', title: 'Comparar imagens', description: 'Duas fotos lado a lado', icon: Columns2, media: 'image', to: '/imagens/comparar', keywords: 'diferenca entre duas imagens antes e depois comparador', minFiles: 2 },
]
