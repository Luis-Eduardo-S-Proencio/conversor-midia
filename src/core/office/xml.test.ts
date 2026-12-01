import { describe, expect, it } from 'vitest'
import { at, child, childrenOf, find, flag, num, parseXml } from './xml'

describe('leitor de XML do Office', () => {
  it('elementos, atributos, texto e entidades, sem prefixo', () => {
    const doc = parseXml('<?xml version="1.0"?><w:doc xmlns:w="x"><w:p w:id="1" r:id="rId2"><w:t xml:space="preserve">A &amp; B &#233;</w:t><w:b/></w:p><!-- > --><w:p/></w:doc>')
    expect(doc.name).toBe('doc')
    expect(childrenOf(doc, 'p')).toHaveLength(2)
    expect(at(doc, 'p', 't')?.text).toBe('A & B é')
    expect(child(doc, 'p')?.attrs['r:id']).toBe('rId2')
    expect(find(doc, 'b')).toBeDefined()
    expect(flag(find(doc, 'b'))).toBe(true)
    expect(flag(parseXml('<b val="0"/>'))).toBe(false)
  })

  it('CDATA entra como texto', () => {
    expect(parseXml('<a><![CDATA[x < y & z]]></a>').text).toBe('x < y & z')
  })

  it('entidades externas e DTD não são resolvidas', () => {
    const doc = parseXml('<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>')
    expect(JSON.stringify(doc)).not.toContain('root:')
    expect(find({ name: '', attrs: {}, text: '', children: [doc] }, 'a')?.text ?? doc.text).not.toContain('passwd')
  })

  it('profundidade exagerada e XML cortado não travam', () => {
    expect(() => parseXml('<a>'.repeat(5000))).toThrow('profundo')
    expect(parseXml('<a><b>texto').name).toBe('a')
    expect(parseXml('').children).toEqual([])
    expect(parseXml('</a></a><b/>').name).toBe('b')
  })

  it('num: só número de verdade', () => {
    expect(num('12.5')).toBe(12.5)
    expect(num('')).toBeUndefined()
    expect(num('abc')).toBeUndefined()
    expect(num(undefined)).toBeUndefined()
  })
})
