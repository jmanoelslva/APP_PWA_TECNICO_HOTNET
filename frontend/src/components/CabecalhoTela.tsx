import type { IconType } from 'react-icons'
import { LuArrowLeft } from 'react-icons/lu'
import { useLocation, useNavigate } from 'react-router-dom'
import { comAlpha } from '../utils/cores'
import { idxHistorico, telaAnterior } from '../utils/navegacaoAbas'
import './CabecalhoTela.css'

interface Props {
  icone: IconType
  cor: string
  titulo: string
}

/** Voltar (fora das telas de aba; no iPhone não há botão do sistema), ícone na cor da área e título. */
export default function CabecalhoTela({ icone: Icone, cor, titulo }: Props) {
  const navigate = useNavigate()
  const anterior = telaAnterior(useLocation().pathname)
  return (
    <header className="cabecalho-tela">
      {anterior && (
        <button
          type="button"
          className="cabecalho-tela-voltar"
          aria-label="Voltar"
          onClick={() => (idxHistorico() > 0 ? navigate(-1) : navigate(anterior, { replace: true, viewTransition: true }))}
        >
          <LuArrowLeft size={22} aria-hidden="true" />
        </button>
      )}
      <span className="cabecalho-tela-icone" style={{ background: comAlpha(cor, 14), color: cor }}>
        <Icone size={20} />
      </span>
      <h1>{titulo}</h1>
    </header>
  )
}
