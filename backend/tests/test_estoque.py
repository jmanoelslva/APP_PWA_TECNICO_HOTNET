"""Estoque do técnico: pedido, abastecimento e baixa da OS, com o Controllr simulado."""

import asyncio
from types import SimpleNamespace
from urllib.parse import parse_qsl

import pytest
from fastapi.testclient import TestClient

from app import audit, avisos, campo_db, config, estoque, permissoes
from app.brbyteapi.controllr import AsyncControllr
from app.deps import get_current_session
from app.main import app
from app.sessions import TechnicianSession

OS = {"op_pk": 1, "ticket_pk": 10, "client_pk": 7, "client_complete_name": "Ana", "task_name": "Suporte Técnico"}
CONECTOR = {"nome": "Conector", "quantidade": 2, "product_pk": 45}


class Controllr:
    """Depósito 1 = escritório, 5 = técnico."""

    def __init__(self):
        self.movimentos = {}
        self.proximo = 100
        self.recusar = set()
        self.perder_resposta = False

    def mover(self, deposito, sinal, produto, quantidade, descricao=""):
        self.proximo += 1
        self.movimentos[self.proximo] = {"control_pk": self.proximo, "storage_pk": deposito, "product_pk": produto,
                                         "valor": sinal * quantidade, "control_desc": descricao}
        return self.movimentos[self.proximo]

    def saldo(self, deposito, produto=45):
        return sum(m["valor"] for m in self.movimentos.values() if (m["storage_pk"], m["product_pk"]) == (deposito, produto))

    async def __call__(self, _api, caminho, body=None):
        c = dict(parse_qsl(body or ""))
        rota = caminho.split("/")[-2] + "/" + caminho.split("/")[-1]
        ok = lambda r: SimpleNamespace(success=True, results=r, total=len(r), errors=None)  # noqa: E731
        if rota in self.recusar:
            return SimpleNamespace(success=False, results=[], total=0, errors=None, message="negado", code=-2)
        if rota == "os/list":
            return ok([dict(OS)])
        if rota == "stock_storage/list":
            return ok([{"storage_pk": n, "storage_name": nome, "storage_active": True} for n, nome in ((1, "ESCRITORIO"), (5, "RAFAEL"))])
        if rota == "stock_product/list_combo":
            produtos = [{"product_pk": pk, "product_name": nome, "product_unit": u}
                        for pk, nome, u in ((45, "Conector", 58), (46, "Cabo drop", 38))]
            if "storage_pk" not in c:
                return ok(produtos)
            d = int(c["storage_pk"])
            passou = {m["product_pk"] for m in self.movimentos.values() if m["storage_pk"] == d}
            return ok([{**p, "product_storage_qnt": str(self.saldo(d, p["product_pk"]))} for p in produtos if p["product_pk"] in passou])
        if rota == "stock_control/transfer":
            q = float(c["control_qnt"])
            return ok([self.mover(int(c["from_storage_pk"]), -1, int(c["product_pk"]), q),
                       self.mover(int(c["to_storage_pk"]), 1, int(c["product_pk"]), q)])
        if rota == "stock_control/create":
            m = self.mover(int(c["storage_pk"]), -1, int(c["product_pk"]), float(c["control_qnt"]), c["control_desc"])
            if self.perder_resposta:
                raise TimeoutError
            return ok([m])
        if rota == "stock_control/delete":
            return ok([self.movimentos.pop(int(c["control_pk"]))])
        if rota == "stock_control/list":
            return ok(list(self.movimentos.values()))
        return ok([])


@pytest.fixture
def controllr(monkeypatch):
    falso = Controllr()

    async def post(self, caminho, body=None):
        return await falso(self, caminho, body)

    monkeypatch.setattr(AsyncControllr, "call_api_post", post)
    falso.mover(1, 1, 45, 100)
    return falso


@pytest.fixture
def entrar(tmp_path, monkeypatch):
    monkeypatch.setattr(audit, "AUDIT_LOG_PATH", str(tmp_path / "logs" / "auditoria.jsonl"))
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})

    def como(usuario, *liberar):
        permissoes.visto(usuario, usuario.capitalize())
        for acao in liberar:
            permissoes.definir_excecao("chefe", usuario, acao, True)
        app.dependency_overrides[get_current_session] = lambda: TechnicianSession("s", usuario, "c", 1, 0)
        return TestClient(app)

    yield como
    app.dependency_overrides.clear()


@pytest.fixture
def com_deposito(entrar, controllr):
    entrar("rafael")
    assert entrar("henrique", "estoque_gerir").put("/estoque/vinculo", json={"tecnico": "rafael", "storage_pk": 5}).status_code == 200
    return entrar


def finalizar(cliente, *material):
    return cliente.post("/os/10/finalizar", json={"op_os_pk": 1, "op_desc": "ok", "registro": {"material": list(material)}})


def baixas():
    return campo_db.linhas("SELECT * FROM estoque_baixas ORDER BY id")


def test_setor_so_com_permissao(entrar, controllr):
    c = entrar("rafael")
    assert c.get("/estoque/setor").status_code == 403
    assert c.post("/estoque/abastecer", json={"tecnico": "rafael", "origem": 1, "itens": [{"product_pk": 45, "quantidade": 1}]}).status_code == 403
    assert c.get("/estoque/meu").json()["deposito"] is None
    assert c.post("/estoque/pedidos", json={"itens": [{"product_pk": 45, "quantidade": 1}]}).status_code == 409


def test_deposito_tem_um_dono(com_deposito, controllr):
    com_deposito("bruno")
    r = com_deposito("henrique").put("/estoque/vinculo", json={"tecnico": "bruno", "storage_pk": 5})
    assert r.status_code == 409 and "Rafael" in r.json()["detail"]


def test_pedido_e_abastecimento(com_deposito, controllr, monkeypatch):
    enviados = []

    async def enviar_para(usuario, aviso):
        enviados.append((usuario, aviso["titulo"]))
        return 1

    monkeypatch.setattr(avisos, "configurado", lambda: True)
    monkeypatch.setattr(avisos, "enviar_para", enviar_para)
    c = com_deposito("rafael")
    itens = [{"product_pk": 45, "quantidade": 10}]
    pk = c.post("/estoque/pedidos", json={"itens": itens}).json()["id"]
    assert c.post("/estoque/pedidos", json={"itens": itens}).status_code == 409
    assert ("henrique", "Pedido de material") in enviados and not any(u == "rafael" for u, _ in enviados)

    h = com_deposito("henrique")
    assert h.get("/estoque/setor").json()["pedidos"][0]["itens"][0]["nome"] == "Conector"
    demais = {"tecnico": "rafael", "origem": 1, "pedido": pk}
    assert "Sem saldo" in h.post("/estoque/abastecer", json={**demais, "itens": [{"product_pk": 45, "quantidade": 101}]}).json()["detail"]
    assert h.post("/estoque/abastecer", json={**demais, "itens": itens}).json()["enviados"] == 1
    assert (controllr.saldo(1), controllr.saldo(5)) == (90, 10)
    assert h.post("/estoque/abastecer", json={**demais, "itens": itens}).status_code == 409
    assert ("rafael", "Material no seu estoque") in enviados

    meu = com_deposito("rafael").get("/estoque/meu").json()
    assert next(i for i in meu["itens"] if i["product_pk"] == 45)["saldo"] == 10
    assert meu["pedidos"][0]["situacao"] == "atendido"


def test_baixa_reenvio_e_desfazer(com_deposito, controllr):
    controllr.mover(5, 1, 45, 10)
    c = com_deposito("rafael", "os_desfazer")
    assert finalizar(c, CONECTOR, {"nome": "Fita", "quantidade": 1}).status_code == 200
    assert controllr.saldo(5) == 8 and [b["nome"] for b in baixas()] == ["Conector"]
    finalizar(c, CONECTOR)
    assert controllr.saldo(5) == 8
    assert c.post("/os/10/desfazer-finalizacao", json={"op_os_pk": 1, "op_desc": "erro"}).status_code == 200
    assert controllr.saldo(5) == 10 and baixas() == []
    finalizar(c, {**CONECTOR, "quantidade": 3})
    assert controllr.saldo(5) == 7


def test_deposito_novo_pode_pedir_qualquer_produto(com_deposito, controllr):
    c = com_deposito("rafael")
    assert [(i["nome"], i["saldo"]) for i in c.get("/estoque/meu").json()["itens"]] == [("Cabo drop", 0), ("Conector", 0)]
    assert c.post("/estoque/pedidos", json={"itens": [{"product_pk": 46, "quantidade": 500}]}).status_code == 200


def test_finaliza_sem_saldo(com_deposito, controllr):
    assert finalizar(com_deposito("rafael"), CONECTOR).status_code == 200
    assert controllr.saldo(5) == -2


def test_sem_permissao_no_controllr_fica_na_fila(com_deposito, controllr):
    controllr.recusar.add("stock_control/create")
    c = com_deposito("rafael")
    assert finalizar(c, CONECTOR).status_code == 200
    assert baixas()[0]["control_pk"] is None and baixas()[0]["erro"]
    assert c.get("/estoque/meu").json()["nao_lancadas"] == 1
    controllr.recusar.clear()
    h = com_deposito("henrique")
    assert len(h.get("/estoque/setor").json()["nao_lancadas"]) == 1
    assert h.post("/estoque/baixas").json()["erros"] == 0
    assert controllr.saldo(5) == -2


def test_resposta_perdida_nao_baixa_duas_vezes(com_deposito, controllr):
    controllr.perder_resposta = True
    finalizar(com_deposito("rafael"), CONECTOR)
    assert controllr.saldo(5) == -2 and baixas()[0]["control_pk"] is None
    controllr.perder_resposta = False
    assert asyncio.run(estoque.processar(AsyncControllr(cookie="c", server_url="http://x"))) == 0
    assert controllr.saldo(5) == -2 and baixas()[0]["control_pk"]


def test_retirada_nao_baixa(com_deposito, controllr, monkeypatch):
    monkeypatch.setitem(OS, "task_name", "Desinstalação Equipamento")
    finalizar(com_deposito("rafael"), CONECTOR)
    assert baixas() == []
