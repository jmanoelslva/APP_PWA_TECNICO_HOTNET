"""Permissões por técnico (Auditoria, Coletor de OLTs), editadas na tela Permissões.

Arquivo JSON em PERMISSOES_PATH. Admin (ADMIN_USUARIOS, só no servidor) tem todos os acessos.
Sem o arquivo, parte de AUDITORIA_USUARIOS e COLETOR_USUARIOS.
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
from typing import Any

from . import config

logger = logging.getLogger(__name__)

ACESSOS = ("coletor", "auditoria")
LIBERA_TODOS = {"*", "todos"}
HISTORICO_MAX = 200

_trava = threading.Lock()
_dados: dict[str, Any] | None = None


def _normalizar(u: str) -> str:
    return u.strip().lower()


def eh_admin(usuario: str) -> bool:
    return _normalizar(usuario) in config.ADMIN_USUARIOS


def _inicial() -> dict[str, Any]:
    """Primeira subida: importa as listas do backend.env."""
    listas = {"coletor": config.COLETOR_USUARIOS, "auditoria": config.AUDITORIA_USUARIOS}
    dados: dict[str, Any] = {"todos": {}, "usuarios": {}, "historico": []}
    for acesso, lista in listas.items():
        dados["todos"][acesso] = bool(lista & LIBERA_TODOS)
        for u in lista - LIBERA_TODOS:
            dados["usuarios"].setdefault(u, {"nome": None})[acesso] = True
    return dados


def _carregar() -> dict[str, Any]:
    global _dados
    if _dados is None:
        try:
            with open(config.PERMISSOES_PATH, encoding="utf-8") as f:
                _dados = json.load(f)
        except FileNotFoundError:
            _dados = _inicial()
            _gravar(_dados)
        except (OSError, ValueError):
            logger.exception("Permissões: não foi possível ler %s; nada liberado", config.PERMISSOES_PATH)
            _dados = {"todos": {}, "usuarios": {}, "historico": []}
    return _dados


def _gravar(dados: dict[str, Any]) -> None:
    caminho = config.PERMISSOES_PATH
    os.makedirs(os.path.dirname(caminho) or ".", exist_ok=True)
    temporario = f"{caminho}.tmp"
    with open(temporario, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
    os.replace(temporario, caminho)


def recarregar() -> None:
    """Esquece o que está em memória (testes)."""
    global _dados
    with _trava:
        _dados = None


def pode(usuario: str, acesso: str) -> bool:
    if eh_admin(usuario):
        return True
    with _trava:
        dados = _carregar()
        if dados["todos"].get(acesso):
            return True
        return bool(dados["usuarios"].get(_normalizar(usuario), {}).get(acesso))


def visto(usuario: str, nome: str | None) -> None:
    """Técnico que entrou no app aparece na lista (grava só quando é novo ou mudou o nome)."""
    u = _normalizar(usuario)
    with _trava:
        dados = _carregar()
        atual = dados["usuarios"].get(u)
        if atual is not None and (not nome or atual.get("nome") == nome) and atual.get("visto"):
            return
        registro = dados["usuarios"].setdefault(u, {"nome": None})
        registro["visto"] = True
        if nome:
            registro["nome"] = nome
        _gravar(dados)


def estado() -> dict[str, Any]:
    with _trava:
        dados = _carregar()
        usuarios = []
        for u, r in sorted(dados["usuarios"].items(), key=lambda par: (par[1].get("nome") or par[0]).lower()):
            usuarios.append({
                "usuario": u,
                "nome": r.get("nome"),
                "admin": eh_admin(u),
                "nunca_entrou": not r.get("visto"),
                **{a: bool(r.get(a)) for a in ACESSOS},
            })
        # Admin sem registro (nunca entrou) também aparece.
        for u in sorted(config.ADMIN_USUARIOS - set(dados["usuarios"])):
            usuarios.append({"usuario": u, "nome": None, "admin": True, "nunca_entrou": True,
                             **{a: True for a in ACESSOS}})
        return {
            "todos": {a: bool(dados["todos"].get(a)) for a in ACESSOS},
            "usuarios": usuarios,
            "historico": list(dados["historico"]),
        }


def alterar(por: str, acesso: str, ligado: bool, usuario: str | None) -> bool:
    """Liga/desliga um acesso de um técnico (ou de todos, com usuario=None). False se já estava assim."""
    if acesso not in ACESSOS:
        raise ValueError("acesso desconhecido")
    with _trava:
        dados = _carregar()
        if usuario is None:
            if bool(dados["todos"].get(acesso)) == ligado:
                return False
            dados["todos"][acesso] = ligado
        else:
            u = _normalizar(usuario)
            if eh_admin(u):
                raise ValueError("admin tem todos os acessos")
            registro = dados["usuarios"].setdefault(u, {"nome": None})
            if bool(registro.get(acesso)) == ligado:
                return False
            registro[acesso] = ligado
        dados["historico"].insert(0, {
            "quando": time.strftime("%Y-%m-%d %H:%M:%S"),
            "por": por,
            "acesso": acesso,
            "alvo": _normalizar(usuario) if usuario else None,
            "ligado": ligado,
        })
        del dados["historico"][HISTORICO_MAX:]
        _gravar(dados)
        return True


def incluir(usuario: str) -> bool:
    """Inclui um técnico que ainda não entrou no app. False se já existe."""
    u = _normalizar(usuario)
    with _trava:
        dados = _carregar()
        if u in dados["usuarios"] or eh_admin(u):
            return False
        dados["usuarios"][u] = {"nome": None}
        _gravar(dados)
        return True
