import { describe, expect, it } from 'vitest'
import { emailProblem, phoneProblem, qrProblem, qrText, tooLongMessage, wifiPasswordProblem, type QrContent } from './qr'

const base: QrContent = { kind: 'link', text: '', ssid: '', password: '', security: 'WPA', name: '', phone: '', email: '', subject: '', company: '', level: 'M' }

describe('conteúdo do QR Code', () => {
  it('nunca corta o texto', () => {
    const text = 'a'.repeat(5000)
    expect(qrText({ ...base, kind: 'text', text })).toBe(text)
    expect(tooLongMessage({ ...base, kind: 'text', text })).toContain('ocupa 5.000 caracteres, e cabem até 2.331')
  })

  it('acentos contam em dobro na medida', () => {
    expect(tooLongMessage({ ...base, kind: 'text', text: 'ç'.repeat(1500), level: 'L' })).toMatch(/ocupa 3\.000 .* até 2\.953 .*Reduza o texto\.$/)
  })

  it('Wi-Fi: sem senha só quando a pessoa diz que a rede não tem', () => {
    const wifi = { ...base, kind: 'wifi' as const, ssid: 'Casa' }
    expect(qrProblem(wifi)).toBe('Informe a senha da rede ou escolha "Sem senha".')
    expect(qrProblem({ ...wifi, security: 'nopass' })).toBeNull()
    expect(qrProblem({ ...wifi, password: '1234567' })).toBe('Corrija a senha da rede.')
    expect(qrProblem({ ...wifi, password: '12345678' })).toBeNull()
    expect(wifiPasswordProblem({ security: 'WPA', password: 'a'.repeat(64) })).toBeNull()
    expect(wifiPasswordProblem({ security: 'WPA', password: 'z'.repeat(64) })).not.toBeNull()
    expect(qrProblem({ ...wifi, security: 'WEP', password: '12345' })).toBeNull()
  })

  it.each(['nome@exemplo.com', ' nome@exemplo.com.br '])('e-mail aceito: %s', (email) => expect(emailProblem({ email })).toBeNull())
  it.each(['nome', 'nome@', 'nome@exemplo', 'a b@c.com', 'nome@exemplo..com'])('e-mail recusado: %s', (email) => expect(emailProblem({ email })).not.toBeNull())

  it('telefone com letras ou curto demais diz o que há de errado', () => {
    expect(phoneProblem({ phone: '+55 (11) 99999-9999' })).toBeNull()
    expect(phoneProblem({ phone: 'abc' })).toContain('apenas números')
    expect(phoneProblem({ phone: '12' })).toContain('incompleto')
    expect(qrProblem({ ...base, kind: 'phone', phone: 'abc' })).toBe('Corrija o telefone.')
  })
})
