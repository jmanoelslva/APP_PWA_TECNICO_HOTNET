// Projeto da rede (KMZ do servidor): camadas, ramal e comparação com o Controllr.

import type { DpDto, ItemProjetoDto } from '../api/client'
import { distanciaMetros, formatarDistancia } from '../pages/conexao/localizacao'
import { corMaisProxima } from './coresFibra'

export type CamadaRede =
  | 'backbone' | 'derivacao' | 'emendas' | 'splitters' | 'reservas' | 'pop' | 'areas' | 'ctos' | 'outros'

export interface Coordenada {
  lat: number
  lng: number
}

// Ordem da janela de camadas. "ctos" não entra: valem as do Controllr.
export const CAMADAS_REDE: { chave: CamadaRede; rotulo: string; item: string }[] = [
  { chave: 'backbone', rotulo: 'Backbone', item: 'Cabo de backbone' },
  { chave: 'derivacao', rotulo: 'Derivação', item: 'Cabo de derivação' },
  { chave: 'emendas', rotulo: 'Emendas', item: 'Caixa de emenda' },
  { chave: 'splitters', rotulo: 'Splitters', item: 'Splitter de 1º nível' },
  { chave: 'reservas', rotulo: 'Reservas', item: 'Reserva de cabo' },
  { chave: 'pop', rotulo: 'POP', item: 'POP' },
  { chave: 'areas', rotulo: 'Áreas', item: 'Área de atendimento' },
  { chave: 'outros', rotulo: 'Outros', item: 'Outro item do projeto' },
]

const POR_PASTA: Record<string, CamadaRede> = {
  BACKBONE: 'backbone',
  DERIVACAO: 'derivacao',
  CEO: 'emendas',
  CAIXA_DE_EMENDA: 'emendas',
  SPLITTER_1_NIVEL: 'splitters',
  RESERVAS: 'reservas',
  POP: 'pop',
  AREA_DE_ATENDIMENTO: 'areas',
  CTO: 'ctos',
}

export function camadaDe(item: ItemProjetoDto): CamadaRede {
  return POR_PASTA[item.pasta.toUpperCase()] ?? 'outros'
}

/** Nome sem espaço, hífen ou ponto, em minúsculas: "vsj cto 1.3" acha VSJ-CTO-1.3. */
export function normalizarNome(texto: string): string {
  return texto.toLowerCase().replace(/[\s\-_.]/g, '')
}

/** Ramal pelo nome: BDI-CTO-1.4, BDI-H01-12FO-1200M e BDI-SPL-H01 → "BDI-H1". */
export function ramalDe(nome: string | null | undefined): string | null {
  const m = /^([A-Z]+)-(?:CTO-(\d+)\.|(?:SPL-)?H(\d+)(?![\d]))/i.exec(nome ?? '')
  return m ? `${m[1].toUpperCase()}-H${Number(m[2] ?? m[3])}` : null
}

/** "Cabo de derivação · 12 fibras · 1200 m", com o que o nome do cabo informa. */
export function resumoDoItem(item: ItemProjetoDto): string {
  const camada = camadaDe(item)
  const partes = [camada === 'ctos' ? 'CTO' : CAMADAS_REDE.find((c) => c.chave === camada)!.item]
  if (item.tipo === 'linha') {
    const fibras = /(\d+)FO\b/i.exec(item.nome)
    const metros = /-(\d+)M(?:-|$)/i.exec(item.nome)
    if (fibras) partes.push(`${Number(fibras[1])} fibras`)
    if (metros) partes.push(`${Number(metros[1])} m`)
  }
  return partes.join(' · ')
}

export interface Divergencias {
  soNoProjeto: ItemProjetoDto[]
  soNoControllr: DpDto[]
}

/** CTOs que existem em só um dos lados, pelo nome. Lista vazia do Controllr não compara nada. */
export function compararCtos(itens: ItemProjetoDto[], dps: DpDto[]): Divergencias {
  const ctos = itens.filter((i) => camadaDe(i) === 'ctos')
  if (dps.length === 0 || ctos.length === 0) return { soNoProjeto: [], soNoControllr: [] }
  const noControllr = new Set(dps.map((dp) => normalizarNome(dp.name)))
  const noProjeto = new Set(ctos.map((i) => normalizarNome(i.nome)))
  return {
    soNoProjeto: ctos.filter((i) => !noControllr.has(normalizarNome(i.nome))),
    soNoControllr: dps.filter((dp) => !noProjeto.has(normalizarNome(dp.name))),
  }
}

const POSICAO_DIFERENTE_M = 5

export interface DiferencaCto {
  dp: DpDto
  textos: string[]
}

/** CTOs dos dois lados com posição, capacidade ou cor diferente. Sem cor no KMZ = branco. */
export function diferencasCtos(itens: ItemProjetoDto[], dps: DpDto[]): DiferencaCto[] {
  const projeto = new Map(itens.filter((i) => camadaDe(i) === 'ctos').map((i) => [normalizarNome(i.nome), i]))
  const saida: DiferencaCto[] = []
  for (const dp of dps) {
    const item = projeto.get(normalizarNome(dp.name))
    if (!item) continue
    const textos: string[] = []
    if (dp.lat == null || dp.lng == null) textos.push('Sem posição no Controllr')
    else {
      const metros = distanciaMetros(...item.coords[0], dp.lat, dp.lng)
      if (metros > POSICAO_DIFERENTE_M) textos.push(`Posição: ${formatarDistancia(metros)} de diferença`)
    }
    const capacidades = [...(item.descricao ?? '').matchAll(/SPL\s*1:(\d+)/gi)].map((m) => Number(m[1]))
    if (dp.limite != null && capacidades.length > 0 && !capacidades.includes(dp.limite)) {
      textos.push(`Portas: ${capacidades[0]} no projeto, ${dp.limite} no Controllr`)
    }
    const [corProjeto, corControllr] = [corMaisProxima(item.cor || '#ffffff'), corMaisProxima(dp.cor)]
    if (corControllr && corProjeto && corControllr.nome !== corProjeto.nome) {
      textos.push(`Fibra: ${corProjeto.nome} no projeto, ${corControllr.nome} no Controllr`)
    }
    if (textos.length > 0) saida.push({ dp, textos })
  }
  return saida.sort((a, b) => a.dp.name.localeCompare(b.dp.name, 'pt-BR', { numeric: true }))
}

/** Itens do projeto pelo nome, sem as CTOs (a busca já traz as do Controllr). */
export function buscarNoProjeto(itens: ItemProjetoDto[], busca: string, limite = 5): ItemProjetoDto[] {
  const termo = normalizarNome(busca.trim())
  if (termo.length < 2) return []
  return itens.filter((i) => camadaDe(i) !== 'ctos' && normalizarNome(i.nome).includes(termo)).slice(0, limite)
}

/** Ponto do item para centralizar e traçar rota; no cabo, o vértice do meio. */
export function pontoDoItem(item: ItemProjetoDto): Coordenada {
  const [lat, lng] = item.coords[Math.floor((item.coords.length - 1) / 2)]
  return { lat, lng }
}

/** Nome corrido ("bdi cto 3.7") ou só as partes ("bdi 3.7"). */
export function nomeCombina(nome: string, busca: string): boolean {
  if (normalizarNome(nome).includes(normalizarNome(busca))) return true
  const partes = nome.toLowerCase().split(/[\s\-_]+/)
  return busca.trim().toLowerCase().split(/[\s\-_]+/).every((p) => partes.some((parte) => parte.startsWith(p)))
}
