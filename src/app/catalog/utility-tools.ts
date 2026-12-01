import { Barcode, FileArchive, FileSearch, KeyRound, PackageOpen, QrCode, Ruler } from 'lucide-react'
import type { ToolEntry } from './types'

export const UTILITY_TOOLS: readonly ToolEntry[] = [
  { id: 'util-qr', title: 'Gerador de QR Code', description: 'Link, Wi-Fi, texto e contato', icon: QrCode, media: 'utility', group: 'generate', to: '/utilitarios/qr-code', keywords: 'qrcode qr code gerar criar link wifi contato' },
  { id: 'util-barcode', title: 'Código de barras', description: 'EAN, Code 128 e Code 39', icon: Barcode, media: 'utility', group: 'generate', to: '/utilitarios/codigo-de-barras', keywords: 'gerador gerar ean13 ean8 code128 code39 upc barras produto etiqueta' },
  { id: 'util-password', title: 'Gerador de senhas', description: 'Fortes e aleatórias', icon: KeyRound, media: 'utility', group: 'generate', to: '/utilitarios/senhas', keywords: 'senha forte segura aleatoria password gerar frase' },
  { id: 'util-units', title: 'Conversor de unidades', description: 'Medidas, peso, dados e mais', icon: Ruler, media: 'utility', group: 'view', to: '/utilitarios/unidades', keywords: 'converter metros pes polegadas quilos libras celsius fahrenheit litros gigabytes velocidade' },
  { id: 'util-file-info', title: 'Informações do arquivo', description: 'Tipo real, tamanho e hash', icon: FileSearch, media: 'utility', group: 'view', to: '/utilitarios/informacoes', keywords: 'visualizar propriedades metadados detalhes tipo hash sha256 md5 checksum' },
  { id: 'util-zip', title: 'Compactar em ZIP', description: 'Vários arquivos num ZIP', icon: FileArchive, media: 'utility', group: 'files', to: '/utilitarios/compactar', keywords: 'zipar criar zip juntar arquivos pasta comprimir' },
  { id: 'util-unzip', title: 'Extrair ZIP', description: 'Abra e baixe o conteúdo', icon: PackageOpen, media: 'utility', group: 'files', to: '/utilitarios/extrair', keywords: 'descompactar abrir zip deszipar unzip' },
]
