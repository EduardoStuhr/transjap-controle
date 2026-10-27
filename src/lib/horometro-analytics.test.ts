import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import {
  EMPTY_HOROMETRO_FILTERS,
  calculateDailyHours,
  deriveHorometroDashboard,
  filterHorometroReadings,
  type HorometroReading,
} from "@/lib/horometro-analytics";
import {
  createHorometroExcelWorkbook,
  createHorometroExportReport,
  createHorometroPdf,
} from "@/lib/horometro-export";

function reading(
  id: string,
  value: number,
  createdAt: string,
  overrides: Partial<HorometroReading> = {},
): HorometroReading {
  return {
    id,
    fleet: "FR-016",
    fleetLabel: "Frota 0016",
    obra: "Obra A",
    horometroValue: value,
    type: "leitura",
    photoUrl: `https://example.com/${id}.jpg`,
    ocrConfidence: 0.97,
    operatorName: "Operador A",
    operatorId: "op-a",
    status: "aprovado",
    rawOcrText: String(value),
    notes: null,
    date: createdAt.slice(0, 10),
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

describe("cálculo diário de horômetros", () => {
  it("usa a primeira e a última leitura válida quando há duas leituras no mesmo dia", () => {
    const readings = [
      reading("inicio", 100, "2026-08-14T07:00:00-03:00"),
      reading("fim", 108.5, "2026-08-14T17:00:00-03:00"),
    ];
    const [row] = calculateDailyHours(readings, readings);

    assert.equal(row.initialValue, 100);
    assert.equal(row.finalValue, 108.5);
    assert.equal(row.workedHours, 8.5);
    assert.equal(row.countedHours, 8.5);
    assert.equal(row.situation, "same_day");
    assert.equal(row.readingCount, 2);
  });

  it("usa a leitura válida anterior quando existe apenas uma leitura no dia", () => {
    const previous = reading("anterior", 200, "2026-08-13T17:00:00-03:00");
    const current = reading("atual", 208.5, "2026-08-14T17:00:00-03:00");
    const [row] = calculateDailyHours([current], [previous, current]);

    assert.equal(row.initialValue, 200);
    assert.equal(row.finalValue, 208.5);
    assert.equal(row.workedHours, 8.5);
    assert.equal(row.situation, "previous_reading");
    assert.equal(row.situationLabel, "Calculado desde a última leitura");
  });

  it("não soma leitura menor que a base anterior e marca inconsistência", () => {
    const previous = reading("anterior", 320, "2026-08-13T17:00:00-03:00");
    const current = reading("atual", 310, "2026-08-14T17:00:00-03:00");
    const [row] = calculateDailyHours([current], [previous, current]);

    assert.equal(row.workedHours, -10);
    assert.equal(row.countedHours, 0);
    assert.equal(row.isCounted, false);
    assert.equal(row.isInconsistency, true);
    assert.equal(row.situationLabel, "Inconsistência");
  });
});

describe("filtros e exportações", () => {
  const allReadings = [
    reading("match-1", 400, "2026-08-14T07:00:00-03:00"),
    reading("match-2", 408.5, "2026-08-14T17:00:00-03:00"),
    reading("wrong-date", 500, "2026-08-12T07:00:00-03:00"),
    reading("wrong-fleet", 600, "2026-08-14T08:00:00-03:00", {
      fleet: "FR-042",
      fleetLabel: "Frota 0042",
    }),
    reading("wrong-obra", 700, "2026-08-14T09:00:00-03:00", { obra: "Obra B" }),
    reading("wrong-status", 800, "2026-08-14T10:00:00-03:00", {
      status: "pendente_revisao",
    }),
  ];
  const filters = {
    ...EMPTY_HOROMETRO_FILTERS,
    startAt: "2026-08-14T00:00:00-03:00",
    endAt: "2026-08-14T23:59:59-03:00",
    fleetQuery: "0016",
    obra: "Obra A",
    status: "aprovado",
  };

  it("combina corretamente data, frota, obra e status", () => {
    const filtered = filterHorometroReadings(allReadings, filters);
    assert.deepEqual(
      filtered.map((item) => item.id),
      ["match-1", "match-2"],
    );
  });

  it("gera Excel e PDF somente com o recorte dos filtros ativos", async () => {
    const dashboard = deriveHorometroDashboard(allReadings, filters);
    const report = createHorometroExportReport(dashboard, filters);

    assert.equal(report.filteredReadings.length, 2);
    assert.equal(report.dailyRows.length, 1);
    assert.equal(report.stats.totalHours, 8.5);

    const workbook = await createHorometroExcelWorkbook(report);
    assert.deepEqual(
      workbook.worksheets.map((sheet) => sheet.name),
      ["Resumo Diário", "Leituras Detalhadas"],
    );
    assert.equal(workbook.getWorksheet("Resumo Diário")?.getCell("B7").value, "Frota 0016");
    assert.equal(workbook.getWorksheet("Resumo Diário")?.getCell("F8").value, 8.5);
    assert.equal(workbook.getWorksheet("Leituras Detalhadas")?.rowCount, 8);
    assert.ok((await workbook.xlsx.writeBuffer()).byteLength > 1_000);

    const pdf = await createHorometroPdf(report);
    const pdfBuffer = pdf.output("arraybuffer");
    assert.ok(pdfBuffer.byteLength > 1_000);
  });
});
