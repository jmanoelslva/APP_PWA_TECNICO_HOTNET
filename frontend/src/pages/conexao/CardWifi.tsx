import { useState } from 'react'
import { FaWhatsapp } from 'react-icons/fa'
import { LuEye, LuEyeOff, LuQrCode, LuSave } from 'react-icons/lu'
import { ApiError, atualizarWifiCpe, type CpeDto } from '../../api/client'
import ModalQrWifi from '../../components/ModalQrWifi'
import { useToast } from '../../components/Toast/useToast'
import { OPCOES_CRIPTOGRAFIA_WIFI } from '../../utils/formatacao'
import { juntarWifi, mensagemWifi, separarWifi } from '../../utils/wifiQr'
import CartaoConexao from './CartaoConexao'

/** Wi-Fi do roteador: criptografia (0 Nenhum, 1 WEP, 2 WPA, 3 EAP) e campo único "SSID | SENHA" gravado na senha
 *  do Wi-Fi do Controllr, com QR Code e envio pelo WhatsApp. Nenhum = só o SSID. */
export default function CardWifi({
  cpe,
  onAtualizado,
}: {
  cpe: CpeDto
  onAtualizado: (parcial: Partial<CpeDto>) => void
}) {
  const { toast } = useToast()
  // Sem valor, assume Nenhum.
  const [wifiTipo, setWifiTipo] = useState(cpe.wifi_encryption_type != null ? String(cpe.wifi_encryption_type) : '0')
  const [wifiSenha, setWifiSenha] = useState(cpe.wifi_encryption_password ?? '')
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [qrAberto, setQrAberto] = useState(false)
  const semCriptografia = wifiTipo === '0'
  // O QR e o WhatsApp usam o que está gravado, não o que está sendo digitado.
  const salvo = separarWifi(cpe.wifi_encryption_password)
  const nomeSalvo = salvo.rede
  const senhaSalva = semCriptografia ? '' : salvo.senha

  async function salvar() {
    if (!cpe.pk) return
    setSalvando(true)
    try {
      const { rede, senha } = separarWifi(wifiSenha)
      const senhaParaEnviar = juntarWifi(rede, semCriptografia ? '' : senha)
      const tipo = wifiTipo.trim() ? Number(wifiTipo.trim()) : undefined
      await atualizarWifiCpe(cpe.pk, {
        wifi_encryption_type: tipo,
        wifi_encryption_password: senhaParaEnviar,
      })
      setWifiSenha(senhaParaEnviar)
      onAtualizado({ wifi_encryption_type: tipo, wifi_encryption_password: senhaParaEnviar })
      toast('Wi-Fi do CPE atualizado.', 'sucesso')
    } catch (excecao) {
      toast(excecao instanceof ApiError ? excecao.message : 'Não foi possível atualizar o Wi-Fi.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <CartaoConexao titulo="Wi-Fi do roteador">
      <div className="conexao-campo">
        <span>Tipo de criptografia</span>
        <select
          className="conexao-input"
          value={wifiTipo}
          onChange={(e) => setWifiTipo(e.target.value)}
        >
          {OPCOES_CRIPTOGRAFIA_WIFI.map((opcao) => (
            <option key={opcao.valor} value={opcao.valor}>
              {opcao.rotulo}
            </option>
          ))}
        </select>
      </div>
      <div className="conexao-campo">
        <label htmlFor="wifi-rede-senha">Rede e senha (SSID | SENHA)</label>
        <div className="conexao-campo-valor">
          <input
            id="wifi-rede-senha"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="conexao-input"
            type={mostrarSenha ? 'text' : 'password'}
            value={wifiSenha}
            onChange={(e) => setWifiSenha(e.target.value)}
            placeholder={semCriptografia ? 'ex.: CASA_MARIA_5G' : 'ex.: CASA_MARIA_5G | senha123'}
          />
          <button
            onClick={() => setMostrarSenha((v) => !v)}
            aria-label={mostrarSenha ? 'Ocultar senha do Wi-Fi' : 'Mostrar senha do Wi-Fi'}
          >
            {mostrarSenha ? <LuEyeOff size={16} /> : <LuEye size={16} />}
          </button>
        </div>
      </div>
      <button aria-busy={salvando}
        className="botao botao-secundario botao-pequeno botao-largo"
        onClick={salvar}
        disabled={salvando}
      >
        <LuSave size={16} /> {salvando ? 'Salvando…' : 'Salvar Wi-Fi'}
      </button>
      {/* Para o cliente: conectar pela câmera ou receber os dados no WhatsApp (com o que está salvo). */}
      {nomeSalvo && (
        <div className="acoes-cartao">
          <button type="button" className="botao botao-secundario acao-rede" onClick={() => setQrAberto(true)}>
            <LuQrCode size={20} /> QR Code
          </button>
          <a
            className="botao botao-secundario acao-contato"
            href={`https://wa.me/?text=${encodeURIComponent(mensagemWifi(nomeSalvo, senhaSalva))}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <FaWhatsapp size={20} /> Enviar
          </a>
        </div>
      )}
      <ModalQrWifi aberto={qrAberto} rede={nomeSalvo} senha={senhaSalva} onFechar={() => setQrAberto(false)} />
    </CartaoConexao>
  )
}
