import { useEffect, useSyncExternalStore } from 'react'
import { ApiError, buscarProjetoRede, type ItemProjetoDto } from '../api/client'
import { apagarCopiaRede, copiaDoProjeto, guardarProjeto } from '../utils/copiaRede'

export interface ProjetoRede {
  situacao: 'carregando' | 'pronto' | 'ausente' | 'erro'
  itens: ItemProjetoDto[]
  atualizadoEm: string | null
  // Servidor fora de alcance: instante da cópia do aparelho que está na tela.
  copiaDe: number | null
}

// Um download para todas as telas; relê depois de 10 min para pegar o KMZ novo.
const VALIDADE_MS = 10 * 60 * 1000
let atual: ProjetoRede = { situacao: 'carregando', itens: [], atualizadoEm: null, copiaDe: null }
let lidoEm = 0
// Muda ao sair: resposta pedida antes disso é descartada.
let sessao = 0
let emCurso: Promise<void> | null = null
const ouvintes = new Set<() => void>()

function publicar(novo: ProjetoRede) {
  atual = novo
  ouvintes.forEach((avisar) => avisar())
}

export function carregarProjetoRede(forcar = false): Promise<void> {
  if (emCurso) return forcar ? emCurso.then(() => carregarProjetoRede(true)) : emCurso
  if (!forcar && atual.situacao === 'pronto' && Date.now() - lidoEm < VALIDADE_MS) return Promise.resolve()
  // A cópia aparece na hora; a resposta do servidor a substitui.
  const copia = atual.situacao === 'pronto' ? null : copiaDoProjeto()
  if (copia) publicar({ situacao: 'pronto', itens: copia.dados.results, atualizadoEm: copia.dados.atualizado_em ?? null, copiaDe: null })
  const minhaSessao = sessao
  emCurso = buscarProjetoRede()
    .then((resposta) => {
      if (minhaSessao !== sessao) return
      lidoEm = Date.now()
      guardarProjeto(resposta)
      const atualizadoEm = resposta.atualizado_em ?? null
      // Mesmo arquivo: mantém a referência, para o mapa não redesenhar.
      if (atual.situacao === 'pronto' && atualizadoEm && atualizadoEm === atual.atualizadoEm) {
        if (atual.copiaDe != null) publicar({ ...atual, copiaDe: null })
        return
      }
      publicar({ situacao: 'pronto', itens: resposta.results, atualizadoEm, copiaDe: null })
    })
    .catch((erro) => {
      if (minhaSessao !== sessao) return
      // 404 = servidor sem KMZ. Falha ao reler não apaga o que já está na tela.
      const vazio = { itens: [], atualizadoEm: null, copiaDe: null }
      if (erro instanceof ApiError && erro.status === 404) publicar({ situacao: 'ausente', ...vazio })
      else if (erro instanceof ApiError && erro.status === 403) {
        apagarCopiaRede()
        publicar({ situacao: 'erro', ...vazio })
      } else if (atual.situacao !== 'pronto') publicar({ situacao: 'erro', ...vazio })
      else if (lidoEm === 0) publicar({ ...atual, copiaDe: copiaDoProjeto()?.em ?? null })
    })
    .finally(() => {
      emCurso = null
    })
  return emCurso
}

/** Ao sair: nada do projeto fica na memória nem no aparelho. */
export function esquecerProjetoRede(): void {
  apagarCopiaRede()
  sessao += 1
  lidoEm = 0
  publicar({ situacao: 'carregando', itens: [], atualizadoEm: null, copiaDe: null })
}

function assinar(avisar: () => void) {
  ouvintes.add(avisar)
  return () => {
    ouvintes.delete(avisar)
  }
}

export function useProjetoRede(): ProjetoRede {
  useEffect(() => {
    void carregarProjetoRede()
  }, [])
  return useSyncExternalStore(assinar, () => atual)
}
