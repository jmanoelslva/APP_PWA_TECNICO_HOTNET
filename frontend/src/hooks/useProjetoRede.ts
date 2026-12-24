import { useEffect, useSyncExternalStore } from 'react'
import { ApiError, buscarProjetoRede, type ItemProjetoDto } from '../api/client'

export interface ProjetoRede {
  situacao: 'carregando' | 'pronto' | 'ausente' | 'erro'
  itens: ItemProjetoDto[]
  atualizadoEm: string | null
}

// Um download para todas as telas; relê depois de 10 min para pegar o KMZ novo.
const VALIDADE_MS = 10 * 60 * 1000
let atual: ProjetoRede = { situacao: 'carregando', itens: [], atualizadoEm: null }
let lidoEm = 0
let emCurso: Promise<void> | null = null
const ouvintes = new Set<() => void>()

function publicar(novo: ProjetoRede) {
  atual = novo
  ouvintes.forEach((avisar) => avisar())
}

export function carregarProjetoRede(forcar = false): Promise<void> {
  if (emCurso) return forcar ? emCurso.then(() => carregarProjetoRede(true)) : emCurso
  if (!forcar && atual.situacao === 'pronto' && Date.now() - lidoEm < VALIDADE_MS) return Promise.resolve()
  emCurso = buscarProjetoRede()
    .then((resposta) => {
      lidoEm = Date.now()
      const atualizadoEm = resposta.atualizado_em ?? null
      // Mesmo arquivo: mantém a referência, para o mapa não redesenhar.
      if (atual.situacao === 'pronto' && atualizadoEm && atualizadoEm === atual.atualizadoEm) return
      publicar({ situacao: 'pronto', itens: resposta.results, atualizadoEm })
    })
    .catch((erro) => {
      // 404 = servidor sem KMZ. Falha ao reler não apaga o que já está na tela.
      if (erro instanceof ApiError && erro.status === 404) publicar({ situacao: 'ausente', itens: [], atualizadoEm: null })
      else if (atual.situacao !== 'pronto') publicar({ situacao: 'erro', itens: [], atualizadoEm: null })
    })
    .finally(() => {
      emCurso = null
    })
  return emCurso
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
