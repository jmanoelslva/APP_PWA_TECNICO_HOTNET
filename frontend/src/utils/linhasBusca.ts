import type { BuscaClienteResultado, CpeDto, OnuDto } from '../api/client'
import { formatarDocumento } from './formatacao'

const juntar = (partes: unknown[]) => partes.filter(Boolean).join(' · ')

export const nomeDoResultado = (r: BuscaClienteResultado) =>
  r.cliente.client_complete_name ?? r.cliente.client_name ?? `Cliente #${r.client_pk}`

/** Segunda linha de cada resultado da busca (Início e Buscar). */
export const detalheOnu = (onu: OnuDto) =>
  juntar([
    onu.client_name || 'Sem cliente',
    onu.olt_name,
    [onu.slot, onu.pon, onu.id].every((v) => v != null) && `${onu.slot}/${onu.pon}:${onu.id}`,
  ])

export const detalheConexao = (cpe: CpeDto) =>
  juntar([cpe.client_complete_name, cpe.contract_number != null && `Contrato ${cpe.contract_number}`, cpe.dp_name && `CTO ${cpe.dp_name}`])

export function detalheCliente(r: BuscaClienteResultado, comContratos = false): string {
  const contratos = [...new Set(r.cpes.map((c) => c.contract_number ?? c.contract_pk).filter(Boolean))]
  return juntar([
    r.cliente.client_doc1 && formatarDocumento(r.cliente.client_doc1),
    r.cpes.length === 1 ? '1 conexão' : `${r.cpes.length} conexões`,
    comContratos && contratos.length > 0 && `${contratos.length === 1 ? 'Contrato' : 'Contratos'}\u00a0${contratos.join(', ')}`,
  ])
}
