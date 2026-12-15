import type { IconType } from 'react-icons'
import { LuCable, LuCircleHelp, LuCpu, LuNetwork, LuPlugZap, LuRouter, LuUnplug } from 'react-icons/lu'
import type { MotivoOffline, TipoMotivo } from '../../utils/motivoOffline'
import './SeloMotivo.css'

export const ICONE_MOTIVO: Record<TipoMotivo, IconType> = {
  pon: LuNetwork,
  energia: LuPlugZap,
  sinal: LuCable,
  omcc: LuCpu,
  pppoe: LuRouter,
  sem_onu: LuUnplug,
  outro: LuCircleHelp,
}

/** Motivo provável do offline; `passo` mostra o que verificar. */
export default function SeloMotivo({ motivo, passo = false }: { motivo: MotivoOffline; passo?: boolean }) {
  const Icone = ICONE_MOTIVO[motivo.tipo]
  return (
    <div className={`selo-motivo motivo-${motivo.tipo}`}>
      <span className="selo-motivo-titulo">
        <Icone size={16} aria-hidden="true" />
        {motivo.titulo}
      </span>
      {passo && <span className="selo-motivo-passo">{motivo.passo}</span>}
    </div>
  )
}
