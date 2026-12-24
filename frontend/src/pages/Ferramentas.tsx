import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { IconType } from 'react-icons'
import { LuActivity, LuCalculator, LuChevronRight, LuCopy, LuExternalLink, LuFileSearch, LuGauge, LuGlobe, LuHammer, LuHardDriveDownload, LuNetwork, LuPlug, LuRadar, LuScrollText, LuShieldCheck, LuTimer, LuZap } from 'react-icons/lu'
import { acessoAuditoria, ApiError, consultarMeuIp, type MeuIpResponse } from '../api/client'
import { usePermissao } from '../auth/usePermissao'
import { useSessao } from '../auth/useSessao'
import CabecalhoTela from '../components/CabecalhoTela'
import { useCopiar } from '../hooks/useCopiar'
import { CORES } from '../utils/cores'
import { AMOSTRAS, medirConexao, resumirConexao, type ResultadoConexao } from '../utils/testeConexao'
import { buscarIpsPublicos } from '../utils/ipPublico'
import './Ferramentas.css'

interface Ferramenta {
  nome: string
  descricao: string
  url: string
  Icone: IconType
}

const FERRAMENTAS: Ferramenta[] = [
  {
    nome: 'SIMET (NIC.br)',
    descricao: 'top.nic.br · qualidade da conexão',
    url: 'https://top.nic.br/connection/',
    Icone: LuRadar,
  },
  { nome: 'Speedtest', descricao: 'speedtest.net · velocidade Ookla', url: 'https://www.speedtest.net/', Icone: LuGauge },
  { nome: 'Fast.com', descricao: 'Velocidade pela Netflix', url: 'https://fast.com/', Icone: LuZap },
  { nome: 'ISP Focus (IPv6)', descricao: 'tcp6.ispfocus.net.br', url: 'https://tcp6.ispfocus.net.br/', Icone: LuNetwork },
  { nome: 'ISP Focus (IPv4)', descricao: 'tcp4.ispfocus.net.br', url: 'https://tcp4.ispfocus.net.br/', Icone: LuNetwork },
  {
    nome: 'Teste de Bufferbloat',
    descricao: 'waveform.com · latência sob carga',
    url: 'https://www.waveform.com/tools/bufferbloat',
    Icone: LuActivity,
  },
  {
    nome: 'Verificador de porta aberta',
    descricao: 'yougetsignal.com · DVR e câmeras',
    url: 'https://www.yougetsignal.com/tools/open-ports/',
    Icone: LuPlug,
  },
]

interface IpDaRede {
  versao: 'IPv4' | 'IPv6' | 'IP'
  ip: string
  // null: o IP é conhecido, mas a consulta de localização falhou.
  dados: MeuIpResponse | null
}

export default function Ferramentas() {
  // Auditoria e Permissões só para quem tem acesso (tela Permissões / ADMIN_USUARIOS).
  const [podeAuditoria, setPodeAuditoria] = useState(false)
  const admin = useSessao().tecnico?.admin === true
  const { pode } = usePermissao()
  useEffect(() => {
    acessoAuditoria()
      .then((r) => setPodeAuditoria(r.permitido))
      .catch(() => setPodeAuditoria(false))
  }, [])

  return (
    <div className="ferramentas-tela tela-entrada">
      <CabecalhoTela
        icone={LuHammer}
        cor={CORES.ferramentas}
        titulo="Ferramentas"
      />

      <h2 className="ferramentas-grupo">Campo</h2>
      <ul className="ferramentas-lista">
        <ItemInterno para="/ferramentas/potencia" Icone={LuCalculator} nome="Potência óptica" descricao="Sinal esperado, por cliente ou CTO" />
        {pode('firmwares') && (
          <ItemInterno para="/ferramentas/firmwares" Icone={LuHardDriveDownload} nome="Firmwares" descricao="Arquivos para atualizar ONU, roteador e OLT" />
        )}
      </ul>

      <h2 className="ferramentas-grupo">Testes de internet</h2>
      <MeuIp />
      <TesteConexao />
      <ul className="ferramentas-lista">
        {FERRAMENTAS.map((ferramenta) => (
          <li key={ferramenta.url}>
            <a href={ferramenta.url} target="_blank" rel="noreferrer" className="ferramentas-item">
              <span className="ferramentas-item-icone">
                <ferramenta.Icone size={22} />
              </span>
              <span className="ferramentas-item-texto">
                <strong>{ferramenta.nome}</strong>
                <span>{ferramenta.descricao}</span>
              </span>
              <LuExternalLink size={20} className="ferramentas-item-seta" />
            </a>
          </li>
        ))}
      </ul>

      {(podeAuditoria || admin) && (
        <>
          <h2 className="ferramentas-grupo">Administração</h2>
          <ul className="ferramentas-lista">
            {podeAuditoria && <ItemInterno para="/auditoria" Icone={LuFileSearch} nome="Auditoria" descricao="Quem fez cada ação no app, e quando" />}
            {admin && <ItemInterno para="/log-controllr" Icone={LuScrollText} nome="Log do Controllr" descricao="Quem fez cada ação no Controllr, e quando" />}
            {admin && <ItemInterno para="/permissoes" Icone={LuShieldCheck} nome="Permissões" descricao="O que cada técnico vê e pode fazer no app" />}
          </ul>
        </>
      )}
    </div>
  )
}

function ItemInterno({ para, Icone, nome, descricao }: { para: string; Icone: IconType; nome: string; descricao: string }) {
  return (
    <li>
      <Link to={para} className="ferramentas-item" viewTransition>
        <span className="ferramentas-item-icone">
          <Icone size={22} />
        </span>
        <span className="ferramentas-item-texto">
          <strong>{nome}</strong>
          <span>{descricao}</span>
        </span>
        <LuChevronRight size={20} className="ferramentas-item-seta" />
      </Link>
    </li>
  )
}

function MeuIp() {
  const [ips, setIps] = useState<IpDaRede[] | null>(null)
  const [consultando, setConsultando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function consultar() {
    setConsultando(true)
    setErro(null)
    setIps(null)
    try {
      const { ipv4, ipv6 } = await buscarIpsPublicos()
      if (!ipv4 && !ipv6) {
        // O navegador não descobriu: vale o IP que chegou ao servidor.
        const dados = await consultarMeuIp()
        setIps([{ versao: 'IP', ip: dados.ip, dados }])
        return
      }
      const achados = [
        { versao: 'IPv4' as const, ip: ipv4 },
        { versao: 'IPv6' as const, ip: ipv6 },
      ].filter((i): i is { versao: 'IPv4' | 'IPv6'; ip: string } => i.ip != null)
      setIps(await Promise.all(achados.map(async (i) => ({ ...i, dados: await consultarMeuIp(i.ip).catch(() => null) }))))
    } catch (excecao) {
      setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível consultar o IP.')
    } finally {
      setConsultando(false)
    }
  }

  const ausente = ips?.length === 1 && ips[0].versao !== 'IP' ? (ips[0].versao === 'IPv4' ? 'IPv6' : 'IPv4') : null
  return (
    <div className="ferramentas-cartao">
      <div className="ferramentas-cartao-topo">
        <span className="ferramentas-item-icone">
          <LuGlobe size={22} />
        </span>
        <span className="ferramentas-item-texto">
          <strong>Meu IP</strong>
          <span>IP público e provedor da rede</span>
        </span>
        <button type="button" className="botao botao-secundario botao-pequeno" onClick={consultar} disabled={consultando} aria-busy={consultando}>
          {consultando ? 'Consultando…' : 'Consultar'}
        </button>
      </div>
      <div aria-live="polite">
        {erro && <p className="ferramentas-erro">{erro}</p>}
        {ips?.map((i) => <ResultadoIp key={i.versao} {...i} />)}
        {ausente && <p className="ferramentas-nota">{ausente} não detectado nesta rede.</p>}
      </div>
    </div>
  )
}

function ResultadoIp({ versao, ip, dados }: IpDaRede) {
  const copiar = useCopiar()
  const { location, as_info: asInfo, isp } = dados ?? {}
  const detalhes = [
    ['Estado', location?.region],
    ['País', location?.country],
    ['CEP', location?.postalCode],
    ['Fuso horário', location?.timezone && `UTC${location.timezone}`],
    ['Rede (ASN)', asInfo?.name && `${asInfo.name}${asInfo.asn ? ` (AS${asInfo.asn})` : ''}`],
  ].filter(([, valor]) => valor)
  return (
    <div className="ferramentas-ip">
      <div className="ferramentas-ip-linha">
        <span className="ferramentas-ip-texto">
          <span>{versao}</span>
          <strong>{ip}</strong>
          <span>{dados ? [isp ?? asInfo?.name, location?.city].filter(Boolean).join(' · ') : 'Provedor e cidade não consultados: o serviço não respondeu.'}</span>
        </span>
        <button type="button" className="botao-icone botao-icone-fantasma" onClick={() => copiar(ip, versao)} aria-label={`Copiar ${versao}`}>
          <LuCopy size={20} />
        </button>
      </div>
      {detalhes.length > 0 && (
        <details>
          <summary>Ver detalhes</summary>
          <dl>
            {detalhes.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt>{rotulo}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  )
}

function TesteConexao() {
  const [feitas, setFeitas] = useState<number | null>(null)
  const [resultado, setResultado] = useState<ResultadoConexao | null>(null)
  const controle = useRef<AbortController | null>(null)
  useEffect(() => () => controle.current?.abort(), [])

  async function testar() {
    const atual = new AbortController()
    controle.current = atual
    setResultado(null)
    setFeitas(0)
    const amostras = await medirConexao(atual.signal, setFeitas)
    if (atual.signal.aborted) return
    setResultado(resumirConexao(amostras))
    setFeitas(null)
  }

  return (
    <div className="ferramentas-cartao">
      <div className="ferramentas-cartao-topo">
        <span className="ferramentas-item-icone">
          <LuTimer size={22} />
        </span>
        <span className="ferramentas-item-texto">
          <strong>Teste de conexão</strong>
          <span>Deste aparelho até o servidor do app</span>
        </span>
        <button type="button" className="botao botao-secundario botao-pequeno" onClick={testar} disabled={feitas != null} aria-busy={feitas != null}>
          {feitas != null ? `${feitas} de ${AMOSTRAS}` : 'Testar'}
        </button>
      </div>
      <div aria-live="polite">
        {resultado && (
          <div className={`ferramentas-conexao ferramentas-conexao-${resultado.nivel}`}>
            <strong>{resultado.titulo}</strong>
            <dl>
              <div>
                <dt>Resposta</dt>
                <dd>{resultado.mediana == null ? '—' : `${resultado.mediana} ms`}</dd>
              </div>
              <div>
                <dt>Variação</dt>
                <dd>{resultado.variacao == null ? '—' : `${resultado.variacao} ms`}</dd>
              </div>
              <div>
                <dt>Sem resposta</dt>
                <dd>
                  {resultado.semResposta} de {resultado.total}
                </dd>
              </div>
            </dl>
            <p>{resultado.orientacao}</p>
          </div>
        )}
      </div>
    </div>
  )
}
