import { describe, expect, it } from 'vitest'
import { hasDigitalSignature } from './digital-signature'

const pdf = (content: string) => new Blob([`%PDF-1.7\n${content}\n%%EOF`])

describe('hasDigitalSignature', () => {
  it('reconhece a assinatura digital, com ou sem espaço antes da lista', async () => {
    expect(await hasDigitalSignature(pdf('<< /Type /Sig /ByteRange [0 840 960 240] /Contents <00> >>'))).toBe(true)
    expect(await hasDigitalSignature(pdf('<</Type/Sig/ByteRange[ 0 840 960 240]/Contents<00>>>'))).toBe(true)
  })

  it('PDF comum, com imagem de assinatura ou campo ainda não assinado, não tem', async () => {
    expect(await hasDigitalSignature(pdf('<< /Type /XObject /Subtype /Image >>'))).toBe(false)
    expect(await hasDigitalSignature(pdf('<< /FT /Sig /T (assinatura) >>'))).toBe(false)
    expect(await hasDigitalSignature(new Blob([]))).toBe(false)
  })

  it('acha a marca na emenda entre dois pedaços da leitura', async () => {
    for (let shift = 0; shift < 24; shift += 1) expect(await hasDigitalSignature(pdf(`${' '.repeat(80 + shift)}/ByteRange [0 1 2 3]${' '.repeat(200)}`), 100), String(shift)).toBe(true)
  })
})
