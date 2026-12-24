"""KMZ do projeto com os dados do Controllr nas CTOs: posição, portas, cor da fibra e CTO nova. Não altera o arquivo do servidor."""

import copy
import io
import math
import re
import zipfile
from collections import Counter
from typing import Any
from xml.etree import ElementTree

_KML = "http://www.opengis.net/kml/2.2"
_POSICAO_DIFERENTE_M = 1
_CTO = re.compile(r"^([A-Z]+-CTO-\d+)\.\d+$", re.IGNORECASE)
_PORTAS = re.compile(r"(SPL\s*1:)(\d+)", re.IGNORECASE)

ElementTree.register_namespace("", _KML)
ElementTree.register_namespace("gx", "http://www.google.com/kml/ext/2.2")
ElementTree.register_namespace("atom", "http://www.w3.org/2005/Atom")


def _chave(nome: str | None) -> str:
    return re.sub(r"[\s\-_.]", "", nome or "").lower()


def _metros(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    return math.hypot((lat1 - lat2) * 111320, (lng1 - lng2) * 111320 * math.cos(math.radians(lat1)))


def _cor_kml(cor: str | None) -> str | None:
    """#rrggbb do Controllr -> aabbggrr do KML."""
    m = re.fullmatch(r"#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})", (cor or "").strip().lower())
    return f"ff{m[3]}{m[2]}{m[1]}" if m else None


class _Kml:
    def __init__(self, conteudo: bytes, cores: dict[str, str | None]) -> None:
        self.raiz = ElementTree.fromstring(conteudo)
        self.ns = self.raiz.tag[: self.raiz.tag.index("}") + 1] if self.raiz.tag.startswith("{") else ""
        self.estilos = {e.get("id") for e in self.raiz.iter() if e.get("id")}
        self.cores = cores
        self.resumo: Counter[str] = Counter()

    def texto(self, item: ElementTree.Element, campo: str) -> str:
        return (item.findtext(f"{self.ns}{campo}") or "").strip()

    def ctos(self) -> list[tuple[ElementTree.Element, ElementTree.Element]]:
        """(pasta, CTO) de cada ponto das pastas CTO."""
        return [
            (pasta, item)
            for pasta in self.raiz.iter(f"{self.ns}Folder")
            if self.texto(pasta, "name").upper() == "CTO"
            for item in pasta.findall(f"{self.ns}Placemark")
            if item.find(f"{self.ns}Point") is not None
        ]

    def mover(self, item: ElementTree.Element, lat: float, lng: float) -> bool:
        coordenadas = item.find(f"{self.ns}Point/{self.ns}coordinates")
        try:
            lng0, lat0 = (float(v) for v in (coordenadas.text or "").strip().split(",")[:2])
        except (AttributeError, ValueError):
            return False
        if _metros(lat0, lng0, lat, lng) <= _POSICAO_DIFERENTE_M:
            return False
        coordenadas.text = f"{lng},{lat},0"
        # Câmera salva apontaria para o lugar antigo.
        for camera in item.findall(f"{self.ns}LookAt"):
            item.remove(camera)
        return True

    def ajustar_portas(self, item: ElementTree.Element, limite: int | None) -> bool:
        descricao = item.find(f"{self.ns}description")
        achados = _PORTAS.findall(descricao.text or "") if descricao is not None else []
        # Dois splitters na mesma caixa: a soma não diz qual mudou.
        if not limite or len(achados) != 1 or int(achados[0][1]) == limite:
            return False
        descricao.text = _PORTAS.sub(rf"\g<1>{limite}", descricao.text)
        return True

    def pintar(self, item: ElementTree.Element, atual: str, cor: str | None) -> bool:
        kml = _cor_kml(cor)
        # Sem cor no KMZ = branco (ícone sem tinta).
        if not kml or (_cor_kml(self.cores.get(atual)) or "ffffffff") == kml:
            return False
        for antigo in item.findall(f"{self.ns}Style"):
            item.remove(antigo)
        pronto = f"cto_fibra_{kml}"
        url = item.find(f"{self.ns}styleUrl")
        if pronto in self.estilos and url is not None:
            url.text = f"#{pronto}"
            return True
        estilo = ElementTree.Element(f"{self.ns}Style")
        ElementTree.SubElement(ElementTree.SubElement(estilo, f"{self.ns}IconStyle"), f"{self.ns}color").text = kml
        # Ordem do KML: Style vem antes da geometria.
        item.insert(list(item).index(item.find(f"{self.ns}Point")), estilo)
        return True


def com_controllr(conteudo: bytes, dps: list[dict[str, Any]], cores: dict[str, str | None]) -> tuple[bytes, dict[str, int]]:
    """KMZ pronto para o Google Earth e quantas CTOs mudaram em cada campo. `cores` = cor atual de cada CTO no projeto."""
    outros: list[tuple[str, bytes]] = []
    principal = "doc.kml"
    if conteudo[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(conteudo)) as kmz:
            nomes = [n for n in kmz.namelist() if n.lower().endswith(".kml")]
            principal = next((n for n in nomes if n.lower().endswith("doc.kml")), nomes[0])
            outros = [(n, kmz.read(n)) for n in kmz.namelist() if n != principal]
            conteudo = kmz.read(principal)
    kml = _Kml(conteudo, cores)
    por_nome: dict[str, list[tuple[ElementTree.Element, ElementTree.Element]]] = {}
    por_ramal: dict[str, tuple[ElementTree.Element, ElementTree.Element]] = {}
    for pasta, item in kml.ctos():
        nome = kml.texto(item, "name")
        por_nome.setdefault(_chave(nome), []).append((pasta, item))
        if ramal := _CTO.match(nome):
            por_ramal[ramal[1].upper()] = (pasta, item)
    for dp in dps:
        achados = por_nome.get(_chave(dp["name"]), [])
        # Nome repetido no projeto: não dá para saber qual é.
        if len(achados) > 1:
            continue
        tem_posicao = dp.get("lat") is not None and dp.get("lng") is not None
        if achados:
            item = achados[0][1]
            modelo = kml.texto(item, "name")
        else:
            ramal = _CTO.match(dp["name"])
            vizinha = por_ramal.get(ramal[1].upper()) if ramal else None
            if vizinha is None or not tem_posicao:
                kml.resumo["fora"] += 1
                continue
            # Cópia da CTO vizinha: herda o ícone e a cor dela até ser pintada.
            item = copy.deepcopy(vizinha[1])
            modelo = kml.texto(item, "name")
            cores[dp["name"]] = dp.get("cor") or cores.get(modelo)
            item.find(f"{kml.ns}name").text = dp["name"]
            descricao = item.find(f"{kml.ns}description")
            if descricao is not None:
                descricao.text = f"SPL 1:{dp['limite']}" if dp.get("limite") else ""
            vizinha[0].insert(list(vizinha[0]).index(vizinha[1]) + 1, item)
            por_ramal[ramal[1].upper()] = (vizinha[0], item)
        mudou = {
            "posicao": tem_posicao and kml.mover(item, dp["lat"], dp["lng"]),
            "portas": kml.ajustar_portas(item, dp.get("limite")),
            "cor": kml.pintar(item, modelo, dp.get("cor")),
        }
        if achados:
            kml.resumo.update(k for k, v in mudou.items() if v)
        else:
            kml.resumo["nova"] += 1
    saida = io.BytesIO()
    with zipfile.ZipFile(saida, "w", zipfile.ZIP_DEFLATED) as kmz:
        kmz.writestr(principal, ElementTree.tostring(kml.raiz, encoding="utf-8", xml_declaration=True))
        for nome, dados in outros:
            kmz.writestr(nome, dados)
    return saida.getvalue(), {k: kml.resumo[k] for k in ("posicao", "portas", "cor", "nova", "fora")}
