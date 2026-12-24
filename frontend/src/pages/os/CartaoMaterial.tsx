import { useState } from 'react'
import { LuMinus, LuPlus, LuScanBarcode } from 'react-icons/lu'
import type { ItemMaterial } from '../../api/campo'
import { Cartao, Folha, Item } from '../../components/Campo'
import LeitorCodigoBarras from '../../components/LeitorCodigoBarras'
import { MATERIAIS, mudarQuantidade } from '../../utils/registroOs'

/** Material usado na OS; entra no texto da finalização. */
export default function CartaoMaterial({ material, onMudar }: { material: ItemMaterial[]; onMudar: (material: ItemMaterial[]) => void }) {
  const [outro, setOutro] = useState<{ codigo?: string } | null>(null)
  const [lendo, setLendo] = useState(false)
  const linhas = [
    ...MATERIAIS,
    ...material
      .filter((m) => !MATERIAIS.some((p) => p.nome === m.nome))
      .map((m) => ({ nome: m.nome, detalhe: m.codigo ?? '', unidade: m.unidade, passo: 1 })),
  ]
  return (
    <Cartao titulo="Material usado">
      <ul className="campo-lista">
        {linhas.map(({ nome, detalhe, unidade, passo }) => {
          const quantidade = material.find((m) => m.nome === nome)?.quantidade ?? 0
          const somar = (n: number) => onMudar(mudarQuantidade(material, nome, unidade, n))
          return (
            <Item key={nome} titulo={nome} detalhe={detalhe}>
              <span className="campo-quantidade">
                <button type="button" className="campo-mini" disabled={quantidade === 0} aria-label={`Diminuir ${nome}`} onClick={() => somar(-passo)}>
                  <LuMinus size={20} />
                </button>
                <strong aria-live="polite">{quantidade}{unidade && ` ${unidade}`}</strong>
                <button type="button" className="campo-mini" aria-label={`Aumentar ${nome}`} onClick={() => somar(passo)}>
                  <LuPlus size={20} />
                </button>
              </span>
            </Item>
          )
        })}
      </ul>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={() => setOutro({})}>
          <LuPlus size={18} /> Outro item
        </button>
        <button type="button" className="botao botao-secundario" onClick={() => setLendo(true)}>
          <LuScanBarcode size={18} /> Ler código
        </button>
      </div>
      <p className="campo-nota">Os itens entram no texto da finalização.</p>
      {lendo && (
        <LeitorCodigoBarras
          onDetectado={(codigo) => {
            setLendo(false)
            setOutro({ codigo: codigo.trim().slice(0, 60) })
          }}
          onFechar={() => setLendo(false)}
        />
      )}
      {outro && (
        <FolhaItem
          codigo={outro.codigo}
          // Etiqueta lida costuma ser da ONU.
          nomeInicial={outro.codigo ? 'ONU' : ''}
          onFechar={() => setOutro(null)}
          onIncluir={(item) => {
            onMudar([...material.filter((m) => m.nome !== item.nome), item])
            setOutro(null)
          }}
        />
      )}
    </Cartao>
  )
}

export function FolhaItem({
  titulo = 'Outro item',
  codigo,
  nomeInicial = '',
  onFechar,
  onIncluir,
}: {
  titulo?: string
  codigo?: string
  nomeInicial?: string
  onFechar: () => void
  onIncluir: (item: ItemMaterial) => void
}) {
  const [nome, setNome] = useState(nomeInicial)
  const [quantidade, setQuantidade] = useState('1')
  const numero = Number(quantidade.replace(',', '.'))
  const valido = nome.trim().length > 1 && numero > 0 && numero <= 10_000
  return (
    <Folha titulo={titulo} travada={!!nome.trim()} onFechar={onFechar}>
      {codigo && <p className="campo-texto">Código lido: {codigo}</p>}
      <label>
        <span className="campo-rotulo">Item</span>
        <input className="campo" value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="ex.: Roteador, fonte 12 V" />
      </label>
      <label>
        <span className="campo-rotulo">Quantidade</span>
        <input className="campo" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
      </label>
      <div className="campo-par">
        <button type="button" className="botao botao-secundario" onClick={onFechar}>Cancelar</button>
        <button
          type="button"
          className="botao botao-primario"
          disabled={!valido}
          onClick={() => onIncluir({ nome: nome.trim(), quantidade: numero, unidade: '', ...(codigo ? { codigo } : {}) })}
        >
          Incluir
        </button>
      </div>
    </Folha>
  )
}
