"""Projeto da rede (KMZ/KML) para o mapa da CTO. Lido uma vez por versão do arquivo; o app recebe o projeto inteiro."""

import io
import json
import os
import re
import shutil
import zipfile
from datetime import datetime
from typing import Any
from xml.etree import ElementTree

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from .. import config, permissoes, projeto_kmz
from ..audit import registrar_auditoria
from ..deps import AuthContext, get_auth_context, get_current_session
from ..sessions import TechnicianSession
from .dp import listar_dps

router = APIRouter(prefix="/mapa", tags=["mapa"])

_KML = "{http://www.opengis.net/kml/2.2}"
_cache: dict[str, Any] = {"chave": None, "itens": []}

# Envio do admin: arquivo e .kml aberto (contra zip que se expande sem limite).
TAMANHO_MAXIMO = 10 * 1024**2
KML_MAXIMO = 60 * 1024**2
# A descrição do POP traz gerência e VLAN da OLT: não sai do servidor.
_PASTAS_SEM_DESCRICAO = {"POP"}
_LINHA_SENSIVEL = re.compile(r"\d{1,3}(?:\.\d{1,3}){3}|\b(?:vlan|senha|password|passwd|usu[aá]rio|user|login)\b|_VLAN_", re.IGNORECASE)


def _rede(session: TechnicianSession = Depends(get_current_session)) -> TechnicianSession:
    if not permissoes.pode(session.username, "tela_rede"):
        raise HTTPException(403, f"Bloqueado pelo administrador: {permissoes.NOME['tela_rede']}.")
    return session


@router.get("/projeto")
async def projeto(_sessao: TechnicianSession = Depends(_rede)) -> dict[str, Any]:
    """Projeto completo, só para quem tem a tela Rede óptica."""
    caminho = config.MAPA_PROJETO_PATH
    if not caminho or not os.path.isfile(caminho):
        raise HTTPException(status_code=404, detail="Projeto da rede não configurado neste servidor.")
    try:
        itens = _itens_do_projeto(caminho)
    except (OSError, zipfile.BadZipFile, ElementTree.ParseError, ValueError):
        raise HTTPException(status_code=500, detail="Não foi possível ler o projeto da rede.")
    atualizado = datetime.fromtimestamp(os.path.getmtime(caminho)).strftime("%Y-%m-%d %H:%M:%S")
    return {"success": True, "results": itens, "atualizado_em": atualizado}


@router.get("/projeto/arquivo")
async def baixar_projeto(request: Request, ctx: AuthContext = Depends(get_auth_context)) -> Response:
    """KMZ do servidor já com os dados do Controllr nas CTOs (só admin). O arquivo do servidor não muda."""
    if not permissoes.eh_admin(ctx.session.username):
        raise HTTPException(403, "Só o admin baixa o projeto da rede.")
    caminho = config.MAPA_PROJETO_PATH
    if not caminho or not os.path.isfile(caminho):
        raise HTTPException(status_code=404, detail="Projeto da rede não configurado neste servidor.")
    dps = (await listar_dps(ctx))["results"]
    try:
        with open(caminho, "rb") as arquivo:
            original = arquivo.read()
        cores = {i["nome"]: i["cor"] for i in ler_projeto(original) if i["pasta"].upper() == "CTO"}
        conteudo, ajustes = projeto_kmz.com_controllr(original, dps, cores)
        # Confere o que vai sair: nada pode sumir do projeto.
        if len(ler_projeto(conteudo)) != len(ler_projeto(original)) + ajustes["nova"]:
            raise ValueError("contagem diferente")
    except (OSError, zipfile.BadZipFile, ElementTree.ParseError, ValueError):
        raise HTTPException(500, "Não foi possível montar o arquivo do projeto.")
    registrar_auditoria(request, ctx.session, "mapa.projeto_baixar", {"tamanho": len(conteudo), **ajustes})
    return Response(
        conteudo,
        media_type="application/vnd.google-earth.kmz",
        headers={"Content-Disposition": 'attachment; filename="HOTNET.kmz"', "X-Ajustes": json.dumps(ajustes), "Cache-Control": "no-store"},
    )


@router.put("/projeto")
async def enviar_projeto(
    request: Request, session: TechnicianSession = Depends(get_current_session)
) -> dict[str, Any]:
    """Troca o KMZ do servidor (só admin). Corpo = o arquivo cru; o anterior fica ao lado, com .anterior."""
    if not permissoes.eh_admin(session.username):
        raise HTTPException(403, "Só o admin atualiza o projeto da rede.")
    conteudo = bytearray()
    async for pedaco in request.stream():
        conteudo += pedaco
        if len(conteudo) > TAMANHO_MAXIMO:
            raise HTTPException(413, f"Arquivo maior que {TAMANHO_MAXIMO // 1024**2} MB.")
    try:
        itens = ler_projeto(bytes(conteudo))
    except (zipfile.BadZipFile, ElementTree.ParseError, ValueError, NotImplementedError, RuntimeError):
        raise HTTPException(400, "Arquivo inválido. Envie o KMZ ou KML exportado do Google Earth.")
    if not itens:
        raise HTTPException(400, "O arquivo não tem cabos nem caixas.")
    caminho = config.MAPA_PROJETO_PATH
    parcial = f"{caminho}.parcial"
    try:
        with open(parcial, "wb") as saida:
            saida.write(conteudo)
        if os.path.isfile(caminho):
            shutil.copyfile(caminho, f"{caminho}.anterior")
        os.replace(parcial, caminho)
    except OSError:
        raise HTTPException(500, "Não foi possível gravar o projeto no servidor.")
    registrar_auditoria(request, session, "mapa.projeto", {"tamanho": len(conteudo), "itens": len(itens)})
    return {"success": True, "itens": len(itens)}


def _itens_do_projeto(caminho: str) -> list[dict[str, Any]]:
    chave = (caminho, os.path.getmtime(caminho))
    if _cache["chave"] != chave:
        with open(caminho, "rb") as arquivo:
            _cache["itens"] = ler_projeto(arquivo.read())
        _cache["chave"] = chave
    return _cache["itens"]


def ler_projeto(conteudo: bytes) -> list[dict[str, Any]]:
    """KMZ (zip com um .kml dentro) ou KML puro."""
    if conteudo[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(conteudo)) as kmz:
            nomes = [n for n in kmz.namelist() if n.lower().endswith(".kml")]
            if not nomes:
                raise ValueError("KMZ sem arquivo .kml")
            # doc.kml é o principal por convenção; senão, o primeiro.
            principal = next((n for n in nomes if n.lower().endswith("doc.kml")), nomes[0])
            if kmz.getinfo(principal).file_size > KML_MAXIMO:
                raise ValueError("KML grande demais")
            conteudo = kmz.read(principal)
    return ler_kml(conteudo)


def ler_kml(conteudo: bytes) -> list[dict[str, Any]]:
    # KML não usa DTD; entidades internas serviriam só para estourar a memória.
    if b"<!DOCTYPE" in conteudo or b"<!ENTITY" in conteudo:
        raise ValueError("KML com DTD")
    raiz = ElementTree.fromstring(conteudo)
    # Alguns exportadores não usam namespace — tira de todas as tags.
    for elemento in raiz.iter():
        if isinstance(elemento.tag, str) and elemento.tag.startswith(_KML):
            elemento.tag = elemento.tag[len(_KML):]
    cores = _cores_dos_estilos(raiz)
    itens: list[dict[str, Any]] = []
    _percorrer(raiz, "", cores, itens)
    return itens


def _cores_dos_estilos(raiz: ElementTree.Element) -> dict[str, str]:
    cores: dict[str, str] = {}
    for estilo in raiz.iter("Style"):
        cor = _cor_do_estilo(estilo)
        if estilo.get("id") and cor:
            cores[estilo.get("id", "")] = cor
    # StyleMap: usa o estilo "normal" (o "highlight" é só ao passar o mouse).
    for mapa in raiz.iter("StyleMap"):
        for par in mapa.iter("Pair"):
            if (par.findtext("key") or "").strip() == "normal":
                alvo = (par.findtext("styleUrl") or "").strip().lstrip("#")
                if mapa.get("id") and alvo in cores:
                    cores[mapa.get("id", "")] = cores[alvo]
    return cores


def _cor_do_estilo(estilo: ElementTree.Element) -> str | None:
    for caminho in ("LineStyle/color", "PolyStyle/color", "IconStyle/color"):
        cor = cor_kml(estilo.findtext(caminho))
        if cor:
            return cor
    return None


def cor_kml(valor: str | None) -> str | None:
    """KML guarda a cor como aabbggrr; o navegador quer #rrggbb."""
    texto = (valor or "").strip().lstrip("#")
    if len(texto) != 8:
        return None
    try:
        int(texto, 16)
    except ValueError:
        return None
    return f"#{texto[6:8]}{texto[4:6]}{texto[2:4]}".lower()


def _percorrer(elemento: ElementTree.Element, pasta: str, cores: dict[str, str], itens: list[dict[str, Any]]) -> None:
    for filho in elemento:
        if filho.tag in ("Document", "Folder"):
            nome = (filho.findtext("name") or "").strip()
            _percorrer(filho, nome or pasta, cores, itens)
        elif filho.tag == "Placemark":
            itens.extend(_itens_do_placemark(filho, pasta, cores))


def _itens_do_placemark(placemark: ElementTree.Element, pasta: str, cores: dict[str, str]) -> list[dict[str, Any]]:
    nome = (placemark.findtext("name") or "").strip()
    estilo = placemark.find("Style")
    cor = _cor_do_estilo(estilo) if estilo is not None else None
    if not cor:
        cor = cores.get((placemark.findtext("styleUrl") or "").strip().lstrip("#"))
    base = {"nome": nome, "pasta": pasta, "cor": cor}
    descricao = "" if pasta.upper() in _PASTAS_SEM_DESCRICAO else limpar_descricao(placemark.findtext("description"))
    if descricao:
        base["descricao"] = descricao
    itens = []
    for geometria in placemark.iter():
        if geometria.tag == "Point":
            coords = coordenadas(geometria.findtext("coordinates"))
            if coords:
                itens.append({**base, "tipo": "ponto", "coords": coords[:1]})
        elif geometria.tag == "LineString":
            coords = coordenadas(geometria.findtext("coordinates"))
            if len(coords) >= 2:
                itens.append({**base, "tipo": "linha", "coords": coords})
        elif geometria.tag == "Polygon":
            coords = coordenadas(geometria.findtext("outerBoundaryIs/LinearRing/coordinates"))
            if len(coords) >= 3:
                itens.append({**base, "tipo": "poligono", "coords": coords})
    return itens


def limpar_descricao(texto: str | None) -> str:
    """Texto do projeto sem HTML e sem linha de acesso a equipamento; "VEMELHO" é erro de digitação recorrente."""
    linhas = re.sub(r"<[^>]+>", "\n", texto or "").replace(" | ", "\n").splitlines()
    limpas = [" ".join(linha.split()) for linha in linhas if not _LINHA_SENSIVEL.search(linha)]
    junto = re.sub(r"\n{3,}", "\n\n", "\n".join(limpas)).strip()
    return re.sub(r"\bVEMELHO\b", "VERMELHO", junto)


def coordenadas(texto: str | None) -> list[list[float]]:
    """ "lng,lat[,alt] lng,lat[,alt] ..." do KML -> [[lat, lng], ...]."""
    pontos = []
    for trecho in (texto or "").split():
        partes = trecho.split(",")
        if len(partes) < 2:
            continue
        try:
            lng, lat = float(partes[0]), float(partes[1])
        except ValueError:
            continue
        pontos.append([round(lat, 7), round(lng, 7)])
    return pontos

