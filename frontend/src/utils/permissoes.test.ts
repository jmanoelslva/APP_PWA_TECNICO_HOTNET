import { describe, expect, it } from 'vitest'
import type { EstadoPermissoes } from '../api/client'
import { efetivo, filtrarTecnicos, quandoCurto } from './permissoes'

const estado: EstadoPermissoes = {
  todos: { coletor: false, auditoria: false },
  historico: [],
  usuarios: [
    { usuario: 'chefe', nome: 'Chefe', admin: true, nunca_entrou: false, coletor: false, auditoria: false },
    { usuario: 'joao', nome: 'João Campo', admin: false, nunca_entrou: false, coletor: true, auditoria: false },
    { usuario: 'maria', nome: null, admin: false, nunca_entrou: true, coletor: false, auditoria: false },
  ],
}

describe('permissoes', () => {
  it('admin e "para todos" valem como ligado', () => {
    expect(efetivo(estado, estado.usuarios[0], 'auditoria')).toBe(true)
    expect(efetivo(estado, estado.usuarios[2], 'coletor')).toBe(false)
    expect(efetivo({ ...estado, todos: { coletor: true, auditoria: false } }, estado.usuarios[2], 'coletor')).toBe(true)
  })

  it('filtra por busca e por acesso', () => {
    expect(filtrarTecnicos(estado, 'joão', 'todos').map((t) => t.usuario)).toEqual(['joao'])
    expect(filtrarTecnicos(estado, '', 'sem').map((t) => t.usuario)).toEqual(['maria'])
    expect(filtrarTecnicos(estado, '', 'com').map((t) => t.usuario)).toEqual(['chefe', 'joao'])
  })

  it('data curta', () => {
    const hoje = new Date(2026, 10, 29, 20, 0)
    expect(quandoCurto('2026-11-29 17:42:10', hoje)).toEqual({ dia: 'Hoje', hora: '17:42' })
    expect(quandoCurto('2026-11-28 09:05:00', hoje)).toEqual({ dia: 'Ontem', hora: '09:05' })
    expect(quandoCurto('2026-11-02 08:00:00', hoje)).toEqual({ dia: '02/11', hora: '08:00' })
  })
})
