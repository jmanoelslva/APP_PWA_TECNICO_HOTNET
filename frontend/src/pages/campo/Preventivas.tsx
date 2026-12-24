import { useState } from 'react'
import { LuShieldCheck } from 'react-icons/lu'
import { Link } from 'react-router-dom'
import {
  agendarPreventiva,
  cancelarPreventiva,
  concluirPreventiva,
  listarPreventivas,
  tecnicosPreventiva,
  type PreventivaDto,
  type PreventivaSugerida,
} from '../../api/campo'
import { listarDps } from '../../api/client'
import { usePermissao } from '../../auth/usePermissao'
import CabecalhoTela from '../../components/CabecalhoTela'
import { Cartao, ConteudoItem, Folha, Ponto, textoDoErro } from '../../components/Campo'
import EstadoErro from '../../components/EstadoErro'
import EstadoVazio from '../../components/EstadoVazio'
import FiltroSegmentado from '../../components/FiltroSegmentado'
import PullToRefresh from '../../components/PullToRefresh'
import Skeleton from '../../components/Skeleton'
import { useToast } from '../../components/Toast/useToast'
import { useConsulta } from '../../hooks/useConsulta'
import { diaCurto, nomeCurto } from '../../utils/campoTexto'
import { corMaisProxima } from '../../utils/coresFibra'
import { CORES } from '../../utils/cores'
import { dataParaFormatoServidor } from '../../utils/formatacao'

type Situacao = 'sugeridas' | 'agendadas' | 'feitas'
const hoje = () => dataParaFormatoServidor(new Date()).slice(0, 10)

/** Manutenções sugeridas pelos registros do app, agendadas e feitas. */
export default function Preventivas() {
  const { pode } = usePermissao()
  const { toast } = useToast()
  const { dados, erro, recarregar } = useConsulta('', listarPreventivas, 'Não foi possível carregar as preventivas.')
  const { dados: dps } = useConsulta('', () => listarDps().then((r) => r.results), '')
  const [situacao, setSituacao] = useState<Situacao>('sugeridas')
  const [agendando, setAgendando] = useState<PreventivaSugerida | null>(null)
  const [aberta, setAberta] = useState<PreventivaDto | null>(null)
  const podeAgendar = pode('preventiva_agendar')

  const pkCto = (alvo: string) => Number(/^cto:(\d+)$/.exec(alvo)?.[1]) || null
  function linha(p: { alvo: string; nome: string }, detalhe: string) {
    const pk = pkCto(p.alvo)
    const conteudo = (
      <ConteudoItem
        icone={<Ponto cor={pk ? (corMaisProxima(dps?.find((d) => d.pk === pk)?.cor)?.hex ?? '#808080') : 'var(--cor-erro)'} />}
        titulo={p.nome}
        detalhe={detalhe}
      />
    )
    return pk ? <Link to={`/ficha/cto/${pk}`} className="campo-item-abrir" viewTransition>{conteudo}</Link> : <Link to="/rompimentos" className="campo-item-abrir" viewTransition>{conteudo}</Link>
  }

  const grupos = [...new Set(dados?.sugeridas.map((s) => s.grupo))]
  return (
    <PullToRefresh aoAtualizar={recarregar}>
      <div className="campo-tela tela-entrada">
        <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo="Preventivas" />
        {erro && <EstadoErro mensagem={erro} onTentarDeNovo={() => void recarregar()} />}
        {!dados && !erro && <Skeleton height={200} />}
        {dados && (
          <>
            <FiltroSegmentado
              rotulo="Situação"
              opcoes={[
                { chave: 'sugeridas', rotulo: 'Sugeridas', quantidade: dados.sugeridas.length },
                { chave: 'agendadas', rotulo: 'Agendadas', quantidade: dados.agendadas.length },
                { chave: 'feitas', rotulo: 'Feitas', quantidade: dados.feitas.length },
              ]}
              ativa={situacao}
              onEscolher={setSituacao}
              cor={CORES.ferramentas}
            />
            {dados[situacao].length === 0 && (
              <EstadoVazio
                icone={LuShieldCheck}
                titulo={{ sugeridas: 'Nenhuma preventiva sugerida', agendadas: 'Nenhuma preventiva agendada', feitas: 'Nenhuma preventiva feita em 90 dias' }[situacao]}
              />
            )}
            {situacao === 'sugeridas' &&
              grupos.map((grupo) => (
                <Cartao key={grupo} titulo={grupo}>
                  <ul className="campo-lista">
                    {dados.sugeridas
                      .filter((s) => s.grupo === grupo)
                      .map((s) => (
                        <li key={s.alvo} className="campo-item">
                          {linha(s, s.detalhe)}
                          {podeAgendar && (
                            <button type="button" className="botao botao-secundario botao-pequeno" onClick={() => setAgendando(s)}>
                              Agendar
                            </button>
                          )}
                        </li>
                      ))}
                  </ul>
                </Cartao>
              ))}
            {situacao !== 'sugeridas' && dados[situacao].length > 0 && (
              <Cartao>
                <ul className="campo-lista">
                  {dados[situacao].map((p) => (
                    <li key={p.id} className="campo-item">
                      {linha(
                        p,
                        p.feita_em
                          ? `${p.motivo}\n${diaCurto(p.feita_em)} · ${nomeCurto(p.feita_por)}\n${p.resultado}`
                          : `${p.motivo}${p.detalhe ? `: ${p.detalhe}` : ''}\n${p.data < hoje() ? 'Atrasada desde ' : ''}${diaCurto(p.data)} · ${nomeCurto(p.tecnico)}`,
                      )}
                      {!p.feita_em && (p.minha || podeAgendar) && (
                        <button type="button" className="botao botao-secundario botao-pequeno" onClick={() => setAberta(p)}>
                          Concluir
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </Cartao>
            )}
          </>
        )}
        {agendando && (
          <FolhaAgendar
            sugerida={agendando}
            onFechar={() => setAgendando(null)}
            onAgendada={() => {
              setAgendando(null)
              toast('Preventiva agendada.', 'sucesso')
              void recarregar()
            }}
          />
        )}
        {aberta && (
          <FolhaConcluir
            preventiva={aberta}
            podeCancelar={podeAgendar}
            onFechar={() => setAberta(null)}
            onPronto={(texto) => {
              setAberta(null)
              toast(texto, 'sucesso')
              void recarregar()
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}

function FolhaAgendar({ sugerida, onFechar, onAgendada }: { sugerida: PreventivaSugerida; onFechar: () => void; onAgendada: () => void }) {
  const { toast } = useToast()
  const { dados: tecnicos, erro } = useConsulta('', () => tecnicosPreventiva().then((r) => r.results), 'Não foi possível listar os técnicos.')
  const [tecnico, setTecnico] = useState('')
  const [data, setData] = useState(hoje)
  const [gravando, setGravando] = useState(false)

  async function gravar() {
    setGravando(true)
    try {
      await agendarPreventiva({ alvo: sugerida.alvo, nome: sugerida.nome, motivo: sugerida.grupo, detalhe: sugerida.detalhe, tecnico, data })
      onAgendada()
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível agendar.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo="Agendar preventiva" onFechar={onFechar}>
      <p className="campo-texto">{sugerida.nome}. {sugerida.grupo}: {sugerida.detalhe}.</p>
      <label>
        <span className="campo-rotulo">Técnico</span>
        <select className="campo" value={tecnico} onChange={(e) => setTecnico(e.target.value)}>
          <option value="">{erro ?? 'Escolher'}</option>
          {tecnicos?.map((t) => (
            <option key={t.usuario} value={t.usuario}>{t.nome}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="campo-rotulo">Data</span>
        <input className="campo" type="date" min={hoje()} value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <p className="campo-nota">O técnico recebe um aviso no celular. A preventiva fica no app e não abre OS no Controllr.</p>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button type="button" className="botao botao-primario" disabled={!tecnico || !data || gravando} aria-busy={gravando} onClick={() => void gravar()}>
          Agendar
        </button>
      </div>
    </Folha>
  )
}

function FolhaConcluir({
  preventiva,
  podeCancelar,
  onFechar,
  onPronto,
}: {
  preventiva: PreventivaDto
  podeCancelar: boolean
  onFechar: () => void
  onPronto: (texto: string) => void
}) {
  const { toast } = useToast()
  const [resultado, setResultado] = useState('')
  const [gravando, setGravando] = useState(false)

  async function agir(acao: () => Promise<unknown>, pronto: string) {
    setGravando(true)
    try {
      await acao()
      onPronto(pronto)
    } catch (ex) {
      toast(textoDoErro(ex, 'Não foi possível gravar.'))
      setGravando(false)
    }
  }

  return (
    <Folha titulo="Concluir preventiva" travada={!!resultado.trim()} onFechar={onFechar}>
      <p className="campo-texto">{preventiva.nome}. {preventiva.motivo}.</p>
      <label>
        <span className="campo-rotulo">O que foi feito</span>
        <textarea className="campo campo-area" maxLength={300} rows={3} value={resultado} onChange={(e) => setResultado(e.target.value)} placeholder="ex.: Conector da entrada refeito, sinal voltou a −21 dBm." />
      </label>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Voltar</button>
        <button
          type="button"
          className="botao botao-primario"
          disabled={resultado.trim().length < 3 || gravando}
          aria-busy={gravando}
          onClick={() => void agir(() => concluirPreventiva(preventiva.id, resultado.trim()), 'Preventiva concluída.')}
        >
          Concluir
        </button>
      </div>
      {podeCancelar && (
        <button type="button" className="botao botao-perigo" disabled={gravando} onClick={() => void agir(() => cancelarPreventiva(preventiva.id), 'Agendamento cancelado.')}>
          Cancelar agendamento
        </button>
      )}
    </Folha>
  )
}
