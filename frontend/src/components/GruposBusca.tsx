import { Link } from 'react-router-dom'
import type { IconType } from 'react-icons'
import { LuCable, LuChevronRight, LuUser, LuWifi } from 'react-icons/lu'
import type { ResultadosBusca } from '../hooks/useBuscaUnica'
import { CORES } from '../utils/cores'
import { detalheCliente, detalheConexao, detalheOnu, nomeDoResultado } from '../utils/linhasBusca'
import './GruposBusca.css'

interface Linha {
  chave: string
  para: string
  titulo: string
  detalhe?: string
}

export function GrupoBusca({ titulo, quantidade, icone: Icone, cor, linhas }: { titulo: string; quantidade?: string; icone: IconType; cor: string; linhas: Linha[] }) {
  if (linhas.length === 0) return null
  return (
    <section className="busca-cliente-grupo">
      <h2>
        {titulo} {quantidade && <b>{quantidade}</b>}
      </h2>
      <ul className="busca-cliente-lista">
        {linhas.map((linha) => (
          <li key={linha.chave}>
            <Link to={linha.para} className="busca-cliente-link" viewTransition>
              <Icone size={20} style={{ color: cor }} aria-hidden="true" />
              <span className="item-duas-linhas">
                <strong>{linha.titulo}</strong>
                {linha.detalhe && <small>{linha.detalhe}</small>}
              </span>
              <LuChevronRight size={20} className="busca-cliente-seta" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Resultados da busca, iguais na lista do Início e na tela Buscar. */
export default function GruposBusca({ clientes, conexoes, onus, mais }: Pick<ResultadosBusca, 'clientes' | 'conexoes' | 'onus' | 'mais'>) {
  return (
    <>
      {mais && (
        <p className="busca-cliente-mais" role="status">
          Mais de {clientes.length} clientes. Digite o sobrenome, o CPF ou o contrato.
        </p>
      )}
      <GrupoBusca
        titulo="Clientes"
        quantidade={`${clientes.length}${mais ? '+' : ''}`}
        icone={LuUser}
        cor={CORES.cliente}
        linhas={clientes.map((r) => ({
          chave: String(r.client_pk),
          para: `/clientes/${r.client_pk}`,
          titulo: nomeDoResultado(r),
          detalhe: detalheCliente(r),
        }))}
      />
      <GrupoBusca
        titulo="Conexões PPPoE"
        quantidade={String(conexoes.length)}
        icone={LuWifi}
        cor={CORES.conexao}
        linhas={conexoes.map((cpe) => ({
          chave: String(cpe.pk),
          para: `/conexao?cpe_pk=${cpe.pk}`,
          titulo: cpe.username ?? `Conexão #${cpe.pk}`,
          detalhe: detalheConexao(cpe),
        }))}
      />
      <GrupoBusca
        titulo="ONU"
        quantidade={String(onus.length)}
        icone={LuCable}
        cor={CORES.onu}
        linhas={onus.map((onu) => ({
          chave: String(onu.pk),
          para: `/onu?serial=${encodeURIComponent(onu.sn ?? '')}`,
          titulo: onu.sn ?? `ONU #${onu.pk}`,
          detalhe: detalheOnu(onu),
        }))}
      />
    </>
  )
}
