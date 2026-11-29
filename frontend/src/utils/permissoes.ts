import type { AcessoPermissao, EstadoPermissoes, TecnicoPermissao } from '../api/client'

export const NOME_ACESSO: Record<AcessoPermissao, string> = { coletor: 'Coletor de OLTs', auditoria: 'Auditoria' }
export const NOME_CURTO: Record<AcessoPermissao, string> = { coletor: 'Coletor', auditoria: 'Auditoria' }

export type FiltroPermissao = 'todos' | 'com' | 'sem'

/** Acesso que vale de fato: admin e "para todos" ligam tudo. */
export function efetivo(estado: EstadoPermissoes, t: TecnicoPermissao, acesso: AcessoPermissao): boolean {
  return t.admin || estado.todos[acesso] || t[acesso]
}

export function filtrarTecnicos(estado: EstadoPermissoes, busca: string, filtro: FiltroPermissao): TecnicoPermissao[] {
  const q = busca.trim().toLowerCase()
  return estado.usuarios.filter((t) => {
    if (q && !t.usuario.includes(q) && !(t.nome ?? '').toLowerCase().includes(q)) return false
    const tem = efetivo(estado, t, 'coletor') || efetivo(estado, t, 'auditoria')
    if (filtro === 'com') return tem
    if (filtro === 'sem') return !tem
    return true
  })
}

/** "2026-11-29 17:42:00" → { dia: "Hoje" | "Ontem" | "27/11", hora: "17:42" }. */
export function quandoCurto(quando: string, hoje: Date = new Date()): { dia: string; hora: string } {
  const [data = '', hora = ''] = quando.split(' ')
  const [ano, mes, dia] = data.split('-').map(Number)
  const alvo = new Date(ano, mes - 1, dia)
  const zero = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  const dias = Math.round((zero.getTime() - alvo.getTime()) / 86_400_000)
  const rotulo = dias === 0 ? 'Hoje' : dias === 1 ? 'Ontem' : `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`
  return { dia: rotulo, hora: hora.slice(0, 5) }
}

export const USUARIO_VALIDO = /^[a-z0-9._@-]{2,64}$/
