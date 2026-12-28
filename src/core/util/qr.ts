/** O que vai escrito no QR Code e o que impede de gerar um que funcione. Funções puras: sem DOM e sem React. */

export type QrKind = 'link' | 'text' | 'wifi' | 'contact' | 'email' | 'phone' | 'whatsapp'
export type QrLevel = 'L' | 'M' | 'Q' | 'H'

export interface QrContent {
  kind: QrKind
  text: string
  ssid: string
  password: string
  security: 'WPA' | 'WEP' | 'nopass'
  name: string
  phone: string
  email: string
  subject: string
  company: string
  level: QrLevel
}

const escapeWifi = (text: string) => text.replace(/([\\;,:"])/g, '\\$1')
const escapeCard = (text: string) => text.replace(/([\\;,])/g, '\\$1')
const digits = (text: string) => text.replace(/\D/g, '')

/** O texto gravado no código; vazio quando ainda falta o principal. */
export function qrText(o: QrContent): string {
  switch (o.kind) {
    case 'link':
      return o.text.trim() === '' || /^[a-z][a-z0-9+.-]*:/i.test(o.text.trim()) ? o.text.trim() : `https://${o.text.trim()}`
    case 'wifi':
      return o.ssid.trim() === '' ? '' : `WIFI:T:${o.security};S:${escapeWifi(o.ssid)};${o.security === 'nopass' ? '' : `P:${escapeWifi(o.password)};`};`
    case 'contact':
      return o.name.trim() === '' ? '' : ['BEGIN:VCARD', 'VERSION:3.0', `N:${escapeCard(o.name)}`, `FN:${escapeCard(o.name)}`, ...(o.company ? [`ORG:${escapeCard(o.company)}`] : []), ...(o.phone ? [`TEL:${o.phone}`] : []), ...(o.email ? [`EMAIL:${o.email}`] : []), 'END:VCARD'].join('\n')
    case 'email':
      return o.email.trim() === '' ? '' : `mailto:${o.email.trim()}${o.subject ? `?subject=${encodeURIComponent(o.subject)}` : ''}`
    case 'phone':
      return digits(o.phone) === '' ? '' : `tel:${o.phone.trim().startsWith('+') ? '+' : ''}${digits(o.phone)}`
    case 'whatsapp':
      return digits(o.phone) === '' ? '' : `https://wa.me/${digits(o.phone)}${o.text ? `?text=${encodeURIComponent(o.text)}` : ''}`
    default:
      return o.text
  }
}

/** Quantos bytes cabem no maior QR Code (versão 40), por resistência a danos. Só números, cabe mais. */
export const QR_CAPACITY: Record<QrLevel, number> = { L: 2953, M: 2331, Q: 1663, H: 1273 }
/** Nem só com números caberia: não vale a pena tentar montar. */
export const QR_MOST_DIGITS = 7089

const count = new Intl.NumberFormat('pt-BR')
const bytesOf = (text: string) => new TextEncoder().encode(text).length

/** Grande demais: o tamanho de agora e o limite. O texto nunca é cortado (até 27/12/2026, era, em 1.500 letras, sem aviso). */
export function tooLongMessage(o: QrContent): string {
  const lower = o.level === 'L' ? '' : ' ou diminua a resistência a danos'
  return `O conteúdo ocupa ${count.format(bytesOf(qrText(o)))} caracteres, e cabem até ${count.format(QR_CAPACITY[o.level])} (letras com acento contam como 2). Reduza o texto${lower}.`
}

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/

/** O que está errado no telefone digitado (nada enquanto está vazio). */
export function phoneProblem({ phone }: Pick<QrContent, 'phone'>): string | null {
  const text = phone.trim()
  if (text === '') return null
  if (!/^\+?[\d\s().-]+$/.test(text)) return 'Use apenas números, espaços e os sinais + ( ) -.'
  return digits(text).length < 3 ? 'O número está incompleto.' : null
}

export function emailProblem({ email }: Pick<QrContent, 'email'>): string | null {
  return email.trim() === '' || EMAIL.test(email.trim()) ? null : 'Informe um e-mail completo, como nome@exemplo.com.'
}

export function wifiPasswordProblem({ security, password }: Pick<QrContent, 'security' | 'password'>): string | null {
  if (security !== 'WPA' || password === '') return null
  // 64 letras, só quando é a chave já em hexadecimal.
  const valid = (password.length >= 8 && password.length <= 63) || /^[\da-f]{64}$/i.test(password)
  return valid ? null : 'A senha de uma rede WPA tem de 8 a 63 caracteres.'
}

/** Por que ainda não dá para gerar um código que funcione; `null` quando dá. O tamanho é conferido ao montar o código. */
export function qrProblem(o: QrContent): string | null {
  const phone = o.kind === 'phone' || o.kind === 'whatsapp' || o.kind === 'contact' ? phoneProblem(o) : null
  const email = o.kind === 'email' || o.kind === 'contact' ? emailProblem(o) : null
  if (phone) return 'Corrija o telefone.'
  if (email) return 'Corrija o e-mail.'
  if (qrText(o) === '') return 'Preencha o conteúdo.'
  if (o.kind !== 'wifi' || o.security === 'nopass') return null
  if (o.password === '') return 'Informe a senha da rede ou escolha "Sem senha".'
  return wifiPasswordProblem(o) ? 'Corrija a senha da rede.' : null
}
