import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { IconType } from 'react-icons'
import { LuCable, LuChevronRight, LuUser, LuUsers, LuWifi } from 'react-icons/lu'
import CabecalhoTela from '../components/CabecalhoTela'
import CampoBusca from '../components/CampoBusca'
import EstadoVazio from '../components/EstadoVazio'
import LeitorCodigoBarras from '../components/LeitorCodigoBarras'
import Skeleton from '../components/Skeleton'
import { useBuscaUnica } from '../hooks/useBuscaUnica'
import { lerRecentes, limparRecentes, type ClienteRecente } from '../utils/buscaUnica'
import { CORES } from '../utils/cores'
import { detalheCliente, detalheConexao, detalheOnu, nomeDoResultado } from '../utils/linhasBusca'
import './Home.css'
import './BuscaCliente.css'

interface Linha {
  chave: string
  para: string
  titulo: string
  detalhe?: string
}

function Grupo({ titulo, quantidade, icone: Icone, cor, linhas }: { titulo: string; quantidade?: string; icone: IconType; cor: string; linhas: Linha[] }) {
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

/** Busca completa (Enter no Início). Termo em ?busca=. */
export default function BuscaCliente() {
  const [params, setParams] = useSearchParams()
  const [busca, setBusca] = useState(params.get('busca') ?? '')
  const [aviso, setAviso] = useState<string | null>(null)
  const [lendoCodigo, setLendoCodigo] = useState(false)
  const [recentes, setRecentes] = useState<ClienteRecente[]>(lerRecentes)
  const { clientes, onus, conexoes, mais, total, buscando, buscado, erro } = useBuscaUnica(busca)

  // O termo fica no endereço: Voltar traz a mesma busca.
  useEffect(() => {
    if (buscado) setParams({ busca: buscado }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscado])

  function aoBuscar(evento: FormEvent) {
    evento.preventDefault()
    if (busca.trim().length < 2) {
      setAviso('Digite um nome, contrato, CPF/CNPJ, serial da ONU ou login PPPoE.')
      return
    }
    // A busca já roda sozinha; Enter só fecha o teclado.
    ;(document.activeElement as HTMLElement | null)?.blur()
  }

  const mensagem = erro ?? aviso

  return (
    <div className="busca-cliente-tela tela-entrada">
      <CabecalhoTela icone={LuUsers} cor={CORES.cliente} titulo="Buscar" />

      <form className="busca-cliente-form" onSubmit={aoBuscar} role="search">
        <CampoBusca
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value)
            setAviso(null)
          }}
          onLer={() => setLendoCodigo(true)}
        />
        {mensagem && (
          <p className="busca-cliente-erro" role="alert">
            {mensagem}
          </p>
        )}
        {!buscando && mais && (
          <p className="busca-cliente-mais" role="status">
            Mais de {clientes.length} clientes. Digite o sobrenome, o CPF ou o contrato.
          </p>
        )}
      </form>

      {buscando && (
        <ul className="busca-cliente-lista">
          {[0, 1].map((i) => (
            <li key={i} className="busca-cliente-carregando">
              <Skeleton width="60%" height={15} />
              <Skeleton width="40%" height={12} />
            </li>
          ))}
        </ul>
      )}

      {!buscando && !buscado && recentes.length > 0 && (
        <div className="busca-cliente-recentes">
          <button
            type="button"
            className="botao botao-fantasma botao-pequeno"
            onClick={() => {
              limparRecentes()
              setRecentes([])
            }}
          >
            Limpar
          </button>
          <Grupo
            titulo="Abertos por último"
            icone={LuUser}
            cor={CORES.cliente}
            linhas={recentes.map((c) => ({ chave: String(c.pk), para: `/clientes/${c.pk}`, titulo: c.nome }))}
          />
        </div>
      )}

      {!buscando && buscado && !erro && total === 0 && (
        <EstadoVazio icone={LuUsers} titulo="Nada encontrado" subtitulo="Confira os dados e tente novamente." />
      )}

      {!buscando && (
        <>
          <Grupo
            titulo="Clientes"
            quantidade={`${clientes.length}${mais ? '+' : ''}`}
            icone={LuUser}
            cor={CORES.cliente}
            linhas={clientes.map((r) => ({
              chave: String(r.client_pk),
              para: `/clientes/${r.client_pk}`,
              titulo: nomeDoResultado(r),
              detalhe: detalheCliente(r, true),
            }))}
          />
          <Grupo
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
          <Grupo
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
      )}

      {lendoCodigo && (
        <LeitorCodigoBarras
          onDetectado={(valor) => {
            setLendoCodigo(false)
            setBusca(valor.trim())
          }}
          onFechar={() => setLendoCodigo(false)}
        />
      )}
    </div>
  )
}
