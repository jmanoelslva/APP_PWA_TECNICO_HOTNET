import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { LuClipboardList, LuLock, LuSearch, LuServer, LuShieldCheck, LuUserPlus } from 'react-icons/lu'
import {
  alterarPermissao,
  ApiError,
  incluirTecnico,
  lerPermissoes,
  type AcessoPermissao,
  type EstadoPermissoes,
  type TecnicoPermissao,
} from '../api/client'
import Abas, { useAbaLembrada } from '../components/Abas'
import CabecalhoTela from '../components/CabecalhoTela'
import EstadoErro from '../components/EstadoErro'
import FiltroSegmentado from '../components/FiltroSegmentado'
import Skeleton from '../components/Skeleton'
import { useToast } from '../components/Toast/useToast'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { CORES } from '../utils/cores'
import {
  efetivo,
  filtrarTecnicos,
  NOME_ACESSO,
  NOME_CURTO,
  quandoCurto,
  USUARIO_VALIDO,
  type FiltroPermissao,
} from '../utils/permissoes'
import './Permissoes.css'

const ACESSOS: AcessoPermissao[] = ['coletor', 'auditoria']
const ABAS = [
  { chave: 'tecnicos' as const, rotulo: 'Técnicos' },
  { chave: 'alteracoes' as const, rotulo: 'Alterações' },
]
const FILTROS: { chave: FiltroPermissao; rotulo: string }[] = [
  { chave: 'todos', rotulo: 'Todos' },
  { chave: 'com', rotulo: 'Com acesso' },
  { chave: 'sem', rotulo: 'Sem acesso' },
]
const DESCRICAO: Record<AcessoPermissao, string> = {
  coletor: 'Atalho e acesso a /olt/',
  auditoria: 'Quem reiniciou ONU, mudou Wi-Fi, finalizou OS',
}

const iniciais = (t: TecnicoPermissao) =>
  (t.nome || t.usuario)
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')

export default function Permissoes() {
  const { toast } = useToast()
  const [aba, setAba] = useAbaLembrada('aba-permissoes', ABAS)
  const [estado, setEstado] = useState<EstadoPermissoes | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<FiltroPermissao>('todos')
  const [incluindo, setIncluindo] = useState<string | null>(null)

  useEffect(() => {
    let ativo = true
    setErro(null)
    lerPermissoes()
      .then((e) => ativo && setEstado(e))
      .catch((ex) => ativo && setErro(ex instanceof ApiError ? ex.message : 'Não foi possível carregar as permissões.'))
    return () => {
      ativo = false
    }
  }, [recarga])

  const alterar = useCallback(
    async (acesso: AcessoPermissao, ligado: boolean, usuario: string | null, rotulo: string, desfazendo = false) => {
      const chave = `${acesso}:${usuario ?? '*'}`
      setOcupado(chave)
      try {
        setEstado(await alterarPermissao(acesso, ligado, usuario))
        if (desfazendo) return
        const extra = acesso === 'coletor' ? ' Vale no Coletor em até 1 minuto.' : ''
        const texto = usuario
          ? `${NOME_ACESSO[acesso]} ${ligado ? 'liberado para' : 'retirado de'} ${rotulo}.${extra}`
          : ligado
            ? `${NOME_ACESSO[acesso]} liberado para todos os técnicos.`
            : `${NOME_ACESSO[acesso]} volta a valer só para os marcados.`
        toast(texto, 'info', {
          rotulo: 'Desfazer',
          aoTocar: () => void alterar(acesso, !ligado, usuario, rotulo, true),
        })
      } catch (ex) {
        toast(ex instanceof ApiError ? ex.message : 'Não foi possível salvar. Tente de novo.', 'erro')
      } finally {
        setOcupado(null)
      }
    },
    [toast],
  )

  function tocarTecnico(t: TecnicoPermissao, acesso: AcessoPermissao) {
    if (!estado) return
    if (t.admin) {
      toast('Admin tem todos os acessos. Para mudar, edite ADMIN_USUARIOS no servidor.', 'info')
      return
    }
    if (estado.todos[acesso]) {
      toast(`${NOME_ACESSO[acesso]} está liberado para todos. Desligue em "Para todos os técnicos" para escolher por técnico.`, 'info')
      return
    }
    void alterar(acesso, !t[acesso], t.usuario, t.nome || t.usuario)
  }

  if (erro) {
    return (
      <div className="permissoes-tela tela-entrada">
        <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo="Permissões" />
        <EstadoErro mensagem={erro} onTentarDeNovo={() => setRecarga((n) => n + 1)} />
      </div>
    )
  }

  const lista = estado ? filtrarTecnicos(estado, busca, filtro) : []
  const contagem = (acesso: AcessoPermissao) =>
    estado!.todos[acesso] ? 'todos' : String(estado!.usuarios.filter((t) => efetivo(estado!, t, acesso)).length)

  return (
    <div className="permissoes-tela tela-entrada">
      <CabecalhoTela icone={LuShieldCheck} cor={CORES.ferramentas} titulo="Permissões" />
      {estado ? (
        <p className="permissoes-resumo">
          Coletor de OLTs: {contagem('coletor')}. Auditoria: {contagem('auditoria')}.
        </p>
      ) : (
        <Skeleton width="60%" height={16} className="permissoes-resumo" />
      )}

      <Abas abas={ABAS} ativa={aba} onEscolher={setAba} rotulo="Permissões" />

      {!estado ? (
        <div className="permissoes-carregando" aria-busy="true">
          <Skeleton height={124} />
          <Skeleton height={220} />
        </div>
      ) : aba === 'tecnicos' ? (
        <>
          <h2 className="permissoes-secao">Para todos os técnicos</h2>
          <div className="permissoes-cartao">
            {ACESSOS.map((acesso) => (
              <button
                key={acesso}
                type="button"
                role="switch"
                aria-checked={estado.todos[acesso]}
                aria-busy={ocupado === `${acesso}:*`}
                disabled={ocupado !== null}
                className="permissoes-linha"
                onClick={() => void alterar(acesso, !estado.todos[acesso], null, '')}
              >
                <span className={`permissoes-linha-icone permissoes-icone-${acesso}`} aria-hidden="true">
                  {acesso === 'coletor' ? <LuServer size={20} /> : <LuClipboardList size={20} />}
                </span>
                <span className="permissoes-linha-texto">
                  <strong>{NOME_ACESSO[acesso]}</strong>
                  <span>{DESCRICAO[acesso]}</span>
                </span>
                <span className="interruptor" data-ligado={estado.todos[acesso]} aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className="permissoes-nota">Ligado aqui, vale para qualquer técnico, inclusive os que ainda não entraram no app.</p>

          <h2 className="permissoes-secao">Por técnico</h2>
          <div className="permissoes-ferramentas">
            <div className="permissoes-busca">
              <LuSearch size={20} aria-hidden="true" />
              <input
                id="permissoes-busca"
                className="campo"
                type="search"
                placeholder="Buscar técnico"
                aria-label="Buscar técnico"
                autoComplete="off"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            <button type="button" className="botao botao-secundario" aria-label="Incluir técnico" onClick={() => setIncluindo('')}>
              <LuUserPlus size={20} aria-hidden="true" />
              <span className="permissoes-incluir-rotulo">Incluir</span>
            </button>
          </div>
          <div className="permissoes-filtros">
            {/* Mesmo filtro das telas de OS e Offline: contagem em destaque e nome embaixo. */}
            <FiltroSegmentado
              opcoes={FILTROS.map((f) => ({ ...f, quantidade: filtrarTecnicos(estado, busca, f.chave).length }))}
              ativa={filtro}
              onEscolher={setFiltro}
              rotulo="Filtrar técnicos"
              cor={CORES.ferramentas}
            />
          </div>

          <ul className="permissoes-cartao permissoes-tecnicos">
            {lista.length === 0 ? (
              <li className="permissoes-vazio">
                {busca.trim() ? (
                  <>
                    Nenhum técnico com “{busca.trim()}”.
                    <button
                      type="button"
                      className="botao botao-secundario"
                      onClick={() => setIncluindo(busca.trim().toLowerCase())}
                    >
                      Incluir “{busca.trim().toLowerCase()}”
                    </button>
                  </>
                ) : (
                  'Nenhum técnico neste filtro.'
                )}
              </li>
            ) : (
              lista.map((t) => (
                <li key={t.usuario} className="permissoes-tecnico">
                  <div className="permissoes-tecnico-topo">
                    <span className="permissoes-avatar" aria-hidden="true">
                      {iniciais(t)}
                    </span>
                    <span className="permissoes-tecnico-nome">
                      <strong>{t.nome || t.usuario}</strong>
                      <code>{t.usuario}</code>
                    </span>
                    {t.admin && (
                      <span className="permissoes-selo">
                        <LuLock size={13} aria-hidden="true" />
                        Admin
                      </span>
                    )}
                  </div>
                  <div className="permissoes-acessos">
                    {ACESSOS.map((acesso) => {
                      const ligado = efetivo(estado, t, acesso)
                      const travado = t.admin || estado.todos[acesso]
                      return (
                        <button
                          key={acesso}
                          type="button"
                          role="switch"
                          aria-checked={ligado}
                          aria-disabled={travado || undefined}
                          aria-busy={ocupado === `${acesso}:${t.usuario}`}
                          aria-label={`${NOME_ACESSO[acesso]} para ${t.nome || t.usuario}`}
                          disabled={ocupado !== null}
                          className="permissoes-acesso"
                          onClick={() => tocarTecnico(t, acesso)}
                        >
                          <span>{NOME_CURTO[acesso]}</span>
                          <span className="interruptor" data-ligado={ligado} aria-hidden="true" />
                        </button>
                      )
                    })}
                  </div>
                  {t.admin ? (
                    <p className="permissoes-obs">Admin tem todos os acessos. Definido no servidor.</p>
                  ) : (
                    t.nunca_entrou && <p className="permissoes-obs">Incluído antes do primeiro acesso ao app.</p>
                  )}
                </li>
              ))
            )}
          </ul>
          <p className="permissoes-nota">A lista mostra quem já entrou no app. Para liberar alguém antes do primeiro acesso, use Incluir.</p>
        </>
      ) : (
        <>
          {estado.historico.length === 0 ? (
            <p className="permissoes-cartao permissoes-vazio">Nenhuma alteração ainda.</p>
          ) : (
            <ul className="permissoes-cartao permissoes-registros">
              {estado.historico.map((r, i) => {
                const { dia, hora } = quandoCurto(r.quando)
                return (
                  <li key={`${r.quando}-${i}`} className="permissoes-registro">
                    <span className="permissoes-registro-hora">
                      <b>{dia}</b>
                      {hora}
                    </span>
                    <div>
                      <p>
                        <span className={r.ligado ? 'permissoes-mais' : 'permissoes-menos'}>{r.ligado ? 'liberou' : 'tirou'}</span>{' '}
                        {NOME_ACESSO[r.acesso]} {r.ligado ? 'para' : 'de'} <strong>{r.alvo ?? 'todos os técnicos'}</strong>
                      </p>
                      <p className="permissoes-registro-por">por {r.por}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="permissoes-nota">Cada alteração também fica na Auditoria, com quem alterou, antes e depois.</p>
        </>
      )}

      {incluindo !== null && (
        <FolhaIncluir
          inicial={incluindo}
          onFechar={() => setIncluindo(null)}
          onIncluido={(novo, usuario) => {
            setEstado(novo)
            setIncluindo(null)
            setBusca('')
            toast(`${usuario} incluído.`, 'sucesso')
          }}
        />
      )}
    </div>
  )
}

function FolhaIncluir({
  inicial,
  onFechar,
  onIncluido,
}: {
  inicial: string
  onFechar: () => void
  onIncluido: (estado: EstadoPermissoes, usuario: string) => void
}) {
  useFecharComVoltar(true, onFechar)
  const [usuario, setUsuario] = useState(inicial)
  const [coletor, setColetor] = useState(true)
  const [auditoria, setAuditoria] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    campo.current?.focus()
  }, [])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const u = usuario.trim().toLowerCase()
    if (!u) return setErro('Digite o usuário do Controllr.')
    if (!USUARIO_VALIDO.test(u)) return setErro('Use só letras, números, ponto, hífen, sublinhado ou @.')
    setSalvando(true)
    setErro(null)
    try {
      onIncluido(await incluirTecnico(u, coletor, auditoria), u)
    } catch (ex) {
      setErro(ex instanceof ApiError ? ex.message : 'Não foi possível incluir. Tente de novo.')
      campo.current?.focus()
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="permissoes-folha-fundo folha-fundo" onClick={onFechar}>
      <form
        className="permissoes-folha folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="permissoes-incluir-titulo"
        noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={enviar}
      >
        <h2 id="permissoes-incluir-titulo">Incluir técnico</h2>
        <label htmlFor="permissoes-novo-usuario">Usuário do Controllr</label>
        <input
          ref={campo}
          id="permissoes-novo-usuario"
          className="campo"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="ex.: carlos.campo"
          value={usuario}
          aria-invalid={erro !== null}
          aria-describedby="permissoes-novo-ajuda"
          onChange={(e) => setUsuario(e.target.value)}
        />
        <p id="permissoes-novo-ajuda" className="permissoes-folha-ajuda">
          O mesmo usuário que ele usa para entrar no app.
        </p>
        {erro && (
          <p className="permissoes-folha-erro" role="alert">
            {erro}
          </p>
        )}
        <div className="permissoes-acessos">
          <button
            type="button"
            role="switch"
            aria-checked={coletor}
            aria-label="Coletor de OLTs"
            className="permissoes-acesso"
            onClick={() => setColetor((v) => !v)}
          >
            <span>Coletor</span>
            <span className="interruptor" data-ligado={coletor} aria-hidden="true" />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={auditoria}
            className="permissoes-acesso"
            onClick={() => setAuditoria((v) => !v)}
          >
            <span>Auditoria</span>
            <span className="interruptor" data-ligado={auditoria} aria-hidden="true" />
          </button>
        </div>
        <div className="permissoes-folha-acoes">
          <button type="button" className="botao botao-secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao-primario" disabled={salvando} aria-busy={salvando}>
            Incluir
          </button>
        </div>
      </form>
    </div>
  )
}
