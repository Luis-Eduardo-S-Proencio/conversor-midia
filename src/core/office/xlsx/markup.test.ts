import { describe, expect, it } from 'vitest'
import { attribute, element, parseMarkup, setAttribute, writeMarkup } from './markup'
import { withAttribute, rawAttribute } from './workbook'

describe('XML sem perda', () => {
  it('volta igual ao que entrou: prefixos, comentários, entidades, CDATA e espaços', () => {
    const source = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- topo --><a:raiz xmlns:a="urn:a" a:x="1 &amp; 2"><b y=\'3\'/>  <c><![CDATA[<x>]]></c><!-- fim -->&lt;ok&gt;</a:raiz>'
    const document = parseMarkup(source)
    expect(parseMarkup(writeMarkup(document))).toEqual(document)
    expect(writeMarkup(document)).toContain('a:x="1 &amp; 2"')
    expect(writeMarkup(document)).toContain('&lt;ok&gt;')
  })

  it('muda um atributo e não mexe no resto', () => {
    const document = parseMarkup('<r><b x="1" z="3"/><c/></r>')
    const node = element(document.root, 'b')
    if (!node) throw new Error('sem b')
    setAttribute(node, 'x', '2')
    setAttribute(node, 'z', null)
    expect(attribute(node, 'x')).toBe('2')
    expect(writeMarkup(document)).toBe('<r><b x="2"/><c/></r>')
  })

  it('recusa o que está mal formado', () => {
    expect(() => parseMarkup('<a><b></a>')).toThrow()
    expect(() => parseMarkup('<a>')).toThrow()
  })

  it('lê e troca atributos direto no texto da linha', () => {
    expect(rawAttribute(' r="5" spans="1:3" x14ac:dyDescent="0.25"', 'spans')).toBe('1:3')
    // "r" não é o fim de outro nome.
    expect(rawAttribute(' customer="9" r="5"', 'r')).toBe('5')
    expect(withAttribute(' r="5" ht="30"', 'r', 4)).toBe(' r="4" ht="30"')
    expect(withAttribute(' r="5" ht="30"', 'ht', null)).toBe(' r="5"')
  })
})
