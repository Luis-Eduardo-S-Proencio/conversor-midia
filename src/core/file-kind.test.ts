import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EXCEL_KINDS, WORD_KINDS, acceptOf, detectFileKind, kindFromBytes, kindList } from './file-kind'

const bytes = (...values: Array<number | string>) => new Uint8Array(values.flatMap((value) => (typeof value === 'number' ? [value] : Array.from(value, (char) => char.charCodeAt(0)))))

describe('o que um arquivo é, pelo conteúdo', () => {
  it.each([
    ['pdf', bytes('%PDF-1.7\n')],
    ['legacy-office', bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1)],
    ['wav', bytes('RIFF', 0, 0, 0, 0, 'WAVEfmt ')],
    ['avi', bytes('RIFF', 0, 0, 0, 0, 'AVI LIST')],
    ['ogg', bytes('OggS', 0)],
    ['flac', bytes('fLaC', 0)],
    ['m4a', bytes(0, 0, 0, 32, 'ftypM4A ')],
    ['mp3', bytes('ID3', 4, 0)],
    ['mp3', bytes(0xff, 0xfb, 0x90, 0)],
    ['aac', bytes(0xff, 0xf1, 0x50, 0x80)],
    ['vtt', bytes('WEBVTT\n')],
    ['srt', bytes('1\r\n00:00:01,000 --> 00:00:02,000\r\nOi')],
    // O "Unicode" do Bloco de Notas: a marca dele (FF FE) começa como um quadro de MP3.
    ['srt', bytes(0xff, 0xfe, ...Array.from('1\r\n00:00:01,000 --> 00:00:02,000\r\nOi').flatMap((char) => [char, 0]))],
    ['srt', bytes(0xfe, 0xff, ...Array.from('1\r\n00:00:01,000 --> 00:00:02,000\r\nOi').flatMap((char) => [0, char]))],
    ['vtt', bytes(0xff, 0xfe, ...Array.from('WEBVTT\n').flatMap((char) => [char, 0]))],
    ['unknown', bytes('texto comum')],
    ['unknown', bytes()],
  ] as const)('%s', (kind, data) => {
    expect(kindFromBytes(data)).toBe(kind)
  })

  it('Office e ZIP comum, pelos nomes guardados no fim do arquivo', async () => {
    const zip = (name: string) => new Blob([bytes('PK', 3, 4), new Uint8Array(8192), bytes(name)])
    expect(await detectFileKind(zip('word/document.xml'))).toBe('docx')
    expect(await detectFileKind(zip('xl/workbook.xml'))).toBe('xlsx')
    expect(await detectFileKind(zip('xl/workbook.bin'))).toBe('xlsb')
    expect(await detectFileKind(zip('ppt/presentation.xml'))).toBe('pptx')
    expect(await detectFileKind(zip('foto.jpg'))).toBe('zip')
  })

  it('Word, Excel e PowerPoint de 97 a 2003, e o documento com senha', async () => {
    const fixture = (name: string) => new Blob([readFileSync(new URL(`../../tests/fixtures/documents/${name}`, import.meta.url))])
    expect(await detectFileKind(fixture('relatorio.doc'))).toBe('doc')
    expect(await detectFileKind(fixture('vendas.xls'))).toBe('xls')
    expect(await detectFileKind(fixture('slides.ppt'))).toBe('ppt')
    // Um arquivo composto que não é de nenhum dos três.
    expect(await detectFileKind(new Blob([bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)]))).toBe('legacy-office')
  })

  it('a extensão não engana: um executável com nome de PDF continua desconhecido', async () => {
    expect(await detectFileKind(new File([bytes('MZ', 0x90, 0)], 'boleto.pdf', { type: 'application/pdf' }))).toBe('unknown')
  })

  it('textos para a pessoa e para o seletor', () => {
    expect(kindList(['jpeg', 'png', 'webp'])).toBe('JPG, PNG ou WEBP')
    expect(kindList(['pdf'])).toBe('PDF')
    expect(kindList(WORD_KINDS)).toBe('DOC ou DOCX')
    expect(acceptOf(EXCEL_KINDS)).toContain('.xls,application/vnd.ms-excel,.xlsx,')
    expect(acceptOf(['pdf', 'legacy-office', 'zip'])).toBe('application/pdf,.pdf,.zip,application/zip')
  })
})
