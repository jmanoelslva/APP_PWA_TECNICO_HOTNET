"""Tela Permissões: só admin (ADMIN_USUARIOS) lê e altera."""
import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .. import permissoes
from ..audit import registrar_auditoria
from ..deps import get_current_session
from ..sessions import TechnicianSession

router = APIRouter(prefix="/permissoes", tags=["permissoes"])

_USUARIO = re.compile(r"^[a-z0-9._@-]{2,64}$")
_NOME = {"coletor": "Coletor de OLTs", "auditoria": "Auditoria"}


def _alvo(acesso: str, usuario: str | None, ligado: bool) -> dict[str, Any]:
    """Formato da Auditoria: técnico alvo e a mudança antes → depois."""
    estado = {True: "Liberado", False: "Sem acesso"}
    return {"permissao_de": usuario or "todos os técnicos",
            "alteracoes": [{"rotulo": _NOME[acesso], "antes": estado[not ligado], "depois": estado[ligado]}]}


def _admin(session: TechnicianSession = Depends(get_current_session)) -> TechnicianSession:
    if not permissoes.eh_admin(session.username):
        raise HTTPException(403, "Só o admin abre Permissões.")
    return session


class Alteracao(BaseModel):
    acesso: Literal["coletor", "auditoria"]
    ligado: bool
    # None = todos os técnicos.
    usuario: str | None = Field(default=None, max_length=64)


class Inclusao(BaseModel):
    usuario: str = Field(max_length=64)
    coletor: bool = False
    auditoria: bool = False


@router.get("")
async def ler(_: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    return permissoes.estado()


@router.put("")
async def alterar(dados: Alteracao, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    try:
        mudou = permissoes.alterar(session.username, dados.acesso, dados.ligado, dados.usuario)
    except ValueError as e:
        raise HTTPException(400, "Admin tem todos os acessos.") from e
    if mudou:
        registrar_auditoria(request, session, "permissao.alterar", _alvo(dados.acesso, dados.usuario, dados.ligado))
    return permissoes.estado()


@router.post("")
async def incluir(dados: Inclusao, request: Request, session: TechnicianSession = Depends(_admin)) -> dict[str, Any]:
    usuario = dados.usuario.strip().lower()
    if not _USUARIO.match(usuario):
        raise HTTPException(422, "Use só letras, números, ponto, hífen, sublinhado ou @.")
    if not permissoes.incluir(usuario):
        raise HTTPException(409, "Esse usuário já está na lista.")
    registrar_auditoria(request, session, "permissao.incluir", {"permissao_de": usuario})
    for acesso in ("coletor", "auditoria"):
        if getattr(dados, acesso) and permissoes.alterar(session.username, acesso, True, usuario):
            registrar_auditoria(request, session, "permissao.alterar", _alvo(acesso, usuario, True))
    return permissoes.estado()
