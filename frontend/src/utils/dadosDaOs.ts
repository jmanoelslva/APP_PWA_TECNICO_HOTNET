import type { ContratoDto, EnderecoDto, OrdemServicoDto } from '../api/client'

type Endereco = Pick<EnderecoDto, 'address' | 'address_number' | 'address_neighborhood'>

function chave(e: Endereco): string {
  return [e.address, e.address_number, e.address_neighborhood]
    .map((v) => (v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim())
    .join('|')
}

/** Endereço da OS no cadastro: pelo código, depois pelo texto. Sem achar, vale o texto da OS (null).
    Só a OS sem endereço nenhum usa o primeiro do cadastro, marcado como presumido. */
export function escolherEndereco(os: OrdemServicoDto, enderecos: EnderecoDto[]): { endereco: EnderecoDto | null; presumido: boolean } {
  const temTexto = !!os.address?.trim()
  const daOs =
    (os.address_pk != null ? enderecos.find((e) => e.address_pk === os.address_pk) : undefined) ??
    (temTexto ? enderecos.find((e) => chave(e) === chave(os)) : undefined)
  if (daOs) return { endereco: daOs, presumido: false }
  if (temTexto || enderecos.length === 0) return { endereco: null, presumido: false }
  return { endereco: enderecos[0], presumido: true }
}

/** Contrato da OS; sem contrato na OS, só quando o cliente tem um único. */
export function escolherContrato(os: OrdemServicoDto, contratos: ContratoDto[]): ContratoDto | null {
  if (os.contract_pk != null) return contratos.find((c) => c.contract_pk === os.contract_pk) ?? null
  return contratos.length === 1 ? contratos[0] : null
}
