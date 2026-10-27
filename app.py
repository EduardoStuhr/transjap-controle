from contextlib import contextmanager, asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
import hashlib
import hmac
import os
import secrets
import sqlite3

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import HTMLResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from pydantic import BaseModel, Field, field_validator


# ---------- Banco de dados ----------

DB_PATH = Path(__file__).with_name("nexodesk.db")
security = HTTPBasic()

STATUSES = ("aberto", "em_atendimento", "aguardando", "concluido")
TRANSITIONS = {
    "aberto": {"em_atendimento"},
    "em_atendimento": {"aguardando", "concluido"},
    "aguardando": {"em_atendimento"},
    "concluido": {"aberto"},
}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@contextmanager
def database():
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode(), bytes.fromhex(salt), 300_000
    ).hex()


def event(connection, ticket_id, actor, message):
    connection.execute(
        """
        INSERT INTO events(ticket_id, actor, message, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (ticket_id, actor, message, now()),
    )


def initialize():
    with database() as connection:
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS customers (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                contact TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                name TEXT NOT NULL,
                role TEXT NOT NULL
                    CHECK(role IN ('gestor', 'tecnico', 'cliente')),
                customer_id INTEGER REFERENCES customers(id),
                salt TEXT NOT NULL,
                password_hash TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id INTEGER NOT NULL REFERENCES customers(id),
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                priority TEXT NOT NULL
                    CHECK(priority IN ('baixa', 'normal', 'alta', 'urgente')),
                status TEXT NOT NULL DEFAULT 'aberto'
                    CHECK(status IN (
                        'aberto', 'em_atendimento', 'aguardando', 'concluido'
                    )),
                technician_id INTEGER REFERENCES users(id),
                resolution TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ticket_id INTEGER NOT NULL REFERENCES tickets(id),
                actor TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_tickets_customer
                ON tickets(customer_id);

            CREATE INDEX IF NOT EXISTS idx_tickets_technician
                ON tickets(technician_id);

            CREATE INDEX IF NOT EXISTS idx_events_ticket
                ON events(ticket_id);
        """)

        # A carga inicial acontece apenas em um banco novo.
        if connection.execute("SELECT COUNT(*) FROM users").fetchone()[0]:
            return

        connection.executemany(
            "INSERT INTO customers VALUES (?, ?, ?)",
            [
                (1, "Mercado Aurora", "compras@aurora.example"),
                (2, "Escritório Horizonte", "contato@horizonte.example"),
                (3, "Escola Caminhos", "secretaria@caminhos.example"),
            ],
        )

        initial_password = os.environ.get(
            "NEXODESK_INITIAL_PASSWORD", "Treino@2026"
        )

        accounts = [
            (1, "gestor", "Marina Costa", "gestor", None),
            (2, "tecnico", "Lucas Almeida", "tecnico", None),
            (3, "tecnica", "Beatriz Lima", "tecnico", None),
            (4, "cliente", "Ana — Mercado Aurora", "cliente", 1),
            (5, "cliente2", "Paulo — Escritório Horizonte", "cliente", 2),
        ]

        for user_id, username, name, role, customer_id in accounts:
            salt = secrets.token_hex(16)
            connection.execute(
                "INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    user_id, username, name, role, customer_id,
                    salt, password_hash(initial_password, salt),
                ),
            )

        examples = [
            (
                1, "Impressora do caixa não imprime",
                "A impressora do caixa 2 está ligada, mas não imprime recibos.",
                "urgente", "aberto", None, "",
            ),
            (
                2, "Computador reinicia durante o expediente",
                "O computador da recepção reinicia após alguns minutos de uso.",
                "alta", "em_atendimento", 2, "",
            ),
            (
                3, "Projetor sem imagem",
                "O projetor da sala 4 liga, mas não reconhece a entrada HDMI.",
                "normal", "aguardando", 3, "",
            ),
            (
                1, "Troca de teclado",
                "O teclado do setor administrativo possui teclas sem resposta.",
                "baixa", "concluido", 2,
                "Teclado substituído e funcionamento validado com a cliente.",
            ),
            (
                2, "Rede lenta na sala de reuniões",
                "As videoconferências apresentam interrupções durante a manhã.",
                "alta", "aberto", None, "",
            ),
        ]

        for customer_id, title, description, priority, status, tech, resolution in examples:
            cursor = connection.execute(
                """
                INSERT INTO tickets(
                    customer_id, title, description, priority, status,
                    technician_id, resolution, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    customer_id, title, description, priority, status,
                    tech, resolution, now(), now(),
                ),
            )
            event(
                connection, cursor.lastrowid, "Carga de demonstração",
                "Atendimento fictício importado para treinamento.",
            )


@asynccontextmanager
async def lifespan(app):
    initialize()
    yield


app = FastAPI(
    title="NexoDesk — Atlas Assistência Técnica",
    description="Ambiente local de treinamento. Todos os dados iniciais são fictícios.",
    version="1.0.0",
    lifespan=lifespan,
)


# ---------- Autenticação e permissões ----------

def current_user(credentials: HTTPBasicCredentials = Depends(security)):
    with database() as connection:
        user = connection.execute(
            "SELECT * FROM users WHERE username = ?",
            (credentials.username,),
        ).fetchone()

    if not user or not hmac.compare_digest(
        user["password_hash"],
        password_hash(credentials.password, user["salt"]),
    ):
        raise HTTPException(
            401, "Usuário ou senha incorretos.",
            headers={"WWW-Authenticate": "Basic"},
        )

    return {
        key: user[key]
        for key in ("id", "username", "name", "role", "customer_id")
    }


def visible_ticket(connection, ticket_id, user):
    ticket = connection.execute(
        "SELECT * FROM tickets WHERE id = ?", (ticket_id,)
    ).fetchone()

    if not ticket:
        raise HTTPException(404, "Chamado não encontrado.")

    if user["role"] == "cliente" and ticket["customer_id"] != user["customer_id"]:
        raise HTTPException(404, "Chamado não encontrado.")

    if user["role"] == "tecnico" and ticket["technician_id"] != user["id"]:
        raise HTTPException(404, "Chamado não encontrado.")

    return ticket


# ---------- Contratos da API ----------

class TicketCreate(BaseModel):
    customer_id: int | None = None
    title: str = Field(min_length=5, max_length=120)
    description: str = Field(min_length=1, max_length=5000)
    priority: Literal["baixa", "normal", "alta", "urgente"] = "normal"

    @field_validator("title", "description", mode="before")
    @classmethod
    def trim_text(cls, value):
        return value.strip() if isinstance(value, str) else value


class TicketUpdate(BaseModel):
    version: int = Field(ge=1)
    status: Literal["aberto", "em_atendimento", "aguardando", "concluido"]
    priority: Literal["baixa", "normal", "alta", "urgente"]
    technician_id: int | None = None
    resolution: str = Field(default="", max_length=5000)

    @field_validator("resolution", mode="before")
    @classmethod
    def trim_resolution(cls, value):
        return value.strip() if isinstance(value, str) else value


class CommentCreate(BaseModel):
    text: str = Field(min_length=1, max_length=2000)

    @field_validator("text", mode="before")
    @classmethod
    def trim_comment(cls, value):
        return value.strip() if isinstance(value, str) else value


# ---------- Endpoints ----------

@app.get("/api/me")
def me(user=Depends(current_user)):
    return user


@app.get("/api/catalog")
def catalog(user=Depends(current_user)):
    with database() as connection:
        if user["role"] == "cliente":
            customers = connection.execute(
                "SELECT * FROM customers WHERE id = ?",
                (user["customer_id"],),
            ).fetchall()
        else:
            customers = connection.execute(
                "SELECT * FROM customers ORDER BY name"
            ).fetchall()

        technicians = connection.execute(
            "SELECT id, name FROM users WHERE role = 'tecnico' ORDER BY name"
        ).fetchall()

    return {
        "customers": [dict(row) for row in customers],
        "technicians": [dict(row) for row in technicians],
    }


@app.get("/api/tickets")
def list_tickets(
    q: str = "",
    status: Literal["aberto", "em_atendimento", "aguardando", "concluido"] | None = None,
    user=Depends(current_user),
):
    query = """
        SELECT t.*, c.name AS customer_name, u.name AS technician_name
        FROM tickets t
        JOIN customers c ON c.id = t.customer_id
        LEFT JOIN users u ON u.id = t.technician_id
        WHERE 1 = 1
    """
    params = []

    if user["role"] == "cliente":
        query += " AND t.customer_id = ?"
        params.append(user["customer_id"])
    elif user["role"] == "tecnico":
        query += " AND t.technician_id = ?"
        params.append(user["id"])

    if status:
        query += " AND t.status = ?"
        params.append(status)

    query += " ORDER BY t.updated_at DESC, t.id DESC"

    with database() as connection:
        rows = [dict(row) for row in connection.execute(query, params)]

    term = q.strip().casefold()
    return [
        row for row in rows
        if not term or term in (
            f"{row['id']} {row['title']} {row['description']} "
            f"{row['customer_name']}"
        ).casefold()
    ]


@app.post("/api/tickets", status_code=201)
def create_ticket(data: TicketCreate, user=Depends(current_user)):
    if user["role"] == "tecnico":
        raise HTTPException(403, "A abertura é feita pelo cliente ou gestor.")

    customer_id = (
        user["customer_id"] if user["role"] == "cliente"
        else data.customer_id
    )

    with database() as connection:
        if not connection.execute(
            "SELECT id FROM customers WHERE id = ?", (customer_id,)
        ).fetchone():
            raise HTTPException(422, "Selecione um cliente válido.")

        cursor = connection.execute(
            """
            INSERT INTO tickets(
                customer_id, title, description, priority,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                customer_id, data.title, data.description,
                data.priority, now(), now(),
            ),
        )
        event(connection, cursor.lastrowid, user["name"], "Chamado aberto.")
        return {"id": cursor.lastrowid}


@app.get("/api/tickets/{ticket_id}")
def ticket_detail(ticket_id: int, user=Depends(current_user)):
    with database() as connection:
        ticket = dict(visible_ticket(connection, ticket_id, user))
        events = connection.execute(
            "SELECT * FROM events WHERE ticket_id = ? ORDER BY id",
            (ticket_id,),
        ).fetchall()
        ticket["events"] = [dict(row) for row in events]
        return ticket


@app.patch("/api/tickets/{ticket_id}")
def update_ticket(
    ticket_id: int, data: TicketUpdate, user=Depends(current_user)
):
    if user["role"] == "cliente":
        raise HTTPException(403, "Clientes podem acompanhar e comentar.")

    with database() as connection:
        # Serializa a leitura e a atualização para evitar perda de alterações.
        connection.execute("BEGIN IMMEDIATE")
        old = visible_ticket(connection, ticket_id, user)

        if data.version != old["version"]:
            raise HTTPException(
                409, "Outro usuário alterou o chamado. Reabra-o antes de salvar."
            )

        if user["role"] == "tecnico":
            if (
                data.technician_id != old["technician_id"]
                or data.priority != old["priority"]
            ):
                raise HTTPException(
                    403, "Somente o gestor altera prioridade e responsável."
                )

        if data.technician_id is not None:
            technician = connection.execute(
                "SELECT id FROM users WHERE id = ? AND role = 'tecnico'",
                (data.technician_id,),
            ).fetchone()
            if not technician:
                raise HTTPException(422, "Técnico inválido.")

        if data.status != old["status"]:
            if data.status not in TRANSITIONS[old["status"]]:
                raise HTTPException(422, "Transição de status não permitida.")
            if old["status"] == "concluido" and user["role"] != "gestor":
                raise HTTPException(403, "Somente o gestor reabre chamados.")

        if data.status != "aberto" and data.technician_id is None:
            raise HTTPException(422, "Atribua um técnico ao atendimento.")

        if data.status == "concluido" and len(data.resolution) < 10:
            raise HTTPException(
                422, "Descreva a solução com pelo menos 10 caracteres."
            )

        changes = []
        for field in ("status", "priority", "technician_id", "resolution"):
            value = getattr(data, field)
            if value != old[field]:
                if field == "resolution":
                    changes.append("Solução atualizada")
                else:
                    changes.append(f"{field}: {old[field]} → {value}")

        if not changes:
            return {"ok": True, "version": old["version"]}

        connection.execute(
            """
            UPDATE tickets
            SET status = ?, priority = ?, technician_id = ?,
                resolution = ?, updated_at = ?, version = version + 1
            WHERE id = ?
            """,
            (
                data.status, data.priority, data.technician_id,
                data.resolution, now(), ticket_id,
            ),
        )
        event(connection, ticket_id, user["name"], "; ".join(changes))
        return {"ok": True, "version": old["version"] + 1}


@app.post("/api/tickets/{ticket_id}/comments", status_code=201)
def add_comment(
    ticket_id: int, data: CommentCreate, user=Depends(current_user)
):
    with database() as connection:
        visible_ticket(connection, ticket_id, user)
        event(connection, ticket_id, user["name"], data.text)
        connection.execute(
            "UPDATE tickets SET updated_at = ? WHERE id = ?",
            (now(), ticket_id),
        )
    return {"ok": True}


# ---------- Interface web ----------

PAGE = r"""
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>NexoDesk | Atlas Assistência</title>
<style>
:root{font-family:Segoe UI,Arial,sans-serif;color:#18243b;background:#f1f4f9}
*{box-sizing:border-box}
body{margin:0}
header{background:#10213e;color:white;padding:20px 5%;
display:flex;align-items:center;justify-content:space-between;gap:20px}
header strong{font-size:24px}
header small{display:block;color:#c3d1e9;margin-top:4px}
main{max-width:1200px;margin:auto;padding:28px 20px}
h1{font-size:28px;margin-top:0}
h2{font-size:21px}
p{line-height:1.5}
.panel,.metric{background:white;border:1px solid #dce3ee;border-radius:12px;padding:22px}
.login{max-width:440px;margin:40px auto}
label{display:block;font-size:14px;font-weight:600;margin:12px 0 6px}
input,select,textarea,button{font:inherit}
input,select,textarea{width:100%;padding:11px;border:1px solid #bbc7d8;
border-radius:7px;background:white;color:#18243b}
textarea{min-height:100px;resize:vertical}
button{cursor:pointer;border:0;border-radius:7px;padding:11px 16px;
background:#245bdd;color:white;font-weight:600}
button.secondary{background:#e8eef8;color:#193c79}
button:disabled{opacity:.6;cursor:wait}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:20px 0}
.metric b{display:block;font-size:28px;margin-top:6px}
.metric span,.muted{color:#53627a}
.filters{display:grid;grid-template-columns:2fr 1fr auto;gap:12px;margin:20px 0}
.tablewrap{overflow:auto}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;padding:15px 10px;border-bottom:1px solid #e4eaf3}
th{color:#53627a}
.badge{display:inline-block;padding:5px 8px;background:#eaf0fb;border-radius:5px}
.urgent{background:#fee6e6;color:#9f2222}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.history{padding:14px 0;border-bottom:1px solid #e4eaf3}
.history p{white-space:pre-wrap;overflow-wrap:anywhere}
.description{white-space:pre-wrap;overflow-wrap:anywhere}
#notice{position:sticky;top:0;background:#fff2ca;color:#624500;
padding:15px 5%;z-index:5}
[hidden]{display:none!important}
footer{font-size:14px;color:#53627a;padding:20px;text-align:center}
@media(max-width:700px){
.metrics{grid-template-columns:1fr 1fr}
.grid,.filters{grid-template-columns:1fr}
header{align-items:flex-start;flex-direction:column}
}
</style>
</head>
<body>
<header>
<div><strong>NexoDesk</strong><small>Atlas Assistência Técnica</small></div>
<div id="identity"></div>
</header>
<div id="notice" role="alert" hidden></div>
<main>
<section id="login" class="panel login">
<h1>Acessar atendimento</h1>
<p class="muted">Entre com sua conta para acompanhar os chamados.</p>
<form id="loginForm">
<label for="username">Usuário</label>
<input id="username" autocomplete="username" required>
<label for="password">Senha</label>
<input id="password" type="password" autocomplete="current-password" required>
<div class="actions"><button>Entrar</button></div>
</form>
</section>

<section id="workspace" hidden>
<div class="actions">
<button class="secondary" id="homeButton">Chamados</button>
<button id="newButton">Novo chamado</button>
<button class="secondary" id="logoutButton">Sair</button>
</div>
<div id="content"></div>
</section>
</main>
<footer>Ambiente de treinamento • Empresas e contas fictícias</footer>

<script>
let authorization = '';
let user = null;
let catalog = null;
let activeTicket = null;
const statuses = ['aberto','em_atendimento','aguardando','concluido'];
const priorities = ['baixa','normal','alta','urgente'];
const labels = {
aberto:'Aberto',em_atendimento:'Em atendimento',
aguardando:'Aguardando',concluido:'Concluído',
baixa:'Baixa',normal:'Normal',alta:'Alta',urgente:'Urgente'
};
const el = id => document.getElementById(id);
const escapeHtml = value => String(value ?? '').replace(
/[&<>"']/g, character => (
{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]
));
const date = value => new Date(value).toLocaleString('pt-BR');
const options = (values,selected) => values.map(value =>
`<option value="${value}" ${value===selected?'selected':''}>${labels[value]}</option>`
).join('');

function notice(message){
el('notice').textContent=message;
el('notice').hidden=false;
}

async function api(path,method='GET',body){
const response=await fetch('/api'+path,{
method,
headers:{
'Authorization':authorization,
...(body?{'Content-Type':'application/json'}:{})
},
...(body?{body:JSON.stringify(body)}:{})
});
const result=await response.json();
if(!response.ok){
const detail=Array.isArray(result.detail)
?result.detail.map(item=>item.loc.join('.')+': '+item.msg).join('; ')
:result.detail;
throw new Error(detail||'Não foi possível concluir a operação.');
}
return result;
}

function run(action){
el('notice').hidden=true;
return Promise.resolve().then(action).catch(error=>notice(error.message));
}

el('loginForm').onsubmit=event=>{
event.preventDefault();
run(async()=>{
const raw=el('username').value+':'+el('password').value;
authorization='Basic '+btoa(
Array.from(new TextEncoder().encode(raw),byte=>String.fromCharCode(byte)).join('')
);
try{
user=await api('/me');
catalog=await api('/catalog');
}catch(error){
authorization='';
throw error;
}
el('password').value='';
el('identity').textContent=user.name+' • '+user.role;
el('login').hidden=true;
el('workspace').hidden=false;
el('newButton').hidden=user.role==='tecnico';
await dashboard();
});
};

el('logoutButton').onclick=()=>{
authorization='';user=null;catalog=null;activeTicket=null;
el('identity').textContent='';
el('content').replaceChildren();
el('workspace').hidden=true;
el('login').hidden=false;
el('notice').hidden=true;
};

el('homeButton').onclick=()=>run(dashboard);
el('newButton').onclick=()=>newTicket();

async function dashboard(){
activeTicket=null;
const tickets=await api('/tickets');
el('content').innerHTML=`
<h1 style="margin-top:24px">Central de chamados</h1>
<p class="muted">Atendimentos disponíveis para o seu perfil.</p>
<div class="metrics">${statuses.map(status=>`
<div class="metric"><span>${labels[status]}</span>
<b>${tickets.filter(ticket=>ticket.status===status).length}</b></div>
`).join('')}</div>
<form id="filters" class="filters">
<input id="query" aria-label="Buscar chamados" placeholder="Buscar por assunto, cliente ou número">
<select id="statusFilter" aria-label="Filtrar por status">
<option value="">Todos os status</option>${options(statuses,'')}
</select>
<button>Filtrar</button>
</form>
<div class="panel tablewrap">
<table><thead><tr>
<th>Número / assunto</th><th>Cliente</th><th>Prioridade</th>
<th>Status</th><th>Responsável</th><th></th>
</tr></thead><tbody id="rows"></tbody></table>
<p id="empty" hidden>Nenhum chamado encontrado.</p>
</div>`;
renderRows(tickets);
el('filters').onsubmit=event=>{
event.preventDefault();
run(async()=>{
const params=new URLSearchParams({q:el('query').value});
if(el('statusFilter').value)params.set('status',el('statusFilter').value);
renderRows(await api('/tickets?'+params));
});
};
}

function renderRows(tickets){
el('empty').hidden=tickets.length>0;
el('rows').innerHTML=tickets.map(ticket=>`
<tr>
<td><b>#${ticket.id}</b><br>${escapeHtml(ticket.title)}</td>
<td>${escapeHtml(ticket.customer_name)}</td>
<td><span class="badge ${ticket.priority==='urgente'?'urgent':''}">
${labels[ticket.priority]}</span></td>
<td>${labels[ticket.status]}</td>
<td>${escapeHtml(ticket.technician_name||'Não atribuído')}</td>
<td><button class="secondary" data-open="${ticket.id}">Abrir</button></td>
</tr>`).join('');
el('rows').querySelectorAll('[data-open]').forEach(button=>{
button.onclick=()=>run(()=>openTicket(Number(button.dataset.open)));
});
}

function newTicket(){
el('content').innerHTML=`
<h1 style="margin-top:24px">Novo chamado</h1>
<form id="createForm" class="panel">
<label for="customer">Cliente</label>
<select id="customer">${catalog.customers.map(customer=>`
<option value="${customer.id}">${escapeHtml(customer.name)}</option>
`).join('')}</select>
<label for="title">Assunto</label>
<input id="title" minlength="5" maxlength="120" required>
<label for="description">Descrição do problema</label>
<textarea id="description" maxlength="5000" required></textarea>
<label for="priority">Prioridade</label>
<select id="priority">${options(priorities,'normal')}</select>
<div class="actions"><button id="createButton">Abrir chamado</button></div>
</form>`;
el('createForm').onsubmit=event=>{
event.preventDefault();
run(async()=>{
el('createButton').disabled=true;
try{
const result=await api('/tickets','POST',{
customer_id:Number(el('customer').value),
title:el('title').value,
description:el('description').value,
priority:el('priority').value
});
await openTicket(result.id);
}catch(error){
if(el('createButton'))el('createButton').disabled=false;
throw error;
}
});
};
}

async function openTicket(id){
const ticket=await api('/tickets/'+id);
activeTicket=ticket;
const manager=user.role==='gestor';
const staff=user.role!=='cliente';
const customer=catalog.customers.find(item=>item.id===ticket.customer_id);
const technician=catalog.technicians.find(item=>item.id===ticket.technician_id);
el('content').innerHTML=`
<h1 style="margin-top:24px">#${ticket.id} — ${escapeHtml(ticket.title)}</h1>
<p class="muted">${escapeHtml(customer?.name||'')} •
Aberto em ${date(ticket.created_at)}</p>
<div class="grid">
<section class="panel">
<h2>Atendimento</h2>
<p class="description">${escapeHtml(ticket.description)}</p>
${staff?`
<form id="updateForm">
<label for="editStatus">Status</label>
<select id="editStatus">${options(statuses,ticket.status)}</select>
<label for="editPriority">Prioridade</label>
<select id="editPriority" ${manager?'':'disabled'}>
${options(priorities,ticket.priority)}</select>
<label for="editTechnician">Responsável</label>
<select id="editTechnician" ${manager?'':'disabled'}>
<option value="">Não atribuído</option>
${catalog.technicians.map(item=>`
<option value="${item.id}" ${item.id===ticket.technician_id?'selected':''}>
${escapeHtml(item.name)}</option>`).join('')}
</select>
<label for="resolution">Diagnóstico e solução</label>
<textarea id="resolution" maxlength="5000">${escapeHtml(ticket.resolution)}</textarea>
<div class="actions"><button id="saveButton">Salvar alterações</button></div>
</form>`:`
<p><b>Status:</b> ${labels[ticket.status]}</p>
<p><b>Prioridade:</b> ${labels[ticket.priority]}</p>
<p><b>Responsável:</b> ${escapeHtml(technician?.name||'Não atribuído')}</p>
<p class="description"><b>Solução:</b> ${escapeHtml(ticket.resolution||'Ainda não registrada.')}</p>
`}
</section>
<section class="panel">
<h2>Histórico</h2>
<p class="muted">Os comentários são visíveis ao cliente.</p>
${ticket.events.map(item=>`
<article class="history">
<b>${escapeHtml(item.actor)}</b>
<div class="muted">${date(item.created_at)}</div>
<p>${escapeHtml(item.message)}</p>
</article>`).join('')}
<form id="commentForm">
<label for="comment">Adicionar comentário</label>
<textarea id="comment" maxlength="2000" required></textarea>
<div class="actions"><button id="commentButton">Enviar comentário</button></div>
</form>
</section>
</div>`;

if(staff)el('updateForm').onsubmit=event=>{
event.preventDefault();
run(async()=>{
el('saveButton').disabled=true;
try{
await api('/tickets/'+id,'PATCH',{
version:ticket.version,
status:el('editStatus').value,
priority:el('editPriority').value,
technician_id:el('editTechnician').value
?Number(el('editTechnician').value):null,
resolution:el('resolution').value
});
await openTicket(id);
notice('Alterações salvas.');
}catch(error){
if(el('saveButton'))el('saveButton').disabled=false;
throw error;
}
});
};

el('commentForm').onsubmit=event=>{
event.preventDefault();
run(async()=>{
el('commentButton').disabled=true;
try{
await api('/tickets/'+id+'/comments','POST',{text:el('comment').value});
await openTicket(id);
}catch(error){
if(el('commentButton'))el('commentButton').disabled=false;
throw error;
}
});
};
}
</script>
</body>
</html>
"""


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def index():
    return PAGE