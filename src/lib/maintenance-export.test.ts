import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import {
  prepareOpenMaintenanceRows,
  buildOpenMaintenancePdfHtml,
} from "@/lib/maintenance-export";
import {
  getLatestMaintenanceComment,
  type MaintenanceRecord,
  type MaintenanceComment,
} from "@/lib/maintenance-store";

function makeRecord(
  id: string,
  equipment: string,
  obra: string,
  overrides: Partial<MaintenanceRecord> = {},
): MaintenanceRecord {
  return {
    id,
    equipment,
    obra,
    type: "Corretiva",
    technician: "",
    responsible: "Mecânico 1",
    status: "Em andamento",
    currentStepId: "execucao",
    deadline: "",
    createdAt: "2026-05-10",
    startedAt: "2026-05-10T08:00:00Z",
    finishedAt: "",
    description: "Revisão geral",
    notes: "",
    serviceSummary: "",
    totalCost: 1500,
    item: "Motor",
    serviceDescription: "Troca de juntas e verificação de vazamento de óleo",
    submittedBy: "Operador Carlos",
    supplierName: "Auto Peças",
    materialDescription: "Junta do cabeçote",
    cost: 500,
    costEntries: [],
    steps: [],
    timeline: [],
    waitingParts: [],
    comments: [],
    ...overrides,
  };
}

describe("Manutenção - Comentários e Exportação PDF", () => {
  it("recupera o último comentário registrado na manutenção", () => {
    const comments: MaintenanceComment[] = [
      {
        id: "CM-1",
        createdAt: "2026-05-10T10:00:00Z",
        createdBy: "Operador Carlos",
        text: "Primeiro diagnóstico realizado",
      },
      {
        id: "CM-2",
        createdAt: "2026-05-11T14:30:00Z",
        createdBy: "Mecânico João",
        text: "Aguardando chegada do radiador novo para montagem",
      },
    ];

    const record = makeRecord("MT-101", "FROTA-250", "Campo Log 05", { comments });
    const latest = getLatestMaintenanceComment(record);

    assert.equal(latest, "Aguardando chegada do radiador novo para montagem");
  });

  it("retorna '—' quando a manutenção não possui comentário registrado", () => {
    const record = makeRecord("MT-102", "CAM-01", "RDG - Viana", { comments: [] });
    const rows = prepareOpenMaintenanceRows([record]);

    assert.equal(rows.length, 1);
    assert.equal(rows[0].equipment, "CAM-01");
    assert.equal(rows[0].comment, "—");
  });

  it("vincula corretamente o comentário à respectiva manutenção (ex.: FROTA-250)", () => {
    const recordFrota250 = makeRecord("MT-250", "FROTA-250", "Campo Log 05", {
      comments: [
        {
          id: "CM-250",
          createdAt: "2026-05-12T09:00:00Z",
          createdBy: "Supervisor Marcos",
          text: "Peça encomendada com previsão de entrega para amanhã cedo.",
        },
      ],
    });

    const recordCam02 = makeRecord("MT-202", "CAM-02", "Roama", { comments: [] });

    const rows = prepareOpenMaintenanceRows([recordFrota250, recordCam02]);

    const frota250Row = rows.find((r) => r.equipment === "FROTA-250");
    const cam02Row = rows.find((r) => r.equipment === "CAM-02");

    assert.ok(frota250Row);
    assert.equal(
      frota250Row.comment,
      "Peça encomendada com previsão de entrega para amanhã cedo.",
    );

    assert.ok(cam02Row);
    assert.equal(cam02Row.comment, "—");
  });

  it("gera o HTML do PDF com as 9 colunas na ordem correta, posicionando COMENTÁRIO entre OBRA e ABERTURA", () => {
    const record = makeRecord("MT-250", "FROTA-250", "Campo Log 05", {
      comments: [
        {
          id: "CM-250",
          createdAt: "2026-05-12T09:00:00Z",
          createdBy: "Supervisor Marcos",
          text: "Serviço em andamento na oficina central.",
        },
      ],
    });

    const html = buildOpenMaintenancePdfHtml([record]);

    // Verificar cabeçalho da tabela com as colunas na ordem exata:
    // EQUIPAMENTO -> SITUAÇÃO -> ITEM -> DESCRIÇÃO -> ABERTO POR -> OBRA -> COMENTÁRIO -> ABERTURA -> DIAS DO REGISTRO
    const theadRegex =
      /<th>Equipamento<\/th>\s*<th>Situação<\/th>\s*<th>Item<\/th>\s*<th>Descrição<\/th>\s*<th>Aberto por<\/th>\s*<th>Obra<\/th>\s*<th>Comentário<\/th>\s*<th>Abertura<\/th>\s*<th>Dias do registro<\/th>/i;
    assert.match(html, theadRegex, "Os cabeçalhos do PDF devem estar na ordem correta com COMENTÁRIO entre OBRA e ABERTURA");

    // Verificar se a linha de dados contém o comentário completo da FROTA-250
    assert.ok(html.includes("FROTA-250"));
    assert.ok(html.includes("Serviço em andamento na oficina central."));
    assert.ok(html.includes("Campo Log 05"));

    // Verificar que a célula de comentário está logo após a obra e antes da data de abertura
    const rowOrderRegex =
      /<td class="obra-cell"><span class="status-pill">Campo Log 05<\/span><\/td>\s*<td class="comment-cell">Serviço em andamento na oficina central\.<\/td>\s*<td class="date-cell">2026-05-10<\/td>/;
    assert.match(html, rowOrderRegex, "A coluna COMENTÁRIO deve estar imediatamente depois de OBRA e antes de ABERTURA na linha");
  });

  it("não cria seção separada de comentários abaixo da tabela", () => {
    const record = makeRecord("MT-250", "FROTA-250", "Campo Log 05", {
      comments: [
        {
          id: "CM-1",
          createdAt: "2026-05-12T09:00:00Z",
          createdBy: "Supervisor Marcos",
          text: "Comentário de teste",
        },
      ],
    });

    const html = buildOpenMaintenancePdfHtml([record]);
    assert.ok(
      !html.includes("<h2>Comentários"),
      "Não deve existir uma seção separada de comentários abaixo da tabela no relatório de manutenções abertas",
    );
  });
});
