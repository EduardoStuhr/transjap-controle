export type HorometroStatus = "aprovado" | "pendente_revisao" | "rejeitado" | string;

export type HorometroReading = {
  id: string;
  fleet: string;
  fleetLabel: string;
  obra: string;
  horometroValue: number;
  type?: "inicial" | "final" | "leitura" | string;
  photoUrl?: string | null;
  ocrConfidence?: number | null;
  operatorName: string;
  operatorId?: string | null;
  status: HorometroStatus;
  rawOcrText?: string | null;
  notes?: string | null;
  date: string;
  createdAt: string;
  updatedAt?: string;
};

export type HorometroFilters = {
  startAt: string;
  endAt: string;
  fleetQuery: string;
  obra: string;
  status: string;
  operator: string;
};

export const EMPTY_HOROMETRO_FILTERS: HorometroFilters = {
  startAt: "",
  endAt: "",
  fleetQuery: "",
  obra: "all",
  status: "all",
  operator: "all",
};

export type DailySituation =
  | "same_day"
  | "previous_reading"
  | "no_previous_base"
  | "inconsistency"
  | "pending_review"
  | "rejected";

export type DailyHourRow = {
  id: string;
  date: string;
  fleet: string;
  fleetLabel: string;
  obra: string;
  initialValue: number | null;
  finalValue: number | null;
  workedHours: number | null;
  countedHours: number;
  readingCount: number;
  validReadingCount: number;
  situation: DailySituation;
  situationLabel: string;
  isCounted: boolean;
  isInconsistency: boolean;
  reason: string | null;
  readings: HorometroReading[];
  initialReading: HorometroReading | null;
  finalReading: HorometroReading | null;
  previousValidReading: HorometroReading | null;
};

export type FleetHourSummary = {
  fleet: string;
  fleetLabel: string;
  currentObra: string;
  daysWithReading: number;
  totalHours: number;
  lastHorometer: number | null;
  lastReadingAt: string | null;
  status: "aprovado" | "pendente_revisao" | "inconsistencia" | "rejeitado";
  statusLabel: string;
  days: DailyHourRow[];
  readings: HorometroReading[];
};

export type HorometroIssue = {
  id: string;
  kind: "negative" | "flagged" | "pending" | "rejected";
  label: string;
  reason: string;
  reading: HorometroReading | null;
  dailyRow: DailyHourRow | null;
};

export type HorometroDashboardStats = {
  totalReadings: number;
  fleetsWithReadings: number;
  totalHours: number;
  pendingReadings: number;
  inconsistencies: number;
};

export type HorometroDashboardData = {
  filteredReadings: HorometroReading[];
  dailyRows: DailyHourRow[];
  fleetSummaries: FleetHourSummary[];
  issues: HorometroIssue[];
  stats: HorometroDashboardStats;
};

export type HorometroReadingAudit = {
  reading: HorometroReading;
  previousValidReading: HorometroReading | null;
  difference: number | null;
  isInconsistency: boolean;
  reason: string | null;
};

export type ReadingSortKey = "createdAt" | "fleet" | "horometroValue";
export type SortDirection = "asc" | "desc";

function normalizeText(value: string | null | undefined) {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function timestamp(value: string | null | undefined) {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

function localDateKey(reading: HorometroReading) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(reading.date)) return reading.date;
  const date = new Date(reading.createdAt);
  if (Number.isNaN(date.getTime())) return reading.date || "sem-data";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fleetKey(reading: HorometroReading) {
  return normalizeText(reading.fleet);
}

function obraKey(reading: HorometroReading) {
  return normalizeText(reading.obra || "sem obra");
}

function readingGroupKey(reading: HorometroReading) {
  return `${localDateKey(reading)}::${fleetKey(reading)}::${obraKey(reading)}`;
}

function readingHasAlert(reading: HorometroReading) {
  const searchable = normalizeText(`${reading.notes || ""} ${reading.rawOcrText || ""}`);
  return /alerta|inconsist|menor que|abaixo do|salto significativo|sequencia/.test(searchable);
}

export function isApprovedReading(reading: HorometroReading) {
  return reading.status === "aprovado";
}

export function filterHorometroReadings(
  readings: readonly HorometroReading[],
  filters: HorometroFilters,
) {
  const start = filters.startAt ? timestamp(filters.startAt) : null;
  const end = filters.endAt ? timestamp(filters.endAt) : null;
  const fleetQuery = normalizeText(filters.fleetQuery);
  const fleetDigits = filters.fleetQuery.replace(/\D/g, "");

  return readings.filter((reading) => {
    const createdAt = timestamp(reading.createdAt);
    if (start !== null && createdAt < start) return false;
    if (end !== null && createdAt > end) return false;

    if (fleetQuery) {
      const fleetText = normalizeText(`${reading.fleet} ${reading.fleetLabel}`);
      const readingDigits = `${reading.fleet} ${reading.fleetLabel}`.replace(/\D/g, "");
      if (
        !fleetText.includes(fleetQuery) &&
        (!fleetDigits || !readingDigits.includes(fleetDigits))
      ) {
        return false;
      }
    }

    if (filters.obra !== "all" && reading.obra !== filters.obra) return false;
    if (filters.status !== "all" && reading.status !== filters.status) return false;
    if (filters.operator !== "all" && reading.operatorName !== filters.operator) return false;
    return true;
  });
}

export function findPreviousValidReading(
  reading: HorometroReading,
  allReadings: readonly HorometroReading[],
) {
  const currentTimestamp = timestamp(reading.createdAt);
  return (
    allReadings
      .filter(
        (candidate) =>
          candidate.id !== reading.id &&
          isApprovedReading(candidate) &&
          fleetKey(candidate) === fleetKey(reading) &&
          obraKey(candidate) === obraKey(reading) &&
          timestamp(candidate.createdAt) < currentTimestamp,
      )
      .sort((left, right) => timestamp(right.createdAt) - timestamp(left.createdAt))[0] || null
  );
}

function situationForNoValidReading(readings: readonly HorometroReading[]) {
  if (readings.some((reading) => reading.status === "rejeitado")) {
    return {
      situation: "rejected" as const,
      situationLabel: "Leitura rejeitada",
      reason: "As leituras rejeitadas não entram no cálculo de horas.",
      isInconsistency: true,
    };
  }
  return {
    situation: "pending_review" as const,
    situationLabel: "Pendente de revisão",
    reason: "Não há leitura aprovada suficiente para calcular horas.",
    isInconsistency: false,
  };
}

export function calculateDailyHours(
  filteredReadings: readonly HorometroReading[],
  allReadings: readonly HorometroReading[] = filteredReadings,
) {
  const groups = new Map<string, HorometroReading[]>();

  filteredReadings.forEach((reading) => {
    const key = readingGroupKey(reading);
    const group = groups.get(key) || [];
    group.push(reading);
    groups.set(key, group);
  });

  return Array.from(groups.entries())
    .map<DailyHourRow>(([id, group]) => {
      const readings = [...group].sort(
        (left, right) => timestamp(left.createdAt) - timestamp(right.createdAt),
      );
      const validReadings = readings.filter(isApprovedReading);
      const firstReading = readings[0];
      const common = {
        id,
        date: localDateKey(firstReading),
        fleet: firstReading.fleet,
        fleetLabel: firstReading.fleetLabel || firstReading.fleet,
        obra: firstReading.obra || "Não informada",
        readingCount: readings.length,
        validReadingCount: validReadings.length,
        readings,
      };

      if (validReadings.length === 0) {
        const noValid = situationForNoValidReading(readings);
        return {
          ...common,
          initialValue: null,
          finalValue: null,
          workedHours: null,
          countedHours: 0,
          situation: noValid.situation,
          situationLabel: noValid.situationLabel,
          isCounted: false,
          isInconsistency: noValid.isInconsistency,
          reason: noValid.reason,
          initialReading: null,
          finalReading: null,
          previousValidReading: null,
        };
      }

      const initialReading = validReadings[0];
      const finalReading = validReadings.at(-1) || initialReading;
      let previousValidReading: HorometroReading | null = null;
      let initialValue: number | null;
      let situation: DailySituation;
      let situationLabel: string;

      if (validReadings.length >= 2) {
        initialValue = initialReading.horometroValue;
        situation = "same_day";
        situationLabel = "Calculado no dia";
      } else {
        previousValidReading = findPreviousValidReading(finalReading, allReadings);
        initialValue = previousValidReading?.horometroValue ?? null;
        situation = previousValidReading ? "previous_reading" : "no_previous_base";
        situationLabel = previousValidReading
          ? "Calculado desde a última leitura"
          : "Sem base anterior";
      }

      if (initialValue === null) {
        return {
          ...common,
          initialValue: null,
          finalValue: finalReading.horometroValue,
          workedHours: null,
          countedHours: 0,
          situation,
          situationLabel,
          isCounted: false,
          isInconsistency: false,
          reason: "Nenhuma leitura válida anterior foi encontrada para esta frota e obra.",
          initialReading: null,
          finalReading,
          previousValidReading,
        };
      }

      const difference = finalReading.horometroValue - initialValue;
      if (difference < 0) {
        return {
          ...common,
          initialValue,
          finalValue: finalReading.horometroValue,
          workedHours: difference,
          countedHours: 0,
          situation: "inconsistency",
          situationLabel: "Inconsistência",
          isCounted: false,
          isInconsistency: true,
          reason: `O horômetro final é ${Math.abs(difference).toLocaleString("pt-BR")} h menor que a base válida.`,
          initialReading: validReadings.length >= 2 ? initialReading : previousValidReading,
          finalReading,
          previousValidReading,
        };
      }

      return {
        ...common,
        initialValue,
        finalValue: finalReading.horometroValue,
        workedHours: difference,
        countedHours: difference,
        situation,
        situationLabel,
        isCounted: true,
        isInconsistency: false,
        reason: null,
        initialReading: validReadings.length >= 2 ? initialReading : previousValidReading,
        finalReading,
        previousValidReading,
      };
    })
    .sort((left, right) => {
      const dateComparison = right.date.localeCompare(left.date);
      if (dateComparison !== 0) return dateComparison;
      return left.fleetLabel.localeCompare(right.fleetLabel, "pt-BR", { numeric: true });
    });
}

export function summarizeHoursByFleet(
  filteredReadings: readonly HorometroReading[],
  dailyRows: readonly DailyHourRow[],
) {
  const fleets = new Map<string, HorometroReading[]>();
  filteredReadings.forEach((reading) => {
    const key = fleetKey(reading);
    const items = fleets.get(key) || [];
    items.push(reading);
    fleets.set(key, items);
  });

  return Array.from(fleets.entries())
    .map<FleetHourSummary>(([key, fleetReadings]) => {
      const readings = [...fleetReadings].sort(
        (left, right) => timestamp(right.createdAt) - timestamp(left.createdAt),
      );
      const latest = readings[0];
      const latestValid = readings.find(isApprovedReading) || null;
      const days = dailyRows.filter((row) => fleetKey(row.readings[0]) === key);
      const hasInconsistency =
        days.some((row) => row.isInconsistency) || readings.some(readingHasAlert);
      const hasRejected = readings.some((reading) => reading.status === "rejeitado");
      const hasPending = readings.some((reading) => reading.status === "pendente_revisao");
      const status = hasInconsistency
        ? "inconsistencia"
        : hasRejected
          ? "rejeitado"
          : hasPending
            ? "pendente_revisao"
            : "aprovado";
      const statusLabel =
        status === "inconsistencia"
          ? "Inconsistência"
          : status === "rejeitado"
            ? "Com rejeição"
            : status === "pendente_revisao"
              ? "Pendente de revisão"
              : "Regular";

      return {
        fleet: latest.fleet,
        fleetLabel: latest.fleetLabel || latest.fleet,
        currentObra: latest.obra || "Não informada",
        daysWithReading: new Set(days.map((day) => day.date)).size,
        totalHours: days.reduce((total, day) => total + day.countedHours, 0),
        lastHorometer: latestValid?.horometroValue ?? null,
        lastReadingAt: latest.createdAt,
        status,
        statusLabel,
        days,
        readings,
      };
    })
    .sort((left, right) =>
      left.fleetLabel.localeCompare(right.fleetLabel, "pt-BR", { numeric: true }),
    );
}

export function collectHorometroIssues(
  filteredReadings: readonly HorometroReading[],
  dailyRows: readonly DailyHourRow[],
) {
  const issues: HorometroIssue[] = [];
  const coveredReadingIds = new Set<string>();

  dailyRows
    .filter((row) => row.isInconsistency)
    .forEach((row) => {
      row.readings.forEach((reading) => coveredReadingIds.add(reading.id));
      issues.push({
        id: `daily:${row.id}`,
        kind: "negative",
        label: `${row.fleetLabel} · ${row.date}`,
        reason: row.reason || "Diferença negativa de horômetro.",
        reading: row.finalReading,
        dailyRow: row,
      });
    });

  filteredReadings.forEach((reading) => {
    if (coveredReadingIds.has(reading.id)) return;
    const flagged = readingHasAlert(reading);
    if (reading.status === "aprovado" && !flagged) return;

    const kind = flagged ? "flagged" : reading.status === "rejeitado" ? "rejected" : "pending";
    const label =
      kind === "flagged"
        ? "Alerta de histórico"
        : kind === "rejected"
          ? "Leitura rejeitada"
          : "Pendente de revisão";
    issues.push({
      id: `reading:${reading.id}`,
      kind,
      label: `${reading.fleetLabel || reading.fleet} · ${label}`,
      reason:
        reading.notes?.trim() ||
        (kind === "pending"
          ? "A leitura aguarda revisão e não foi incluída nas horas."
          : "A leitura não foi incluída no cálculo."),
      reading,
      dailyRow: null,
    });
  });

  return issues.sort((left, right) => {
    const leftTime = timestamp(left.reading?.createdAt || left.dailyRow?.finalReading?.createdAt);
    const rightTime = timestamp(
      right.reading?.createdAt || right.dailyRow?.finalReading?.createdAt,
    );
    return rightTime - leftTime;
  });
}

export function deriveHorometroDashboard(
  allReadings: readonly HorometroReading[],
  filters: HorometroFilters,
): HorometroDashboardData {
  const filteredReadings = filterHorometroReadings(allReadings, filters);
  const dailyRows = calculateDailyHours(filteredReadings, allReadings);
  const fleetSummaries = summarizeHoursByFleet(filteredReadings, dailyRows);
  const issues = collectHorometroIssues(filteredReadings, dailyRows);

  return {
    filteredReadings,
    dailyRows,
    fleetSummaries,
    issues,
    stats: {
      totalReadings: filteredReadings.length,
      fleetsWithReadings: new Set(filteredReadings.map(fleetKey)).size,
      totalHours: dailyRows.reduce((total, row) => total + row.countedHours, 0),
      pendingReadings: filteredReadings.filter((reading) => reading.status === "pendente_revisao")
        .length,
      inconsistencies: issues.filter((issue) => issue.kind !== "pending").length,
    },
  };
}

export function buildReadingAudit(
  reading: HorometroReading,
  allReadings: readonly HorometroReading[],
): HorometroReadingAudit {
  const previousValidReading = findPreviousValidReading(reading, allReadings);
  const difference = previousValidReading
    ? reading.horometroValue - previousValidReading.horometroValue
    : null;
  const isInconsistency =
    reading.status === "rejeitado" ||
    readingHasAlert(reading) ||
    (difference !== null && difference < 0);
  const reason =
    reading.notes?.trim() ||
    (difference !== null && difference < 0
      ? `Valor confirmado abaixo da leitura válida anterior em ${Math.abs(difference).toLocaleString("pt-BR")} h.`
      : reading.status === "pendente_revisao"
        ? "Leitura pendente de revisão; não incluída no cálculo automático."
        : reading.status === "rejeitado"
          ? "Leitura rejeitada; não incluída no cálculo automático."
          : null);

  return { reading, previousValidReading, difference, isInconsistency, reason };
}

export function sortHorometroReadings(
  readings: readonly HorometroReading[],
  key: ReadingSortKey,
  direction: SortDirection,
) {
  const multiplier = direction === "asc" ? 1 : -1;
  return [...readings].sort((left, right) => {
    if (key === "createdAt")
      return (timestamp(left.createdAt) - timestamp(right.createdAt)) * multiplier;
    if (key === "horometroValue") {
      return (left.horometroValue - right.horometroValue) * multiplier;
    }
    return left.fleetLabel.localeCompare(right.fleetLabel, "pt-BR", { numeric: true }) * multiplier;
  });
}

export function describeHorometroFilters(filters: HorometroFilters) {
  const details: Array<[string, string]> = [];
  if (filters.startAt) details.push(["Início", formatDateTime(filters.startAt)]);
  if (filters.endAt) details.push(["Fim", formatDateTime(filters.endAt)]);
  if (filters.fleetQuery.trim()) details.push(["Frota", filters.fleetQuery.trim()]);
  if (filters.obra !== "all") details.push(["Obra", filters.obra]);
  if (filters.status !== "all") details.push(["Status", statusLabel(filters.status)]);
  if (filters.operator !== "all") details.push(["Operador", filters.operator]);
  return details;
}

export function statusLabel(status: string) {
  if (status === "aprovado") return "Aprovada";
  if (status === "pendente_revisao") return "Pendente de revisão";
  if (status === "rejeitado") return "Rejeitada";
  return status || "Não informado";
}

export function formatHours(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h`;
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR");
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
