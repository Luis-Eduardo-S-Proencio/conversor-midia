import { Barcode, FileArchive, FileSearch, Info, KeyRound, PackageOpen, QrCode, Ruler, Tags } from 'lucide-react'
import type { ToolEntry } from './types'

export const UTILITY_TOOLS: readonly ToolEntry[] = [
  { id: 'util-qr', title: 'Gerador de QR Code', description: 'Link, Wi-Fi, texto e contato', icon: QrCode, media: 'utility', to: '/utilitarios/qr-code', keywords: 'qrcode qr code gerar criar link wifi contato' },
  { id: 'util-barcode', title: 'Código de barras', description: 'EAN, Code 128 e Code 39', icon: Barcode, media: 'utility', to: '/utilitarios/codigo-de-barras', keywords: 'gerador gerar ean13 ean8 code128 code39 upc barras produto etiqueta' },
  { id: 'util-password', title: 'Gerador de senhas', description: 'Fortes e aleatórias', icon: KeyRound, media: 'utility', to: '/utilitarios/senhas', keywords: 'senha forte segura aleatoria password gerar frase' },
  { id: 'util-units', title: 'Conversor de unidades', description: 'Medidas, peso, dados e mais', icon: Ruler, media: 'utility', to: '/utilitarios/unidades', keywords: 'converter metros pes polegadas quilos libras celsius fahrenheit litros gigabytes velocidade' },
  { id: 'util-file-info', title: 'Informações do arquivo', description: 'Tipo real, tamanho e hash', icon: FileSearch, media: 'utility', to: '/utilitarios/informacoes', keywords: 'visualizar propriedades metadados detalhes tipo hash sha256 md5 checksum' },
  {
    id: 'util-zip',
    title: 'Compactar e extrair ZIP',
    description: 'Junte arquivos ou abra um ZIP',
    icon: FileArchive,
    media: 'utility',
    to: '/utilitarios/compactar',
    keywords: 'compactar em zip zipar criar zip juntar arquivos pasta comprimir',
    features: [{ id: 'util-unzip', title: 'Extrair ZIP', description: 'Abra e baixe o conteúdo', query: 'modo=extrair', icon: PackageOpen, keywords: 'descompactar abrir zip deszipar unzip' }],
  },
  {
    id: 'util-metadata',
    title: 'Metadados',
    description: 'Veja e remova dados escondidos',
    icon: Info,
    media: 'utility',
    to: '/utilitarios/metadados',
    keywords: 'metadados remover apagar limpar privacidade informacoes escondidas',
    features: [
      { id: 'image-metadata', title: 'Metadados da foto', description: 'Veja e remova EXIF e GPS', query: 'tipo=imagem', icon: Info, receives: 'image', alsoIn: ['image'], keywords: 'exif gps localizacao data camera remover apagar metadados privacidade informacoes foto' },
      { id: 'pdf-metadata', title: 'Metadados do PDF', description: 'Veja e remova autor e datas', query: 'tipo=pdf', icon: Tags, receives: 'document', alsoIn: ['document'], single: true, keywords: 'remover metadados autor titulo data informacoes privacidade limpar pdf' },
    ],
  },
]
