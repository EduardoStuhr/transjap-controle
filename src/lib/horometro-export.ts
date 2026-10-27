import type { jsPDF as JsPdfDocument } from "jspdf";
import {
  describeHorometroFilters,
  formatDate,
  formatDateTime,
  formatHours,
  statusLabel,
  type DailyHourRow,
  type HorometroDashboardData,
  type HorometroFilters,
  type HorometroReading,
} from "@/lib/horometro-analytics";

export type HorometroExportReport = HorometroDashboardData & {
  filters: HorometroFilters;
};

function dateRange(report: HorometroExportReport) {
  const readingDates = report.filteredReadings
    .map((reading) => reading.date || reading.createdAt.slice(0, 10))
    .filter(Boolean)
    .sort();
  return {
    start: report.filters.startAt.slice(0, 10) || readingDates[0] || "todos",
    end: report.filters.endAt.slice(0, 10) || readingDates.at(-1) || "todos",
  };
}

function periodLabel(report: HorometroExportReport) {
  const { start, end } = dateRange(report);
  if (start === "todos" && end === "todos") return "Todos os registros disponíveis";
  return `${formatDate(start)} até ${formatDate(end)}`;
}

function appliedFiltersLabel(filters: HorometroFilters) {
  const details = describeHorometroFilters(filters);
  return details.length > 0
    ? details.map(([label, value]) => `${label}: ${value}`).join(" | ")
    : "Nenhum filtro adicional";
}

function triggerDownload(data: BlobPart, type: string, filename: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function styleExcelTitle(cell: { font: unknown; fill: unknown; alignment: unknown }) {
  cell.font = { bold: true, size: 18, color: { argb: "FFFFD700" } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF20201F" } };
  cell.alignment = { vertical: "middle", horizontal: "left" };
}

function styleExcelHeader(row: {
  eachCell: (
    callback: (cell: { font: unknown; fill: unknown; alignment: unknown }) => void,
  ) => void;
}) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF3A3000" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFD700" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
}

function addExcelMetadata(
  worksheet: {
    mergeCells: (range: string) => void;
    getCell: (address: string) => {
      value: unknown;
      font: unknown;
      fill: unknown;
      alignment: unknown;
    };
    getRow: (row: number) => { height: number | undefined };
    addRow: (values?: readonly unknown[]) => { number: number };
  },
  report: HorometroExportReport,
  lastColumn: string,
) {
  worksheet.mergeCells(`A1:${lastColumn}1`);
  const titleCell = worksheet.getCell("A1");
  titleCell.value = "Relatório de Horômetros — TRANSJAP";
  styleExcelTitle(titleCell);
  worksheet.getRow(1).height = 28;
  worksheet.addRow(["Período", periodLabel(report)]);
  worksheet.addRow(["Filtros aplicados", appliedFiltersLabel(report.filters)]);
  worksheet.addRow(["Gerado em", new Date().toLocaleString("pt-BR")]);
  worksheet.addRow([]);
}

export async function createHorometroExcelWorkbook(report: HorometroExportReport) {
  const ExcelJSModule = await import("exceljs");
  const ExcelJS = "default" in ExcelJSModule ? ExcelJSModule.default : ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TRANSJAP";
  workbook.created = new Date();
  workbook.subject = `Horômetros — ${periodLabel(report)}`;

  const summarySheet = workbook.addWorksheet("Resumo Diário", {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  addExcelMetadata(summarySheet, report, "I");
  const summaryHeader = summarySheet.addRow([
    "Data",
    "Frota",
    "Obra",
    "Horômetro inicial",
    "Horômetro final",
    "Horas trabalhadas",
    "Quantidade de leituras",
    "Situação",
    "Observação",
  ]);
  styleExcelHeader(summaryHeader);
  summarySheet.views = [{ state: "frozen", ySplit: summaryHeader.number }];

  report.dailyRows.forEach((row) => {
    const excelRow = summarySheet.addRow([
      formatDate(row.date),
      row.fleetLabel,
      row.obra,
      row.initialValue,
      row.finalValue,
      row.workedHours,
      row.readingCount,
      row.situationLabel,
      row.reason || "",
    ]);
    [4, 5, 6].forEach((column) => {
      excelRow.getCell(column).numFmt = '#,##0.0 "h"';
    });
    if (row.isInconsistency) {
      excelRow.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFE5E5" } };
        cell.font = { color: { argb: "FF9C1C1C" } };
      });
    }
  });

  const totalRow = summarySheet.addRow([
    "TOTAL DE HORAS VÁLIDAS",
    "",
    "",
    "",
    "",
    report.stats.totalHours,
  ]);
  totalRow.getCell(1).font = { bold: true };
  totalRow.getCell(6).font = { bold: true, color: { argb: "FF3A3000" } };
  totalRow.getCell(6).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFD700" } };
  totalRow.getCell(6).numFmt = '#,##0.0 "h"';
  summarySheet.autoFilter = {
    from: { row: summaryHeader.number, column: 1 },
    to: { row: Math.max(summaryHeader.number, totalRow.number - 1), column: 9 },
  };
  summarySheet.columns = [
    { width: 14 },
    { width: 18 },
    { width: 28 },
    { width: 20 },
    { width: 20 },
    { width: 20 },
    { width: 22 },
    { width: 34 },
    { width: 48 },
  ];

  const detailsSheet = workbook.addWorksheet("Leituras Detalhadas", {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  addExcelMetadata(detailsSheet, report, "I");
  const detailsHeader = detailsSheet.addRow([
    "Data/Hora",
    "Frota",
    "Obra",
    "Valor",
    "Status",
    "Confiança IA",
    "Operador",
    "URL da foto",
    "Texto bruto OCR",
  ]);
  styleExcelHeader(detailsHeader);
  detailsSheet.views = [{ state: "frozen", ySplit: detailsHeader.number }];
  report.filteredReadings.forEach((reading) => {
    const row = detailsSheet.addRow([
      formatDateTime(reading.createdAt),
      reading.fleetLabel || reading.fleet,
      reading.obra || "Não informada",
      reading.horometroValue,
      statusLabel(reading.status),
      reading.ocrConfidence ?? null,
      reading.operatorName || "Não informado",
      reading.photoUrl || "",
      reading.rawOcrText || "",
    ]);
    row.getCell(4).numFmt = '#,##0.0 "h"';
    row.getCell(6).numFmt = "0%";
  });
  detailsSheet.autoFilter = {
    from: { row: detailsHeader.number, column: 1 },
    to: {
      row: Math.max(detailsHeader.number, detailsHeader.number + report.filteredReadings.length),
      column: 9,
    },
  };
  detailsSheet.columns = [
    { width: 22 },
    { width: 18 },
    { width: 28 },
    { width: 18 },
    { width: 22 },
    { width: 16 },
    { width: 24 },
    { width: 48 },
    { width: 48 },
  ];

  return workbook;
}

export async function exportHorometroExcel(report: HorometroExportReport) {
  if (report.filteredReadings.length === 0) throw new Error("Não há dados para exportar.");
  const workbook = await createHorometroExcelWorkbook(report);
  const buffer = await workbook.xlsx.writeBuffer();
  const { start, end } = dateRange(report);
  triggerDownload(
    new Uint8Array(buffer),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    `horometros_${start}_ate_${end}.xlsx`,
  );
}

type PdfColumn = { label: string; width: number; align?: "left" | "right" | "center" };

function paintPdfPageHeader(doc: JsPdfDocument, generatedAt: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(19, 19, 19);
  doc.rect(0, 0, pageWidth, 18, "F");
  doc.setTextColor(255, 215, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Relatório de Horômetros — TRANSJAP", 10, 8);
  doc.setTextColor(205, 198, 171);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.text(`Gerado em ${generatedAt}`, pageWidth - 10, 8, { align: "right" });
  doc.setDrawColor(255, 215, 0);
  doc.setLineWidth(0.5);
  doc.line(10, 12, pageWidth - 10, 12);
}

function drawPdfTable(
  doc: JsPdfDocument,
  columns: PdfColumn[],
  rows: string[][],
  startY: number,
  generatedAt: string,
) {
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const cellPadding = 1.5;
  let y = startY;

  const drawHeader = () => {
    doc.setFillColor(255, 215, 0);
    doc.rect(
      margin,
      y,
      columns.reduce((sum, column) => sum + column.width, 0),
      7,
      "F",
    );
    doc.setTextColor(58, 48, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    let x = margin;
    columns.forEach((column) => {
      doc.text(column.label, x + cellPadding, y + 4.5, {
        align: column.align === "right" ? "right" : column.align || "left",
        maxWidth: column.width - cellPadding * 2,
      });
      x += column.width;
    });
    y += 7;
  };

  drawHeader();
  rows.forEach((row, rowIndex) => {
    const lines = row.map(
      (value, index) =>
        doc.splitTextToSize(value || "—", columns[index].width - cellPadding * 2) as string[],
    );
    const rowHeight = Math.max(6.5, Math.max(...lines.map((line) => line.length)) * 3.2 + 2);
    if (y + rowHeight > pageHeight - 11) {
      doc.addPage("a4", "landscape");
      paintPdfPageHeader(doc, generatedAt);
      y = 20;
      drawHeader();
    }

    if (rowIndex % 2 === 1) {
      doc.setFillColor(246, 246, 243);
      doc.rect(
        margin,
        y,
        columns.reduce((sum, column) => sum + column.width, 0),
        rowHeight,
        "F",
      );
    }
    doc.setTextColor(40, 40, 40);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    let x = margin;
    columns.forEach((column, index) => {
      const align = column.align || "left";
      const textX =
        align === "right"
          ? x + column.width - cellPadding
          : align === "center"
            ? x + column.width / 2
            : x + cellPadding;
      doc.text(lines[index], textX, y + 4, { align, maxWidth: column.width - cellPadding * 2 });
      x += column.width;
    });
    doc.setDrawColor(225, 225, 220);
    doc.line(
      margin,
      y + rowHeight,
      margin + columns.reduce((sum, column) => sum + column.width, 0),
      y + rowHeight,
    );
    y += rowHeight;
  });

  return y;
}

function dailyPdfRow(row: DailyHourRow) {
  return [
    formatDate(row.date),
    row.fleetLabel,
    row.obra,
    formatHours(row.initialValue),
    formatHours(row.finalValue),
    formatHours(row.workedHours),
    String(row.readingCount),
    row.situationLabel,
    row.reason || "—",
  ];
}

export async function createHorometroPdf(report: HorometroExportReport) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const generatedAt = new Date().toLocaleString("pt-BR");
  const pageWidth = doc.internal.pageSize.getWidth();
  paintPdfPageHeader(doc, generatedAt);
  doc.setTextColor(35, 35, 35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`Período: ${periodLabel(report)}`, 10, 23);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  const filterLines = doc.splitTextToSize(
    `Filtros aplicados: ${appliedFiltersLabel(report.filters)}`,
    pageWidth - 20,
  ) as string[];
  doc.text(filterLines, 10, 28);

  const metrics = [
    ["Total de leituras", String(report.stats.totalReadings)],
    ["Frotas com leitura", String(report.stats.fleetsWithReadings)],
    ["Horas calculadas", formatHours(report.stats.totalHours)],
    ["Pendentes", String(report.stats.pendingReadings)],
    ["Inconsistências", String(report.stats.inconsistencies)],
  ];
  const cardWidth = 52;
  const cardGap = 3;
  const cardsY = 35;
  metrics.forEach(([label, value], index) => {
    const x = 10 + index * (cardWidth + cardGap);
    doc.setFillColor(245, 245, 242);
    doc.setDrawColor(220, 220, 215);
    doc.roundedRect(x, cardsY, cardWidth, 18, 2, 2, "FD");
    doc.setTextColor(100, 100, 95);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.text(label.toUpperCase(), x + 3, cardsY + 5);
    doc.setTextColor(30, 30, 30);
    doc.setFontSize(12);
    doc.text(value, x + 3, cardsY + 13);
  });

  doc.setTextColor(40, 40, 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Horas trabalhadas por dia", 10, 61);
  const columns: PdfColumn[] = [
    { label: "Data", width: 18 },
    { label: "Frota", width: 24 },
    { label: "Obra", width: 35 },
    { label: "Inicial", width: 24, align: "right" },
    { label: "Final", width: 24, align: "right" },
    { label: "Horas", width: 22, align: "right" },
    { label: "Leit.", width: 14, align: "center" },
    { label: "Situação", width: 42 },
    { label: "Observação", width: 64 },
  ];
  let y = drawPdfTable(doc, columns, report.dailyRows.map(dailyPdfRow), 65, generatedAt);

  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + 22 > pageHeight - 10) {
    doc.addPage("a4", "landscape");
    paintPdfPageHeader(doc, generatedAt);
    y = 22;
  } else {
    y += 7;
  }
  doc.setTextColor(40, 40, 40);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`Total de horas válidas: ${formatHours(report.stats.totalHours)}`, 10, y);
  y += 7;

  if (report.issues.length > 0) {
    doc.setTextColor(155, 30, 30);
    doc.text("Inconsistências e revisões", 10, y);
    y += 5;
    doc.setTextColor(55, 55, 55);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    report.issues.slice(0, 12).forEach((issue) => {
      const line = `${issue.label}: ${issue.reason}`;
      const lines = doc.splitTextToSize(line, pageWidth - 20) as string[];
      const height = lines.length * 3.3;
      if (y + height > pageHeight - 10) {
        doc.addPage("a4", "landscape");
        paintPdfPageHeader(doc, generatedAt);
        y = 22;
      }
      doc.text(lines, 10, y);
      y += height + 1.5;
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setTextColor(120, 120, 120);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.text(
      `TRANSJAP · Gerado em ${generatedAt} · Página ${page} de ${totalPages}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 4,
      { align: "center" },
    );
  }
  return doc;
}

export async function exportHorometroPdf(report: HorometroExportReport) {
  if (report.filteredReadings.length === 0) throw new Error("Não há dados para exportar.");
  const doc = await createHorometroPdf(report);
  const { start, end } = dateRange(report);
  doc.save(`relatorio_horometros_${start}_ate_${end}.pdf`);
}

export function createHorometroExportReport(
  data: HorometroDashboardData,
  filters: HorometroFilters,
): HorometroExportReport {
  return { ...data, filters };
}

export function readingExportRow(reading: HorometroReading) {
  return {
    dateTime: formatDateTime(reading.createdAt),
    fleet: reading.fleetLabel || reading.fleet,
    obra: reading.obra || "Não informada",
    value: reading.horometroValue,
    status: statusLabel(reading.status),
    confidence: reading.ocrConfidence ?? null,
    operator: reading.operatorName,
    photoUrl: reading.photoUrl || "",
  };
}
