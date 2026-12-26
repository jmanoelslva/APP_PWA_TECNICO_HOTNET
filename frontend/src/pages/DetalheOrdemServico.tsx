import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { LuActivity, LuCamera, LuCircleCheck, LuClipboardCheck, LuHandHelping, LuPhone, LuCopy, LuEye, LuEyeOff, LuLink, LuLocateFixed, LuMapPin, LuMessageCircle, LuMinus, LuNavigation, LuPaperclip, LuPencil, LuPlay, LuRefreshCw, LuRotateCcw, LuWifi, LuWifiOff } from 'react-icons/lu'
import { usePermissao } from '../auth/usePermissao'
import ModalConfirmarExclusao from '../components/ModalConfirmarExclusao'
import ModalEditarEndereco, { type AbaEndereco } from '../components/ModalEditarEndereco'
import Abas, { useAbaLembrada, type Aba } from '../components/Abas'
import LidoHa from '../components/LidoHa'
import SeloQuedas from '../components/SeloQuedas'
import ProntoParaFechar from '../components/ProntoParaFechar'
import SinalAntesDepois from '../components/SinalAntesDepois'
import SeloMotivo from './offline/SeloMotivo'
import { situacaoAgora } from '../utils/situacaoAgora'
import { ehRetirada, pendenciasFechamento, verificarFechamento, type ItemFechamento } from '../utils/fechamentoOs'
import PullToRefresh from '../components/PullToRefresh'
import { FaWhatsapp } from 'react-icons/fa'
import AcoesContato from '../components/AcoesContato'
import { MENSAGENS_CLIENTE, linkWhatsappComTexto, primeiroNome } from '../utils/mensagensCliente'
import { nomeExibicao } from '../utils/nomeTecnico'
import { useSessao } from '../auth/useSessao'
import Skeleton from '../components/Skeleton'
import BarraAtendimento from '../components/BarraAtendimento'
import IpComAcesso from '../components/IpComAcesso'
import EstadoErro from '../components/EstadoErro'
import { useToast } from '../components/Toast/useToast'
import { useCopiar } from '../hooks/useCopiar'
import {
  ApiError,
  buscarCpe,
  buscarSessaoOnlineCpe,
  buscarDetalheCliente,
  buscarOnu,
  desfazerFinalizacaoOrdemServico,
  desfazerInicioOrdemServico,
  desfazerRespostaOrdemServico,
  detalheTicket,
  enviarAnexoTicket,
  excluirMensagemTicket,
  finalizarOrdemServico,
  iniciarOrdemServico,
  listarMensagensTicket,
  listarOrdensServico,
  motivosOffline,
  responderOrdemServico,
  type ContratoDto,
  type CpeDto,
  type MotivoOfflineDto,
  type EnderecoDto,
  type OnuDto,
  type OperacaoDto,
  type OrdemServicoDto,
  type TicketDto,
} from '../api/client'
import {
  dataParaFormatoServidor,
  formatarCep,
  formatarDataHora,
  formatarDbm,
  formatarStatusContrato,
  formatarTelefone,
  linkLigar,
  linkWhatsapp,
  nivelSinalOnu,
  separarTelefones,
  TEXTO_SINAL_ONU,
} from '../utils/formatacao'
import { linkRota, osAtrasada, quandoOs, telefonesDoCliente, tempoAtraso } from '../utils/minhasOs'
import { seloOs, type EtapaOs } from '../utils/seloOs'
import { prepararFotoDaCamera } from '../utils/carimbo'
import { comprimirImagem } from '../utils/imagem'
import { anexosDoChamado, ehImagem, ehVideo, temFotoDoAtendimento, type AnexoDoChamado } from '../utils/anexos'
import { escolherContrato, escolherEndereco, escolherOs } from '../utils/dadosDaOs'
import { EVENTO_FILA, ehFalhaDeRede, enfileirarAnexo, filaDoChamado, semServidor, type DetalheEventoFila } from '../utils/filaAnexos'
import { lerRascunhoFinalizacao, salvarRascunhoFinalizacao } from '../utils/rascunhoFinalizacao'
import './DetalheOrdemServico.css'
import { useFecharComVoltar } from '../hooks/useFecharComVoltar'
import { buscarOsAnteriores, type ItemMaterial, type OsAnterior } from '../api/campo'
import { Aviso, Opcoes } from '../components/Campo'
import { useEtapasNaFila } from '../hooks/useEtapasNaFila'
import { useOnline } from '../hooks/useOnline'
import { useRegistroOs } from '../hooks/useRegistroOs'
import { copiaDasOs } from '../utils/copiaOs'
import { enfileirarEtapa, EVENTO_ETAPAS } from '../utils/filaEtapas'
import { avisoReincidente, CAUSAS, faltaNoRoteiro, montarRoteiro, pedeCausa, SOLUCOES, semFotosExcluidas, textoFinalizacao, usaMaterial } from '../utils/registroOs'
import CartaoMaterial from './os/CartaoMaterial'
import CartaoRecolhidos from './os/CartaoRecolhidos'
import CartaoRoteiro from './os/CartaoRoteiro'
import OsAnteriores from './os/OsAnteriores'
import PedirApoio from './os/PedirApoio'
import VizinhosCto from './os/VizinhosCto'

interface AnexoEnviado {
  id: number
  nome: string
  /** URL local da imagem escolhida (null quando não é imagem). */
  previa: string | null
  /** 'fila': sem sinal, guardado no aparelho até a internet voltar. */
  situacao: 'enviando' | 'enviado' | 'erro' | 'fila'
  /** Id na fila de anexos (utils/filaAnexos.ts), quando foi para a fila. */
  filaId?: number
}

const INTERVALO_RELEITURA_MS = 60_000

// Miniaturas do chamado na aba Finalizar; o restante fica no chamado.
const MAX_ANEXOS = 9

const TEXTO_SITUACAO_ANEXO: Record<AnexoEnviado['situacao'], string> = {
  enviando: 'Enviando…',
  enviado: 'Enviado',
  erro: 'Falhou',
  fila: 'Na fila: sai quando o sinal voltar',
}

// Etapas em ordem (com desfazer); fechar é do escritório. Vale o evento mais recente de cada tipo em /support_ctl/op/list.
type Etapa = 'responder' | 'iniciar' | 'finalizar'

interface ConfigEtapa {
  chave: Etapa
  rotulo: string
  rotuloMarcar: string
  rotuloDesfazer: string
  opType: number
  campoData: 'op_date_answer' | 'op_date_start' | 'op_date_finish'
  Icone: typeof LuEye
  marcar: typeof responderOrdemServico
  desfazer: typeof desfazerRespostaOrdemServico
}

const ETAPAS: ConfigEtapa[] = [
  {
    chave: 'responder',
    rotulo: 'Respondida',
    rotuloMarcar: 'Marcar como respondida',
    rotuloDesfazer: 'Desfazer resposta',
    opType: 3,
    campoData: 'op_date_answer',
    Icone: LuEye,
    marcar: responderOrdemServico,
    desfazer: desfazerRespostaOrdemServico,
  },
  {
    chave: 'iniciar',
    rotulo: 'Iniciada',
    rotuloMarcar: 'Iniciar atendimento',
    rotuloDesfazer: 'Desfazer início',
    opType: 4,
    campoData: 'op_date_start',
    Icone: LuPlay,
    marcar: iniciarOrdemServico,
    desfazer: desfazerInicioOrdemServico,
  },
  {
    chave: 'finalizar',
    rotulo: 'Finalizada',
    rotuloMarcar: 'Finalizar atendimento',
    rotuloDesfazer: 'Desfazer finalização',
    opType: 5,
    campoData: 'op_date_finish',
    Icone: LuCircleCheck,
    marcar: finalizarOrdemServico,
    desfazer: desfazerFinalizacaoOrdemServico,
  },
]

// Texto da janela de cada etapa: o que ela registra e exemplo de observação.
const TEXTO_ETAPA: Record<Etapa, { instrucao: string; exemplo: string }> = {
  responder: { instrucao: 'Confirma ao escritório que você recebeu a OS. Observação opcional.', exemplo: 'ex.: Atendimento previsto para a tarde.' },
  iniciar: { instrucao: 'Registra o início do atendimento no local. Observação opcional.', exemplo: 'ex.: Cliente presente, iniciando a verificação.' },
  finalizar: { instrucao: 'Descreva o que foi feito: obrigatório para finalizar.', exemplo: 'ex.: Trocado cabo de rede, sinal normalizado.' },
}
const TEXTO_DESFAZER = { instrucao: 'Motivo (opcional).', exemplo: 'ex.: Marcada por engano.' }

/** Evento mais recente (maior op_pk) do tipo, ou undefined. */
function ultimoEvento(eventos: OperacaoDto[], osRaizPk: number, opType: number): OperacaoDto | undefined {
  return eventos
    .filter((e) => e.op_os_pk === osRaizPk && e.op_type === opType)
    .reduce<OperacaoDto | undefined>((mais_recente, atual) => {
      if (!mais_recente) return atual
      return (atual.op_pk ?? 0) > (mais_recente.op_pk ?? 0) ? atual : mais_recente
    }, undefined)
}

/** Data do evento; sem evento, a da raiz (como o backend). */
function dataEtapa(eventos: OperacaoDto[], os: OrdemServicoDto, etapa: ConfigEtapa): string | undefined {
  const evento = os.op_pk ? ultimoEvento(eventos, os.op_pk, etapa.opType) : undefined
  return evento ? evento[etapa.campoData] : os[etapa.campoData]
}

function etapaConcluida(eventos: OperacaoDto[], os: OrdemServicoDto, etapa: ConfigEtapa): boolean {
  return !!dataEtapa(eventos, os, etapa)
}

/** Sequência obrigatória: confirmar a próxima pendente ou desfazer a última concluída. */
function situacaoEtapa(concluidas: boolean[], indice: number): 'confirmar' | 'desfazer' | 'bloqueada' {
  if (concluidas[indice]) {
    const temPosteriorConcluida = concluidas.slice(indice + 1).some(Boolean)
    return temPosteriorConcluida ? 'bloqueada' : 'desfazer'
  }
  // Só a primeira pendente pode ser confirmada — precisa das anteriores prontas.
  const anterioresProntas = concluidas.slice(0, indice).every(Boolean)
  return anterioresProntas ? 'confirmar' : 'bloqueada'
}

const ETAPA_OS: Record<Etapa, EtapaOs> = { responder: 'respondida', iniciar: 'iniciada', finalizar: 'finalizada' }

/** Última etapa concluída, ou "agendada". */
function etapaAtual(concluidas: boolean[]): EtapaOs {
  const ultima = ETAPAS[concluidas.lastIndexOf(true)]
  return ultima ? ETAPA_OS[ultima.chave] : 'agendada'
}

/** "Atrasada desde 28/10, 08:00" ou "Atrasada há 2 h · Hoje 08:00". */
function textoAtraso(agendada: string): string {
  const tempo = tempoAtraso(agendada)
  return `Atrasada ${tempo}${tempo.startsWith('desde') ? `, ${agendada.slice(11, 16)}` : ` · ${quandoOs(agendada)}`}`
}

// Endereço numa linha, para colar em mensagem ou no GPS.
function enderecoParaCopiar(e: {
  address?: string
  address_number?: string
  address_neighborhood?: string
  address_completation?: string
  address_province?: string
  address_state?: string
  address_zipcode?: string
}): string {
  const cidade = [e.address_province, e.address_state].filter(Boolean).join(' - ')
  return [e.address, e.address_number, e.address_neighborhood, e.address_completation?.trim(), cidade, e.address_zipcode && `CEP ${formatarCep(e.address_zipcode)}`]
    .filter(Boolean)
    .join(', ')
}

function enderecoResumo(endereco: { address?: string; address_number?: string; address_neighborhood?: string }): string {
  return (
    [endereco.address, endereco.address_number, endereco.address_neighborhood].filter(Boolean).join(', ') ||
    'Endereço não informado'
  )
}

type AbaOs = 'resumo' | 'conexao' | 'checklist' | 'historico'

// Topo e botão do rodapé fora das abas. Conexão = PPPoE e sinal; Finalizar = "Antes de finalizar" + anexos.
const ABAS: Aba<AbaOs>[] = [
  { chave: 'resumo', rotulo: 'Resumo' },
  { chave: 'conexao', rotulo: 'Conexão' },
  { chave: 'checklist', rotulo: 'Finalizar' },
  { chave: 'historico', rotulo: 'Histórico' },
]

function DetalheOrdemServicoConteudo() {
  const { bloquear, pode } = usePermissao()
  const { ticketPk } = useParams<{ ticketPk: string }>()
  // Outra OS abre no Resumo.
  const [aba, setAba] = useAbaLembrada('hotnet-tecnico-aba-os', ABAS, ticketPk)
  const pk = Number(ticketPk)
  const location = useLocation()
  const { toast } = useToast()
  const copiar = useCopiar()
  const { tecnico } = useSessao()

  const estadoNavegacao = location.state as { os?: OrdemServicoDto } | null
  // OS pedida (?os=): o chamado pode ter mais de uma.
  const [params] = useSearchParams()
  const osPedida = Number(params.get('os')) || estadoNavegacao?.os?.op_pk || null

  const [ticket, setTicket] = useState<TicketDto | null>(null)
  const [osAtual, setOsAtual] = useState<OrdemServicoDto | null>(estadoNavegacao?.os ?? null)
  const [contrato, setContrato] = useState<ContratoDto | null>(null)
  const [telefone, setTelefone] = useState<string | null>(null)
  const [endereco, setEndereco] = useState<EnderecoDto | null>(null)
  const [enderecoEditando, setEnderecoEditando] = useState<EnderecoDto | null>(null)
  const [abaEnderecoInicial, setAbaEnderecoInicial] = useState<AbaEndereco>('endereco')

  function abrirEndereco(endereco: EnderecoDto, aba: AbaEndereco) {
    setAbaEnderecoInicial(aba)
    setEnderecoEditando(endereco)
  }
  const [cpe, setCpe] = useState<CpeDto | null>(null)
  // Sinal da ONU desta conexão (mostrado no card Conexão).
  const [onuOs, setOnuOs] = useState<OnuDto | null>(null)
  // Sessão PPPoE aberta agora (quadro "Antes de finalizar"); null = consultando.
  const [cpeOnline, setCpeOnline] = useState<boolean | null>(null)
  // Offline: causa lida na ONU/OLT (mesma consulta do Clientes Offline).
  const [motivoOs, setMotivoOs] = useState<MotivoOfflineDto | undefined>(undefined)
  const [carregandoOnu, setCarregandoOnu] = useState(false)
  // Consulta que falhou não é defeito do cliente: aparece como "Não foi possível consultar".
  const [falhas, setFalhas] = useState({ cpe: false, onu: false, online: false, cliente: false, anexos: false })
  const falhou = (parcial: Partial<typeof falhas>) => setFalhas((atuais) => ({ ...atuais, ...parcial }))
  const [carregandoCpe, setCarregandoCpe] = useState(true)
  const [carregandoCliente, setCarregandoCliente] = useState(true)
  const [anexosLidos, setAnexosLidos] = useState(false)
  // OS sem endereço: o app usa o primeiro do cadastro e avisa.
  const [enderecoPresumido, setEnderecoPresumido] = useState(false)
  // OS sem conexão definida e cliente com mais de uma.
  const [conexoesPossiveis, setConexoesPossiveis] = useState(1)
  const [onuLidaEm, setOnuLidaEm] = useState<number | null>(null)
  const [eventos, setEventos] = useState<OperacaoDto[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [mostrarSenha, setMostrarSenha] = useState(false)
  // desfazer: true ao tocar numa etapa já concluída.
  const [acaoConfirmando, setAcaoConfirmando] = useState<{ etapa: Etapa; desfazer: boolean } | null>(null)
  const [observacaoEtapa, setObservacaoEtapa] = useState('')
  const [executandoEtapa, setExecutandoEtapa] = useState(false)
  // "Voltar" do celular fecha a confirmação de etapa.
  useFecharComVoltar(acaoConfirmando !== null, () => {
    setAcaoConfirmando(null)
    setObservacaoEtapa('')
  })
  const [enviandoAnexo, setEnviandoAnexo] = useState(false)
  const [anexoExcluindo, setAnexoExcluindo] = useState<AnexoDoChamado | null>(null)
  const [apagandoAnexo, setApagandoAnexo] = useState(false)
  // Prévia do próprio arquivo, sem esperar o Controllr.
  const [anexosEnviados, setAnexosEnviados] = useState<AnexoEnviado[]>([])
  const [semMiniatura, setSemMiniatura] = useState<ReadonlySet<string>>(new Set())
  const urlsPreviaRef = useRef<string[]>([])

  const inputArquivoRef = useRef<HTMLInputElement>(null)
  const inputCameraRef = useRef<HTMLInputElement>(null)
  // Passo do roteiro que pediu a foto.
  const passoFotoRef = useRef<string | null>(null)

  const { registro, mudar: mudarRegistro, esquecer: esquecerRegistro } = useRegistroOs(pk, osAtual?.op_pk)
  const [anteriores, setAnteriores] = useState<{ results: OsAnterior[]; em_60_dias: number } | null>(null)
  const [pedindoApoio, setPedindoApoio] = useState(false)
  // Sem internet: instante da cópia que está na tela.
  const [copiaDe, setCopiaDe] = useState<number | null>(null)
  const naFila = useEtapasNaFila().filter((i) => i.osPk === osAtual?.op_pk && !i.recusa)
  const online = useOnline()
  useEffect(() => {
    if (online && copiaDe != null) void carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  useEffect(() => () => urlsPreviaRef.current.forEach((url) => URL.revokeObjectURL(url)), [])

  // Anexo que estava na fila saiu (ou foi recusado) com a tela aberta.
  useEffect(() => {
    function aoMudarFila(evento: Event) {
      const { id, resultado } = (evento as CustomEvent<DetalheEventoFila>).detail
      setAnexosEnviados((atuais) =>
        atuais.map((a) => (a.filaId === id ? { ...a, situacao: resultado === 'enviado' ? 'enviado' : 'erro' } : a)),
      )
      if (resultado === 'enviado') recarregarEventos()
    }
    window.addEventListener(EVENTO_FILA, aoMudarFila)
    return () => window.removeEventListener(EVENTO_FILA, aoMudarFila)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Anexos que ficaram na fila em outra visita à tela.
  useEffect(() => {
    if (!Number.isFinite(pk)) return
    let cancelado = false
    filaDoChamado(pk)
      .then((itens) => {
        if (cancelado) return
        const daFila = itens.map((item): AnexoEnviado => {
          const previa = item.tipo.startsWith('image/') && !item.tipo.startsWith('image/svg') ? URL.createObjectURL(item.arquivo) : null
          if (previa) urlsPreviaRef.current.push(previa)
          return { id: -item.id, nome: item.nome, previa, situacao: 'fila', filaId: item.id }
        })
        setAnexosEnviados((atuais) => [...atuais, ...daFila.filter((f) => !atuais.some((a) => a.filaId === f.filaId))])
      })
      .catch(() => {})
    return () => {
      cancelado = true
    }
  }, [pk])

  useEffect(() => {
    if (!Number.isFinite(pk)) return
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pk])

  async function carregar() {
    setCarregando(true)
    setErro(null)
    try {
      const [respTicket, respOs] = await Promise.all([
        detalheTicket(pk).catch(() => null),
        listarOrdensServico({ ticketPk: pk, minhas: false, abertas: false, limit: 200 }),
      ])
      if (respTicket) setTicket(respTicket.ticket)
      const os = escolherOs(respOs.results, osPedida)
      setOsAtual(os)
      setCopiaDe(null)
      recarregarEventos()
      if (os?.op_pk) buscarOsAnteriores(pk, os.op_pk).then(setAnteriores).catch(() => {})

      if (os?.client_pk) {
        buscarDetalheCliente(os.client_pk)
          .then((resposta) => {
            setTelefone(telefonesDoCliente(resposta.telefones ?? [], resposta.cliente.client_phones).join(', ') || null)
            setContrato(escolherContrato(os, resposta.contratos))
            // Endereço completo (a OS só traz o resumo).
            const escolha = escolherEndereco(os, resposta.enderecos)
            setEndereco(escolha.endereco)
            setEnderecoPresumido(escolha.presumido)
            falhou({ cliente: !!resposta.falhas?.includes('enderecos') })
          })
          .catch(() => falhou({ cliente: true }))
          .finally(() => setCarregandoCliente(false))
        carregarConexao(os)
      } else {
        setCarregandoCliente(false)
        setCarregandoCpe(false)
      }
    } catch (excecao) {
      if (!abrirDaCopia(excecao)) setErro(excecao instanceof ApiError ? excecao.message : 'Não foi possível carregar esta OS.')
    } finally {
      setCarregando(false)
    }
  }

  /** Sem servidor: OS, endereço, telefone e porta guardados no aparelho. */
  function abrirDaCopia(motivo: unknown): boolean {
    const copia = semServidor(motivo) ? copiaDasOs() : null
    const os = copia?.ordens.find((o) => (osPedida ? o.op_pk === osPedida : o.ticket_pk === pk))
    if (!copia || !os) return false
    const detalhe = os.op_pk ? copia.detalhes[os.op_pk] : undefined
    setOsAtual(os)
    setCopiaDe(copia.em)
    setTelefone(detalhe?.telefone ?? null)
    setEndereco(detalhe?.endereco ?? null)
    setCpe((atual) => atual ?? detalhe?.conexao ?? null)
    setCarregandoCliente(false)
    setCarregandoCpe(false)
    setFalhas({ cpe: !detalhe?.conexao, onu: true, online: true, cliente: !detalhe?.endereco, anexos: true })
    return true
  }

  /** OS e eventos de novo, sem mexer no resto da tela: fechada no Controllr aparece aqui. */
  function reler() {
    const atualPk = osAtual?.op_pk
    if (!atualPk || !navigator.onLine) return
    listarOrdensServico({ ticketPk: pk, minhas: false, abertas: false, limit: 200 })
      .then((resposta) => {
        const nova = escolherOs(resposta.results, atualPk)
        if (nova) setOsAtual(nova)
      })
      .catch(() => {})
    recarregarEventos()
  }
  const relerRef = useRef(reler)
  useEffect(() => {
    relerRef.current = reler
  })
  useEffect(() => {
    const seVisivel = () => document.visibilityState === 'visible' && relerRef.current()
    const intervalo = setInterval(seVisivel, INTERVALO_RELEITURA_MS)
    document.addEventListener('visibilitychange', seVisivel)
    return () => {
      clearInterval(intervalo)
      document.removeEventListener('visibilitychange', seVisivel)
    }
  }, [])

  // Etapa da fila enviada: relê a OS.
  useEffect(() => {
    const aoMudar = () => relerRef.current()
    window.addEventListener(EVENTO_ETAPAS, aoMudar)
    return () => window.removeEventListener(EVENTO_ETAPAS, aoMudar)
  }, [])

  function carregarConexao(os: OrdemServicoDto) {
    // Conexão da OS primeiro; contrato ou cliente só se a OS não trouxer.
    buscarCpe(
      os.cpe_pk
        ? { cpe_pk: os.cpe_pk }
        : os.contract_pk
          ? { contract_pk: os.contract_pk }
          : { client_pk: os.client_pk },
    )
      .then((resposta) => {
        const cpeDaOs = resposta.results[0] ?? null
        setCpe(cpeDaOs)
        setConexoesPossiveis(resposta.results.length)
        setCpeOnline(null)
        setMotivoOs(undefined)
        falhou({ cpe: false })
        lerRede(cpeDaOs)
      })
      .catch(() => falhou({ cpe: true }))
      .finally(() => setCarregandoCpe(false))
  }

  /** Sessão PPPoE e sinal da ONU. O que já foi lido fica na tela até a resposta nova. */
  function lerRede(conexao: CpeDto | null) {
    if (conexao?.pk) {
      buscarSessaoOnlineCpe(conexao.pk)
        .then((sessao) => {
          const online = sessao.results.length > 0
          setCpeOnline(online)
          falhou({ online: false })
          if (!online && conexao.username) {
            motivosOffline([conexao.username])
              .then((resposta) => setMotivoOs(resposta.results[0]))
              .catch(() => {})
          }
        })
        .catch(() => falhou({ online: true }))
    }
    if (!conexao?.username) return
    setCarregandoOnu(true)
    buscarOnu({ username: conexao.username })
      .then((respostaOnu) => {
        setOnuOs(respostaOnu.results[0] ?? null)
        setOnuLidaEm(Date.now())
        falhou({ onu: false })
      })
      .catch(() => falhou({ onu: true }))
      .finally(() => setCarregandoOnu(false))
  }

  /** Item sem consulta no "Antes de finalizar": repete só a consulta que falhou. */
  function tentarDeNovo(item: ItemFechamento) {
    if (item.chave === 'foto') return void recarregarEventos()
    if (item.chave === 'endereco') return void carregar()
    if (cpe) return lerRede(cpe)
    if (!osAtual) return
    setCarregandoCpe(true)
    carregarConexao(osAtual)
  }

  // Recarrega só os eventos após uma ação.
  function recarregarEventos(): Promise<AnexoDoChamado[]> {
    return listarMensagensTicket(pk)
      .then((resposta) => {
        setEventos(resposta.results)
        setAnexosLidos(true)
        falhou({ anexos: false })
        // Os enviados nesta visita já vêm na lista do chamado.
        setAnexosEnviados((atuais) => atuais.filter((a) => a.situacao !== 'enviado'))
        return anexosDoChamado(resposta.results)
      })
      .catch(() => {
        falhou({ anexos: true })
        return []
      })
  }

  function tirarFoto(passo: string | null = null) {
    passoFotoRef.current = passo
    inputCameraRef.current?.click()
  }

  function marcarPasso(chave: string, feito = true, anexo?: number) {
    mudarRegistro(({ roteiro }) => {
      const resto = Object.fromEntries(Object.entries(roteiro).filter(([k]) => k !== chave))
      return { roteiro: feito ? { ...resto, [chave]: { em: dataParaFormatoServidor(new Date()), ...(anexo ? { anexo } : {}) } } : resto }
    })
  }

  /** Equipamento marcado também cumpre o passo "Equipamento recolhido". */
  function mudarRecolhidos(material: ItemMaterial[]) {
    mudarRegistro({ material })
    if (material.length === 0) marcarPasso('antigo', false)
    else if (!registro.roteiro.antigo) marcarPasso('antigo')
  }

  /** Falta no roteiro obrigatório: avisa e abre a aba. */
  function roteiroIncompleto(): boolean {
    const [primeiro, ...demais] = faltaNoRoteiro(roteiro)
    if (!primeiro) return false
    toast(`Falta no roteiro: ${primeiro.rotulo}${demais.length ? ` e mais ${demais.length}` : ''}.`, 'info')
    setAcaoConfirmando(null)
    setAba('checklist')
    // As abas grudam no topo: a posição vem do cartão acima delas. 66 px: a barra fixa.
    const acima = document.querySelector('[aria-label="Partes da OS"]')?.previousElementSibling
    if (acima) window.scrollTo({ top: acima.getBoundingClientRect().bottom + window.scrollY - 66, behavior: 'smooth' })
    return true
  }

  // Atalho de cada item pendente do "Antes de finalizar" para a tela que corrige.
  // Só o ícone, igual no roteiro e no quadro "Antes de finalizar"; o nome vai no aria-label.
  function acaoFechamento(item: ItemFechamento) {
    if (item.situacao === 'falha') {
      return (
        <button type="button" className="campo-mini" aria-label="Consultar de novo" onClick={() => tentarDeNovo(item)}>
          <LuRefreshCw size={20} />
        </button>
      )
    }
    if (item.chave === 'foto') {
      return (
        <button type="button" className="campo-mini" aria-label="Tirar foto do atendimento" disabled={enviandoAnexo} onClick={() => tirarFoto()}>
          <LuCamera size={20} />
        </button>
      )
    }
    if (item.chave === 'endereco') {
      if (!endereco) return null
      return (
        <button type="button" className="campo-mini" aria-label="Marcar local" onClick={() => abrirEndereco(endereco, 'localizacao')}>
          <LuLocateFixed size={20} />
        </button>
      )
    }
    // Cada atalho abre a tela já na aba do item (?aba=, ver useAbaLembrada).
    if (item.chave === 'onu' || item.chave === 'sinal') {
      const busca = onuOs?.sn
        ? `serial=${encodeURIComponent(onuOs.sn)}`
        : cpe?.username
          ? `username=${encodeURIComponent(cpe.username)}`
          : ''
      // Sinal → aba Sinal; ONU (registrar cliente) → aba Equipamento.
      const abaOnu = item.chave === 'sinal' ? 'sinal' : 'equipamento'
      return (
        <Link
          to={`/onu?${busca ? `${busca}&` : ''}aba=${abaOnu}${item.chave === 'onu' ? `&voltar_os=${pk}` : ''}`}
          className="campo-mini"
          aria-label={item.chave === 'sinal' ? 'Ver sinal' : 'Associar ONU'}
          viewTransition
        >
          {item.chave === 'sinal' ? <LuActivity size={20} /> : <LuLink size={20} />}
        </Link>
      )
    }
    if (!cpe?.pk) return null
    const abaConexao = item.chave === 'cto' ? 'cto' : 'resumo'
    return (
      <Link
        to={`/conexao?cpe_pk=${cpe.pk}&aba=${abaConexao}${item.chave === 'cto' ? `&voltar_os=${pk}` : ''}`}
        className="campo-mini"
        aria-label={item.chave === 'cto' ? 'Associar CTO' : 'Ver conexão'}
        viewTransition
      >
        {item.chave === 'cto' ? <LuLink size={20} /> : <LuWifi size={20} />}
      </Link>
    )
  }

  async function confirmarEtapa() {
    const indice = ETAPAS.findIndex((e) => e.chave === acaoConfirmando?.etapa)
    const etapa = ETAPAS[indice]
    // op_os_pk da ação = op_pk da OS raiz.
    if (!etapa || !acaoConfirmando || !osAtual?.op_pk) {
      toast('Nenhuma OS aberta encontrada para este chamado.')
      setAcaoConfirmando(null)
      return
    }
    if (osAtual.op_date_close || osAtual.op_date_cancel) {
      toast('Esta OS já foi fechada no Controllr.', 'info')
      setAcaoConfirmando(null)
      return
    }
    // Confere a ordem de novo com os dados atuais.
    const concluidas = concluidasDe(osAtual)
    const situacao = situacaoEtapa(concluidas, indice)
    const acaoEsperada = acaoConfirmando.desfazer ? 'desfazer' : 'confirmar'
    if (situacao !== acaoEsperada) {
      toast(
        acaoConfirmando.desfazer
          ? `Não é possível desfazer "${etapa.rotulo}" agora — desfaça as etapas seguintes primeiro.`
          : `Não é possível confirmar "${etapa.rotulo}" agora — confirme as etapas anteriores primeiro.`,
      )
      setAcaoConfirmando(null)
      setObservacaoEtapa('')
      recarregarEventos()
      return
    }
    const observacao = observacaoEtapa.trim()
    // Descrição obrigatória só ao finalizar.
    const exigeObservacao = etapa.chave === 'finalizar' && !acaoConfirmando.desfazer
    if (exigeObservacao && !observacao) {
      toast(`Descreva o que foi feito antes de confirmar "${etapa.rotulo}".`, 'info')
      return
    }
    if (exigeObservacao && comCausa && !(registro.causa && registro.solucao)) {
      toast(`Escolha ${registro.causa ? 'a solução' : 'a causa'}.`, 'info')
      return
    }
    if (exigeObservacao && roteiroIncompleto()) return
    if (acaoConfirmando.desfazer && (copiaDe != null || naFila.some((i) => i.etapa === etapa.chave))) {
      toast('Desfazer precisa de internet e da etapa já enviada.', 'info')
      return
    }
    const osPk = osAtual.op_pk
    const { causa, solucao } = registro
    const material = comMaterial || retirada ? registro.material : []
    const parametros = {
        opDesc: exigeObservacao ? textoFinalizacao(observacao, { ...registro, material }, comCausa, retirada) : observacao,
        registro: exigeObservacao ? { ...(comCausa ? { causa, solucao } : {}), material, roteiro: passos } : undefined,
        // Sinal no iniciar e no finalizar: "antes × depois" na janela de finalizar.
        onuSerial:
          (etapa.chave === 'finalizar' || etapa.chave === 'iniciar') && !acaoConfirmando.desfazer ? onuOs?.sn : undefined,
        // O que o quadro "Antes de finalizar" ainda apontava (vai para a auditoria).
        pendencias:
          etapa.chave === 'finalizar' && !acaoConfirmando.desfazer
            ? pendencias.map((item) => `${item.rotulo}: ${item.detalhe}`)
            : undefined,
    }
    // Sem internet: a etapa fica no aparelho e sai com a hora de agora.
    const guardar = () => {
      try {
        enfileirarEtapa({
          dono: tecnico?.username ?? copiaDasOs()?.dono ?? '',
          ticketPk: pk,
          osPk,
          etapa: etapa.chave,
          cliente: osAtual.client_complete_name ?? '',
          parametros,
        })
      } catch {
        toast('Sem internet e sem espaço para guardar a etapa neste aparelho.')
        return
      }
      toast(`Sem internet: "${etapa.rotulo}" foi salva e será enviada quando a conexão voltar.`, 'info')
      concluir()
    }
    const concluir = () => {
      // Finalizada: descrição e registro já seguiram.
      if (etapa.chave === 'finalizar' && !acaoConfirmando.desfazer) {
        salvarRascunhoFinalizacao(osPk, '')
        esquecerRegistro()
      }
      setAcaoConfirmando(null)
      setObservacaoEtapa('')
    }
    if (!acaoConfirmando.desfazer && (copiaDe != null || !navigator.onLine)) return guardar()
    setExecutandoEtapa(true)
    try {
      if (acaoConfirmando.desfazer) await etapa.desfazer(pk, { opOsPk: osPk, opDesc: observacao })
      else await etapa.marcar(pk, { opOsPk: osPk, ...parametros })
      toast(
        acaoConfirmando.desfazer ? `Etapa "${etapa.rotulo}" desfeita.` : `Etapa "${etapa.rotulo}" confirmada.`,
        'sucesso',
      )
      concluir()
      reler()
    } catch (excecao) {
      if (!acaoConfirmando.desfazer && (ehFalhaDeRede(excecao) || (excecao instanceof ApiError && excecao.status === 0))) return guardar()
      toast(
        excecao instanceof ApiError
          ? excecao.message
          : acaoConfirmando.desfazer
            ? `Não foi possível desfazer "${etapa.rotulo}".`
            : `Não foi possível confirmar "${etapa.rotulo}".`,
      )
    } finally {
      setExecutandoEtapa(false)
    }
  }

  function podeExcluirAnexo(anexo: AnexoDoChamado): boolean {
    const meu = !!anexo.login && anexo.login === tecnico?.username.trim().toLowerCase()
    return !!ticket && !ticket.ticket_date_close && anexo.excluivel && (meu || !!tecnico?.admin) && pode('chamado_excluir')
  }

  async function aoExcluirAnexo() {
    if (!anexoExcluindo || apagandoAnexo) return
    setApagandoAnexo(true)
    try {
      await excluirMensagemTicket(pk, anexoExcluindo.pk)
      toast('Anexo excluído.', 'sucesso')
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível excluir. Verificar a conexão.')
    } finally {
      setAnexoExcluindo(null)
      setApagandoAnexo(false)
      recarregarEventos()
    }
  }

  async function aoSelecionarArquivo(evento: ChangeEvent<HTMLInputElement>) {
    const original = evento.target.files?.[0]
    const daCamera = evento.target === inputCameraRef.current
    evento.target.value = ''
    const passo = daCamera ? passoFotoRef.current : null
    passoFotoRef.current = null
    if (!original) return
    const id = Date.now()
    const previa =
      original.type.startsWith('image/') && !original.type.startsWith('image/svg') ? URL.createObjectURL(original) : null
    if (previa) urlsPreviaRef.current.push(previa)
    const situacao = (nova: AnexoEnviado['situacao'], filaId?: number) =>
      setAnexosEnviados((atuais) => atuais.map((a) => (a.id === id ? { ...a, situacao: nova, filaId } : a)))
    setAnexosEnviados((atuais) => [{ id, nome: original.name, previa, situacao: 'enviando' }, ...atuais])
    setEnviandoAnexo(true)
    // Câmera: carimbo de OS, data, hora e GPS. Galeria e arquivo: só a redução (utils/imagem.ts).
    const carimbada = daCamera ? await prepararFotoDaCamera(original, osAtual?.op_number || osAtual?.op_pk) : null
    const arquivo = carimbada ?? (await comprimirImagem(original))

    // Sem sinal: guarda no aparelho e envia quando a internet voltar.
    async function paraFila() {
      try {
        situacao('fila', await enfileirarAnexo(pk, arquivo))
        if (passo) marcarPasso(passo)
        toast('Sem conexão: o anexo ficou na fila e será enviado quando a conexão voltar.', 'info')
      } catch {
        situacao('erro')
        toast('Sem conexão e não foi possível guardar o anexo. Tente novamente.')
      }
    }

    try {
      if (!navigator.onLine) {
        await paraFila()
        return
      }
      // Anexo vai para o chamado.
      await enviarAnexoTicket(pk, arquivo)
      situacao('enviado')
      if (passo) marcarPasso(passo)
      toast('Anexo enviado.', 'sucesso')
      const doChamado = await recarregarEventos()
      // O Controllr troca o nome do arquivo: a foto é a mais nova deste técnico.
      const minha = doChamado.find((a) => ehImagem(a.nome) && a.login === tecnico?.username.trim().toLowerCase())
      if (passo && minha) marcarPasso(passo, true, minha.pk)
    } catch (excecao) {
      if (ehFalhaDeRede(excecao)) {
        await paraFila()
        return
      }
      situacao('erro')
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível enviar o anexo.')
    } finally {
      setEnviandoAnexo(false)
    }
  }

  /** Etapas do servidor, da cópia e as que aguardam envio. */
  function concluidasDe(os: OrdemServicoDto): boolean[] {
    const naCopia = copiaDe == null ? -1 : ['respondida', 'iniciada', 'finalizada'].indexOf(os.etapa ?? '')
    return ETAPAS.map((e, i) => i <= naCopia || etapaConcluida(eventos, os, e) || naFila.some((f) => f.etapa === e.chave))
  }

  if (!Number.isFinite(pk)) {
    return <p className="detalhe-ordem-status">OS não encontrada.</p>
  }

  // Próxima etapa pendente vira o botão do rodapé.
  const concluidas = osAtual?.op_pk ? concluidasDe(osAtual) : []
  const encerrada = !!(osAtual?.op_date_close || osAtual?.op_date_cancel)
  // Finalizada: o texto já foi para o Controllr; material e recolhidos só mudam desfazendo a etapa.
  const finalizada = concluidas.length > 0 && concluidas.every(Boolean)
  const situacao = cpe
    ? situacaoAgora({ contratoStatus: contrato?.contract_status, online: cpeOnline, rx: onuOs?.omddm_rx_power, motivo: motivoOs })
    : null
  const proximaEtapa =
    osAtual?.op_pk && !encerrada ? ETAPAS.find((_, indice) => situacaoEtapa(concluidas, indice) === 'confirmar') : undefined
  const titulo = osAtual?.task_name?.trim() || ticket?.ticket_title || osAtual?.op_desc?.trim() || `OS #${osAtual?.op_pk ?? pk}`
  const assunto = ticket?.ticket_title?.trim()
  const selo = osAtual ? seloOs(osAtual, etapaAtual(concluidas)) : { texto: '', classe: '' }
  const linkChamado = `/suporte/${pk}${osAtual?.op_pk ? `?os=${osAtual.op_pk}` : ''}`
  // Iniciada nesta tela não conta como atraso.
  const atrasada = !!osAtual && osAtrasada(osAtual) && !concluidas[1]
  const rota = osAtual ? linkRota(endereco, osAtual) : null
  const telefonesOs = separarTelefones(telefone).filter((n) => linkLigar(n))
  const protocolo = ticket?.ticket_protocol ?? osAtual?.ticket_protocol
  // Retirada de equipamento não tem o que conferir na rede.
  const retirada = ehRetirada(osAtual?.task_name)
  const anexos = anexosDoChamado(eventos)
  const temFoto =
    temFotoDoAtendimento(anexos, osAtual ? dataEtapa(eventos, osAtual, ETAPAS[1]) : undefined) ||
    anexosEnviados.some((a) => a.previa && a.situacao === 'enviado')
  const fotoNaFila = anexosEnviados.some((a) => a.previa && a.situacao === 'fila')
  const itensFechamento =
    osAtual && !encerrada && !retirada
      ? verificarFechamento({
          cpe,
          onu: onuOs,
          carregandoOnu,
          online: cpe ? cpeOnline : false,
          clientPk: osAtual.client_pk,
          endereco,
          carregandoCpe,
          carregandoCliente,
          falhaCpe: falhas.cpe,
          falhaOnu: falhas.onu,
          falhaOnline: falhas.online,
          falhaCliente: falhas.cliente,
          temFoto: temFoto || (fotoNaFila ? 'fila' : anexosLidos ? false : null),
          falhaAnexos: falhas.anexos && !anexosLidos,
        })
      : []
  const pendencias = pendenciasFechamento(itensFechamento)
  const comCausa = pedeCausa(osAtual?.task_name)
  const comMaterial = usaMaterial(osAtual?.task_name)
  const passos = anexosLidos
    ? semFotosExcluidas(registro.roteiro, anexos, anexosEnviados.filter((a) => a.situacao !== 'erro').length)
    : registro.roteiro
  const roteiro = osAtual && !encerrada ? montarRoteiro(osAtual.task_name, passos, itensFechamento, onuOs?.omddm_rx_power) : null
  const reincidente = !encerrada && comCausa && anteriores ? avisoReincidente(anteriores.results, anteriores.em_60_dias) : null
  const finalizando = acaoConfirmando?.etapa === 'finalizar' && !acaoConfirmando.desfazer
  // O mesmo texto que confirmarEtapa envia.
  const textoDaOs = finalizando
    ? textoFinalizacao(observacaoEtapa, { ...registro, material: comMaterial || retirada ? registro.material : [] }, comCausa, retirada)
    : ''
  const textoEtapa = acaoConfirmando ? (acaoConfirmando.desfazer ? TEXTO_DESFAZER : TEXTO_ETAPA[acaoConfirmando.etapa]) : null

  return (
    <PullToRefresh aoAtualizar={carregar}>
      <div className="detalhe-ordem-tela tela-entrada">
        <BarraAtendimento
          tela="os"
          dados={
            osAtual
              ? {
                  clientPk: osAtual.client_pk,
                  cliente: osAtual.client_complete_name,
                  ticketPk: pk,
                  osPk: osAtual.op_pk,
                  cpePk: cpe?.pk,
                  pppoe: cpe?.username,
                }
              : { ticketPk: pk }
          }
        />

        {carregando && (
          <div className="detalhe-ordem-card">
            <Skeleton width="60%" height={16} />
            <Skeleton width="40%" height={13} />
          </div>
        )}

        {!carregando && erro && (
          <EstadoErro mensagem={erro} onTentarDeNovo={carregar} />
        )}

        {!carregando && !erro && !osAtual && (
          <div className="detalhe-ordem-card">
            <p className="detalhe-ordem-vazio">Nenhuma OS encontrada para este chamado.</p>
            <Link to={linkChamado} className="detalhe-ordem-chip acao-registro" viewTransition>
              <LuMessageCircle size={16} /> Ver chamado
            </Link>
          </div>
        )}

        {!carregando && !erro && osAtual && (
          <>
            {copiaDe != null && (
              <Aviso tipo="atencao" icone={LuWifiOff} titulo="Sem internet">
                Mostrando a OS salva às {new Date(copiaDe).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. As etapas e as fotos são enviadas quando a conexão voltar.
              </Aviso>
            )}
            <div className="detalhe-ordem-card detalhe-ordem-cabecalho">
              <div className="detalhe-ordem-topo">
                <strong className="detalhe-ordem-titulo">
                  {titulo}
                </strong>
                <span className={`ticket-status-badge ${selo.classe}`}>{selo.texto}</span>
              </div>
              {osAtual.client_complete_name && <span className="detalhe-ordem-subtitulo">{osAtual.client_complete_name}</span>}
              {!encerrada && situacao && <SeloMotivo motivo={situacao} passo />}
              {reincidente && (
                <Aviso tipo="erro" icone={LuRotateCcw} titulo={reincidente.titulo}>
                  {reincidente.texto}
                </Aviso>
              )}
              {ticket?.ticket_desc?.trim() && (
                <div className="detalhe-ordem-problema">
                  <h2>Descrição do problema</h2>
                  <p className="detalhe-ordem-descricao">{ticket.ticket_desc.trim()}</p>
                </div>
              )}
              {osAtual.op_obs?.trim() && (
                <div className="detalhe-ordem-problema">
                  <h2>Observação</h2>
                  <p className="detalhe-ordem-descricao">{osAtual.op_obs.trim()}</p>
                </div>
              )}
              {/* Dados da OS em lista rótulo/valor, uma linha cada (sem quebra). */}
              <dl className="detalhe-ordem-dados">
                {osAtual.op_date_sched && (
                  <>
                    <dt>Agendada</dt>
                    <dd title={`Agendada para ${formatarDataHora(osAtual.op_date_sched)}`}>
                      {atrasada ? (
                        <span className="detalhe-ordem-dado-atraso">{textoAtraso(osAtual.op_date_sched)}</span>
                      ) : (
                        quandoOs(osAtual.op_date_sched)
                      )}
                    </dd>
                  </>
                )}
                {assunto && assunto !== titulo && (
                  <>
                    <dt>Assunto</dt>
                    <dd>{assunto}</dd>
                  </>
                )}
              </dl>
              {osAtual.op_pk && !encerrada && (
                <ol className="detalhe-ordem-passos" aria-label="Etapas da OS">
                  <li className="detalhe-ordem-passo-feito">Agendada</li>
                  {ETAPAS.map((etapa, indice) => (
                    <li
                      key={etapa.chave}
                      className={
                        concluidas[indice]
                          ? 'detalhe-ordem-passo-feito'
                          : proximaEtapa?.chave === etapa.chave
                            ? 'detalhe-ordem-passo-atual'
                            : undefined
                      }
                    >
                      {etapa.rotulo}
                    </li>
                  ))}
                </ol>
              )}
              {/* Ações do topo em grade: mesmo tamanho, ícone sobre o rótulo. */}
              <div className="detalhe-ordem-contato grade-acoes">
                {rota && (
                  <a href={rota} target="_blank" rel="noreferrer" className="acoes-contato-botao acao-ir">
                    <LuNavigation size={22} /> Rota
                  </a>
                )}
                {telefonesOs.length <= 1 && <AcoesContato numero={telefone} />}
                <Link to={linkChamado} className="acoes-contato-botao acao-registro" viewTransition>
                  <LuMessageCircle size={22} /> Chamado
                </Link>
              </div>
              {enderecoPresumido && (
                <p className="detalhe-ordem-aviso" role="status">
                  A OS não informa o endereço. O app mostra o primeiro do cadastro. Verificar com o cliente antes de ir.
                </p>
              )}
              {/* Vários números: fora da grade, uma linha por número (na grade
                  os botões ficavam estreitos e o número cortava). */}
              {telefonesOs.length > 1 && (
                <ul className="detalhe-ordem-telefones">
                  {telefonesOs.map((n) => {
                    const ligar = linkLigar(n)
                    const whatsapp = linkWhatsapp(n)
                    const escrito = formatarTelefone(n)
                    return (
                      <li key={n} className="detalhe-ordem-telefone">
                        <span className="detalhe-ordem-telefone-numero">{escrito}</span>
                        {ligar && (
                          <a href={ligar} className="acoes-contato-botao acao-contato" aria-label={`Ligar ${escrito}`}>
                            <LuPhone size={20} aria-hidden="true" />
                          </a>
                        )}
                        {whatsapp && (
                          <a
                            href={whatsapp}
                            target="_blank"
                            rel="noreferrer"
                            className="acoes-contato-botao acoes-contato-whatsapp acao-contato"
                            aria-label={`WhatsApp ${escrito}`}
                          >
                            <FaWhatsapp size={20} aria-hidden="true" />
                          </a>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
              {(osAtual.op_number || protocolo) && (
                <dl className="detalhe-ordem-numeros">
                  {osAtual.op_number && (
                    <div>
                      <dt>OS</dt>
                      <dd>
                        <button type="button" className="detalhe-ordem-copiar" onClick={() => copiar(String(osAtual.op_number), 'Número da OS')} aria-label={`Copiar número da OS ${osAtual.op_number}`}>
                          {osAtual.op_number} <LuCopy size={14} aria-hidden="true" />
                        </button>
                      </dd>
                    </div>
                  )}
                  {protocolo && (
                    <div>
                      <dt>Protocolo</dt>
                      <dd>
                        <button type="button" className="detalhe-ordem-copiar" onClick={() => copiar(String(protocolo), 'Protocolo')} aria-label={`Copiar protocolo ${protocolo}`}>
                          {protocolo} <LuCopy size={14} aria-hidden="true" />
                        </button>
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>

            <Abas abas={ABAS} ativa={aba} onEscolher={setAba} rotulo="Partes da OS" />

            {aba === 'resumo' && (
              <>
                {!!anteriores?.results.length && <OsAnteriores anteriores={anteriores.results} />}
                {!encerrada && linkWhatsappComTexto(telefone, '') && (
                  <div className="detalhe-ordem-card">
                    <h2>Avisar o cliente</h2>
                    <div className="detalhe-ordem-mensagens">
                      {MENSAGENS_CLIENTE.map((mensagem) => (
                        <a
                          key={mensagem.chave}
                          href={linkWhatsappComTexto(telefone, mensagem.texto(primeiroNome(osAtual.client_complete_name), nomeExibicao(tecnico), retirada, cpeOnline === true)) ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="detalhe-ordem-mensagem acao-contato"
                        >
                          <FaWhatsapp size={18} aria-hidden="true" />
                          {mensagem.rotulo}
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {!encerrada && copiaDe == null && osAtual.op_pk && (
                  <button type="button" className="botao botao-secundario botao-largo detalhe-ordem-apoio" onClick={() => setPedindoApoio(true)}>
                    <LuHandHelping size={18} /> Pedir apoio
                  </button>
                )}

                <div className="detalhe-ordem-card">
                  <h2>Endereço</h2>
                  <p className="detalhe-ordem-linha">{enderecoResumo(endereco ?? osAtual)}</p>
                  {(endereco?.address_completation ?? osAtual.address_completation)?.trim() && (
                    <p className="detalhe-ordem-linha">
                      Complemento: {(endereco?.address_completation ?? osAtual.address_completation)?.trim()}
                    </p>
                  )}
                  {(endereco?.address_province ?? osAtual.address_province) || (endereco?.address_state ?? osAtual.address_state) ? (
                    <p className="detalhe-ordem-linha">
                      {[endereco?.address_province ?? osAtual.address_province, endereco?.address_state ?? osAtual.address_state]
                        .filter(Boolean)
                        .join(' - ')}
                    </p>
                  ) : null}
                  {(endereco?.address_zipcode ?? osAtual.address_zipcode) && (
                    <p className="detalhe-ordem-linha">CEP: {formatarCep(endereco?.address_zipcode ?? osAtual.address_zipcode)}</p>
                  )}
                  {endereco?.address_pk && (
                    <div className="acoes-cartao">
                      {endereco?.address_pk && (
                        <button
                          type="button"
                          className="botao botao-secundario botao-pequeno acao-registro"
                          onClick={() => abrirEndereco(endereco, 'endereco')}
                        >
                          <LuPencil size={16} /> Editar
                        </button>
                      )}
                      <button
                        type="button"
                        className="botao botao-secundario botao-pequeno acao-registro"
                        onClick={() => copiar(enderecoParaCopiar(endereco ?? osAtual), 'Endereço')}
                      >
                        <LuCopy size={16} /> Copiar
                      </button>
                      {endereco?.address_latitude && endereco?.address_longitude ? (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${endereco.address_latitude},${endereco.address_longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="botao botao-secundario botao-pequeno acao-ir"
                        >
                          <LuMapPin size={16} /> Ver no mapa
                        </a>
                      ) : (
                        <button
                          type="button"
                          className="botao botao-secundario botao-pequeno acao-ir"
                          onClick={() => abrirEndereco(endereco, 'localizacao')}
                        >
                          <LuLocateFixed size={16} /> Marcar local
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Nome e Ligar/WhatsApp ficam no cabeçalho; aqui o que falta para o atendimento. */}
                <div className="detalhe-ordem-card">
                  <h2>Cliente e contrato</h2>
                  {telefone && (
                    <div className="detalhe-ordem-linha-campo">
                      <span>Contato</span>
                      <strong>{separarTelefones(telefone).map(formatarTelefone).join(', ') || telefone}</strong>
                    </div>
                  )}
                  <div className="detalhe-ordem-linha-campo">
                    <span>Contrato</span>
                    <strong>{contrato?.contract_number ?? osAtual.contract_number ?? '—'}</strong>
                  </div>
                  <div className="detalhe-ordem-linha-campo">
                    <span>Vencimento</span>
                    <strong>{contrato?.contract_pay_day ? `Dia ${contrato.contract_pay_day}` : '—'}</strong>
                  </div>
                  <div className="detalhe-ordem-linha-campo">
                    <span>Status</span>
                    <strong>{contrato?.contract_status != null ? formatarStatusContrato(contrato.contract_status) : '—'}</strong>
                  </div>
                </div>
              </>
            )}

            {aba === 'conexao' && (
              <>
                <div className="detalhe-ordem-card">
                  <h2>Conexão</h2>
                  {cpe?.pk && <SeloQuedas cpePk={cpe.pk} />}
                  {falhas.cpe && !cpe && <p className="detalhe-ordem-aviso">Não foi possível consultar a conexão. Puxe a tela para atualizar.</p>}
                  {!osAtual.cpe_pk && conexoesPossiveis > 1 && (
                    <p className="detalhe-ordem-aviso">
                      A OS não informa a conexão e há {conexoesPossiveis} possíveis. Verificar se este é o usuário correto.
                    </p>
                  )}
                  <div className="detalhe-ordem-linha-campo">
                    <span>Usuário</span>
                    <div className="detalhe-ordem-campo-valor">
                      <strong>{cpe?.username ?? '—'}</strong>
                      <button onClick={() => copiar(cpe?.username, 'Usuário')} aria-label="Copiar usuário">
                        <LuCopy size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="detalhe-ordem-linha-campo">
                    <span>Senha</span>
                    <div className="detalhe-ordem-campo-valor">
                      <strong className={mostrarSenha ? 'valor-senha' : undefined}>{mostrarSenha ? cpe?.password ?? '—' : '••••••••'}</strong>
                      <button onClick={() => setMostrarSenha((v) => !v)} aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}>
                        {mostrarSenha ? <LuEyeOff size={16} /> : <LuEye size={16} />}
                      </button>
                      <button onClick={() => copiar(cpe?.password, 'Senha')} aria-label="Copiar senha">
                        <LuCopy size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="detalhe-ordem-linha-campo">
                    <span>IP</span>
                    <strong>
                      <IpComAcesso ip={cpe?.v4_ip ?? cpe?.v4_ip_last} porta={cpe?.access_port} />
                    </strong>
                  </div>
                  <div className="detalhe-ordem-linha-campo">
                    <span>MAC</span>
                    <strong>{cpe?.mac ?? cpe?.mac_last ?? '—'}</strong>
                  </div>
                  <div className="detalhe-ordem-linha-campo">
                    <span>CTO</span>
                    <strong>{cpe?.dp_name ?? '—'}</strong>
                  </div>
                  <div className="detalhe-ordem-linha-campo">
                    <span>Porta da CTO</span>
                    <strong>{cpe?.dp_port || '—'}</strong>
                  </div>
                  {(onuOs || carregandoOnu || falhas.onu) && (
                    <div className="detalhe-ordem-linha-campo">
                      <span>Sinal ONU</span>
                      {!onuOs ? (
                        <strong>{carregandoOnu ? 'Consultando…' : 'Não foi possível consultar'}</strong>
                      ) : (
                        <span className={`detalhe-ordem-sinal ${nivelSinalOnu(onuOs?.omddm_rx_power)}`}>
                          {onuOs?.omddm_rx_power != null
                            ? `${formatarDbm(onuOs.omddm_rx_power)} dBm`
                            : TEXTO_SINAL_ONU[nivelSinalOnu(onuOs?.omddm_rx_power)]}
                        </span>
                      )}
                    </div>
                  )}
                  {cpe?.username && (
                    <div className="detalhe-ordem-leitura">
                      <span role="status">
                        {onuOs && falhas.onu && !carregandoOnu ? 'A nova leitura falhou. ' : ''}
                        {onuOs && <LidoHa momento={onuLidaEm} />}
                      </span>
                      <button
                        type="button"
                        className="botao botao-secundario botao-pequeno"
                        disabled={carregandoOnu}
                        aria-busy={carregandoOnu}
                        onClick={() => lerRede(cpe)}
                      >
                        <LuRefreshCw size={16} aria-hidden="true" /> Ler sinal
                      </button>
                    </div>
                  )}
                </div>
                {cpe?.pk && copiaDe == null && <VizinhosCto key={cpe.pk} cpePk={cpe.pk} />}
              </>
            )}

            {aba === 'checklist' && (
              <>
                {roteiro && (
                  <CartaoRoteiro
                    roteiro={roteiro}
                    enviando={enviandoAnexo}
                    onFoto={tirarFoto}
                    onMarcar={marcarPasso}
                    acao={(item) => {
                      const conferido = itensFechamento.find((i) => i.chave === (item.como === 'local' ? 'endereco' : item.como))
                      return conferido && acaoFechamento(conferido)
                    }}
                  />
                )}
                {!roteiro && itensFechamento.length > 0 && (
                  <ProntoParaFechar itens={itensFechamento} acao={(item: ItemFechamento) => acaoFechamento(item)} />
                )}

                {!encerrada && !finalizada && retirada && osAtual.op_pk && (
                  <CartaoRecolhidos ticketPk={pk} osPk={osAtual.op_pk} recolhidos={registro.material} onMudar={mudarRecolhidos} />
                )}
                {!encerrada && !finalizada && comMaterial && (
                  <CartaoMaterial material={registro.material} onMudar={(material) => mudarRegistro({ material })} />
                )}
                {!encerrada && !retirada && copiaDe == null && cpe && osAtual.op_pk && (
                  <Link to={`/os/${pk}/conferir?os=${osAtual.op_pk}`} className="botao botao-secundario botao-largo detalhe-ordem-apoio" viewTransition>
                    <LuClipboardCheck size={18} /> Conferir cadastro
                  </Link>
                )}

                <div className="detalhe-ordem-card">
                  <h2>Anexo</h2>
                  <input ref={inputArquivoRef} type="file" style={{ display: 'none' }} onChange={aoSelecionarArquivo} />
                  <input
                    ref={inputCameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={aoSelecionarArquivo}
                  />
                  <div className="detalhe-ordem-anexo-botoes">
                    <button
                      className="botao botao-primario"
                      disabled={enviandoAnexo}
                      onClick={() => tirarFoto()}
                    >
                      <LuCamera size={20} /> Tirar foto
                    </button>
                    <button aria-busy={enviandoAnexo}
                      className="botao botao-secundario"
                      disabled={enviandoAnexo}
                      onClick={() => inputArquivoRef.current?.click()}
                    >
                      <LuPaperclip size={20} /> {enviandoAnexo ? 'Enviando…' : 'Arquivo'}
                    </button>
                  </div>
                  {falhas.anexos && !anexosLidos && <p className="detalhe-ordem-aviso">Não foi possível consultar os anexos do chamado.</p>}
                  {(anexosEnviados.length > 0 || anexos.length > 0) && (
                    <ul className="detalhe-ordem-anexos">
                      {anexosEnviados.map((anexo) => (
                        <li key={anexo.id} className={`detalhe-ordem-anexo detalhe-ordem-anexo-${anexo.situacao}`}>
                          {anexo.previa ? (
                            <img src={anexo.previa} alt={anexo.nome} className="detalhe-ordem-anexo-previa" />
                          ) : (
                            <span className="detalhe-ordem-anexo-icone">
                              <LuPaperclip size={22} />
                            </span>
                          )}
                          <span className="detalhe-ordem-anexo-nome">{anexo.nome}</span>
                          <span className="detalhe-ordem-anexo-situacao">{TEXTO_SITUACAO_ANEXO[anexo.situacao]}</span>
                        </li>
                      ))}
                      {anexos.slice(0, MAX_ANEXOS).map((anexo) => (
                        <li key={anexo.pk} className="detalhe-ordem-anexo-item">
                          <Link to={linkChamado} className="detalhe-ordem-anexo detalhe-ordem-anexo-enviado" aria-label={`Abrir no chamado: ${anexo.nome}`} viewTransition>
                            {ehImagem(anexo.nome) && !semMiniatura.has(anexo.nome) ? (
                              <img
                                src={`/api/suporte/tickets/${pk}/anexos/${encodeURIComponent(anexo.nome)}`}
                                alt=""
                                loading="lazy"
                                className="detalhe-ordem-anexo-previa"
                                onError={() => setSemMiniatura((atual) => new Set(atual).add(anexo.nome))}
                              />
                            ) : (
                              <span className="detalhe-ordem-anexo-icone">{ehVideo(anexo.nome) ? <LuPlay size={22} /> : <LuPaperclip size={22} />}</span>
                            )}
                            <span className="detalhe-ordem-anexo-nome">{quandoOs(anexo.quando) ?? anexo.nome}</span>
                            <span className="detalhe-ordem-anexo-situacao">No chamado</span>
                          </Link>
                          {podeExcluirAnexo(anexo) && (
                            <button
                              type="button"
                              className="botao-excluir-canto"
                              aria-label={`Excluir anexo ${quandoOs(anexo.quando) ?? anexo.nome}`}
                              onClick={() => setAnexoExcluindo(anexo)}
                            >
                              <LuMinus size={18} strokeWidth={3} aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {anexos.length > MAX_ANEXOS && (
                    <Link to={linkChamado} className="botao botao-secundario botao-pequeno detalhe-ordem-ver-anexos" viewTransition>
                      Ver os {anexos.length} anexos no chamado
                    </Link>
                  )}
                </div>
              </>
            )}

            {aba === 'historico' && (
              <>
                <div className="detalhe-ordem-card">
                  <h2>Histórico das etapas</h2>
                  <div className="detalhe-ordem-etapa-item">
                    <div className="detalhe-ordem-etapa-item-texto">
                      <strong>Agendamento</strong>
                      <span>{osAtual.op_date_sched ? formatarDataHora(osAtual.op_date_sched) : 'Feito pelo escritório'}</span>
                    </div>
                    <span className="detalhe-ordem-etapa-feito">Pronto</span>
                  </div>
                  {(() => {
                    if (!osAtual.op_pk) return null
                    return ETAPAS.map((etapa, indice) => {
                      const data = dataEtapa(eventos, osAtual, etapa)
                      const concluida = concluidas[indice]
                      const situacao = situacaoEtapa(concluidas, indice)
                      // Explica por que a etapa está bloqueada.
                      let subtitulo: string
                      if (concluida && data) {
                        subtitulo = formatarDataHora(data)
                        if (situacao === 'bloqueada') subtitulo += ` · desfaça "${ETAPAS[indice + 1]?.rotulo}" antes`
                      } else if (situacao === 'bloqueada') {
                        subtitulo = `Aguardando "${ETAPAS[indice - 1]?.rotulo}"`
                      } else {
                        subtitulo = 'Ainda não'
                      }
                      return (
                        <div key={etapa.chave} className="detalhe-ordem-etapa-item">
                          <div className="detalhe-ordem-etapa-item-texto">
                            <strong>{etapa.rotulo}</strong>
                            <span>{subtitulo}</span>
                          </div>
                          {/* Confirmar fica na barra fixa do rodapé; aqui só desfazer. */}
                          {concluida && (
                            <button
                              type="button"
                              className="detalhe-ordem-etapa-btn-desfazer"
                              disabled={situacao === 'bloqueada'}
                              onClick={() => !bloquear('os_desfazer') && setAcaoConfirmando({ etapa: etapa.chave, desfazer: true })}
                            >
                              <etapa.Icone size={16} /> Desfazer
                            </button>
                          )}
                        </div>
                      )
                    })
                  })()}
                </div>
              </>
            )}

            {proximaEtapa && (
              <div className="detalhe-ordem-barra-acao">
                <button
                  type="button"
                  className="botao botao-primario botao-bloco detalhe-ordem-barra-botao"
                  onClick={() => {
                    // Finalizar: volta o rascunho salvo neste aparelho, se houver.
                    if (proximaEtapa.chave === 'finalizar' && !observacaoEtapa.trim() && osAtual?.op_pk) {
                      setObservacaoEtapa(lerRascunhoFinalizacao(osAtual.op_pk))
                    }
                    if (proximaEtapa.chave === 'finalizar' && roteiroIncompleto()) return
                    // O reparo pode ter mudado o sinal desde que a tela abriu.
                    if (proximaEtapa.chave === 'finalizar' && copiaDe == null) lerRede(cpe)
                    setAcaoConfirmando({ etapa: proximaEtapa.chave, desfazer: false })
                  }}
                >
                  <proximaEtapa.Icone size={20} /> {proximaEtapa.rotuloMarcar}
                </button>
              </div>
            )}
          </>
        )}

        {acaoConfirmando && (
          <div
            className="detalhe-ordem-modal-fundo folha-fundo"
            onClick={() => {
              // Com texto digitado, tocar fora não fecha (o texto se perderia).
              if (observacaoEtapa.trim()) return
              setAcaoConfirmando(null)
              setObservacaoEtapa('')
            }}
          >
            <div className="detalhe-ordem-modal folha" onClick={(evento) => evento.stopPropagation()}>
              <h2>
                {(() => {
                  const etapa = ETAPAS.find((e) => e.chave === acaoConfirmando.etapa)
                  if (!etapa) return ''
                  return acaoConfirmando.desfazer ? `${etapa.rotuloDesfazer}?` : `${etapa.rotuloMarcar}?`
                })()}
              </h2>
              <p className="detalhe-ordem-modal-texto">{textoEtapa?.instrucao}</p>
              {finalizando && pendencias.length > 0 && (
                <div className="detalhe-ordem-pendencias" role="status">
                  <strong>
                    {pendencias.length === 1 ? '1 item' : `${pendencias.length} itens`} {roteiro ? '' : 'de "Antes de finalizar" '}sem conferir
                  </strong>
                  <ul>
                    {pendencias.map((item) => (
                      <li key={item.chave}>
                        {item.rotulo}: {item.detalhe}
                      </li>
                    ))}
                  </ul>
                  {/* Com roteiro, o quadro "Antes de finalizar" não aparece na aba. */}
                  {!roteiro && (
                    <button
                      type="button"
                      className="botao botao-secundario botao-largo"
                      onClick={() => {
                        // O texto fica no rascunho da finalização.
                        setAcaoConfirmando(null)
                        setAba('checklist')
                      }}
                    >
                      Ver na aba Finalizar
                    </button>
                  )}
                </div>
              )}
              {finalizando && comCausa && (
                <div className="detalhe-ordem-causa">
                  <Opcoes
                    rotulo="Causa"
                    opcoes={CAUSAS}
                    valor={registro.causa}
                    onEscolher={(causa) => mudarRegistro({ causa, solucao: causa === registro.causa ? registro.solucao : null })}
                  />
                  {registro.causa && (
                    <Opcoes rotulo="Solução" opcoes={SOLUCOES[registro.causa] ?? []} valor={registro.solucao} onEscolher={(solucao) => mudarRegistro({ solucao })} />
                  )}
                </div>
              )}
              {finalizando && textoDaOs && (
                <div className="detalhe-ordem-texto-os">
                  <strong>Texto que vai para a OS</strong>
                  <p>{textoDaOs}</p>
                  {(copiaDe != null || !navigator.onLine) && <small>Sem internet: o horário em que foi feita vai junto.</small>}
                </div>
              )}
              <textarea
                aria-label={finalizando ? 'O que foi feito' : 'Observação'}
                value={observacaoEtapa}
                onChange={(e) => {
                  setObservacaoEtapa(e.target.value)
                  if (acaoConfirmando.etapa === 'finalizar' && !acaoConfirmando.desfazer && osAtual?.op_pk) {
                    salvarRascunhoFinalizacao(osAtual.op_pk, e.target.value)
                  }
                }}
                placeholder={textoEtapa?.exemplo}
                rows={3}
              />
              {acaoConfirmando.etapa === 'finalizar' && !acaoConfirmando.desfazer && observacaoEtapa.trim() && (
                <p className="detalhe-ordem-rascunho">Rascunho salvo neste aparelho</p>
              )}
              {acaoConfirmando.etapa === 'finalizar' && !acaoConfirmando.desfazer && osAtual?.op_pk && (
                <SinalAntesDepois ticketPk={pk} opOsPk={osAtual.op_pk} rxAgora={onuOs?.omddm_rx_power} lidoEm={onuLidaEm} lendo={carregandoOnu} falhou={falhas.onu} />
              )}
              <div className="detalhe-ordem-modal-acoes">
                <button
                  className="botao botao-secundario"
                  onClick={() => {
                    setAcaoConfirmando(null)
                    setObservacaoEtapa('')
                  }}
                >
                  Cancelar
                </button>
                <button aria-busy={executandoEtapa}
                  className="botao botao-primario"
                  disabled={executandoEtapa}
                  onClick={confirmarEtapa}
                >
                  {executandoEtapa ? 'Salvando…' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        )}

        {pedindoApoio && osAtual?.op_pk && (
          <PedirApoio
            ticketPk={pk}
            osPk={osAtual.op_pk}
            local={cpe?.dp_name ? `${cpe.dp_name}${cpe.dp_port ? `, porta ${cpe.dp_port}` : ''}` : ''}
            onFechar={() => setPedindoApoio(false)}
          />
        )}

        <ModalConfirmarExclusao
          aberto={anexoExcluindo !== null}
          anexo
          excluindo={apagandoAnexo}
          onCancelar={() => !apagandoAnexo && setAnexoExcluindo(null)}
          onConfirmar={() => void aoExcluirAnexo()}
        />

        {enderecoEditando && (
          <ModalEditarEndereco
            endereco={enderecoEditando}
            abaInicial={abaEnderecoInicial}
            onFechar={() => setEnderecoEditando(null)}
            onSalvo={(atualizado) => {
              setEndereco(atualizado)
              setEnderecoEditando(null)
              toast('Endereço atualizado com sucesso.', 'sucesso')
            }}
          />
        )}
      </div>
    </PullToRefresh>
  )
}

/** key por OS: trocar de OS recomeça o estado. */
export default function DetalheOrdemServico() {
  const { ticketPk } = useParams<{ ticketPk: string }>()
  const [params] = useSearchParams()
  return <DetalheOrdemServicoConteudo key={`${ticketPk}|${params.get('os') ?? ''}`} />
}
