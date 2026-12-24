import { useMemo } from 'react'
import { LuX } from 'react-icons/lu'
import type { DpDto, ItemProjetoDto } from '../api/client'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { compararCtos, diferencasCtos, pontoDoItem, type Coordenada } from '../utils/projetoRede'

/** Admin: CTOs diferentes entre o projeto e o Controllr. Só mostra; corrigir é no KMZ ou no Controllr. */
export default function FolhaConferencia({
  itens,
  dps,
  onIr,
  onFechar,
}: {
  itens: ItemProjetoDto[]
  dps: DpDto[]
  onIr: (ponto: Coordenada) => void
  onFechar: () => void
}) {
  useFecharComVoltar(true, onFechar)
  const grupos = useMemo(() => {
    const { soNoProjeto, soNoControllr } = compararCtos(itens, dps)
    const doDp = (dp: DpDto): Coordenada | null => (dp.lat != null && dp.lng != null ? { lat: dp.lat, lng: dp.lng } : null)
    return [
      { titulo: 'Dados diferentes', linhas: diferencasCtos(itens, dps).map((d) => ({ nome: d.dp.name, textos: d.textos, ponto: doDp(d.dp) })) },
      { titulo: 'Só no projeto', linhas: soNoProjeto.map((i) => ({ nome: i.nome, textos: [], ponto: pontoDoItem(i) })) },
      { titulo: 'Só no Controllr', linhas: soNoControllr.map((dp) => ({ nome: dp.name, textos: dp.lat == null ? ['Sem posição'] : [], ponto: doDp(dp) })) },
    ].filter((g) => g.linhas.length > 0) as { titulo: string; linhas: { nome: string; textos: string[]; ponto: Coordenada | null }[] }[]
  }, [itens, dps])

  return (
    <div className="folha-fundo" onClick={onFechar}>
      <div
        className="folha folha-projeto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-conferencia-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folha-projeto-topo">
          <h2 id="folha-conferencia-titulo">Projeto e Controllr</h2>
          <button type="button" className="botao-icone botao-icone-fantasma" onClick={onFechar} aria-label="Fechar">
            <LuX size={20} />
          </button>
        </div>
        {grupos.length === 0 && <p className="folha-projeto-resumo">Sem diferenças em {dps.length} CTOs.</p>}
        {grupos.map((g) => (
          <div key={g.titulo}>
            <h3>
              {g.titulo}: {g.linhas.length}
            </h3>
            <ul className="folha-projeto-lista">
              {g.linhas.map((l, i) => (
                <li key={`${l.nome}-${i}`}>
                  <button type="button" disabled={!l.ponto} onClick={() => l.ponto && onIr(l.ponto)}>
                    <span className="item-duas-linhas">
                      <strong>{l.nome}</strong>
                      {l.textos.map((t) => (
                        <small key={t}>{t}</small>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}
