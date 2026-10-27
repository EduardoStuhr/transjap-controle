import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  HardHat,
  History,
  Layers3,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  SortAsc,
  SortDesc,
  TimerReset,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listHorometroLogs } from "@/lib/api/horometro";
import {
  EMPTY_HOROMETRO_FILTERS,
  buildReadingAudit,
  deriveHorometroDashboard,
  describeHorometroFilters,
  formatDate,
  formatDateTime,
  formatHours,
  sortHorometroReadings,
  statusLabel,
  type DailyHourRow,
  type DailySituation,
  type FleetHourSummary,
  type HorometroFilters,
  type HorometroReading,
  type ReadingSortKey,
  type SortDirection,
} from "@/lib/horometro-analytics";
import {
  createHorometroExportReport,
  exportHorometroExcel,
  exportHorometroPdf,
} from "@/lib/horometro-export";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/horometros")({
  component: HorometrosDashboardPage,
});

type ExportKind = "excel" | "pdf" | null;

const inputClassName =
  "h-9 w-full rounded-md border border-border bg-background px-3 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary focus:ring-1 focus:ring-primary";

function toDateTimeLocal(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function periodRange(kind: "today" | "last7" | "month") {
  const now = new Date();
  const end = new Date(now);
  let start = new Date(now);
  if (kind === "today") {
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
  } else if (kind === "last7") {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    end.setMonth(end.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);
  }
  return { startAt: toDateTimeLocal(start), endAt: toDateTimeLocal(end) };
}

function MetricCard({
  label,
  value,
  icon,
  tone,
  helper,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  tone: "primary" | "success" | "warning" | "danger" | "info";
  helper?: string;
}) {
  const tones = {
    primary: "border-primary/20 bg-primary/10 text-primary",
    success: "border-status-success/20 bg-status-success/10 text-status-success",
    warning: "border-status-warning/20 bg-status-warning/10 text-status-warning",
    danger: "border-status-error/20 bg-status-error/10 text-status-error",
    info: "border-status-info/20 bg-status-info/10 text-status-info",
  };
  return (
    <article className="rounded-xl border border-border/60 bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="min-h-8 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
            {label}
          </p>
          <p className="mono mt-1 text-2xl font-black text-foreground">{value}</p>
        </div>
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border",
            tones[tone],
          )}
        >
          {icon}
        </div>
      </div>
      {helper && <p className="mt-2 text-[10px] text-muted-foreground">{helper}</p>}
    </article>
  );
}

function SectionHeading({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-border/50 pb-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <div className="flex items-center gap-2">
          <span className="text-primary">{icon}</span>
          <h2 className="text-base font-bold text-foreground">{title}</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

function SituationPill({ situation, label }: { situation: DailySituation; label: string }) {
  const tones: Record<DailySituation, string> = {
    same_day: "border-status-success/30 bg-status-success/10 text-status-success",
    previous_reading: "border-status-info/30 bg-status-info/10 text-status-info",
    no_previous_base: "border-border bg-muted text-muted-foreground",
    inconsistency: "border-status-error/30 bg-status-error/10 text-status-error",
    pending_review: "border-status-warning/30 bg-status-warning/10 text-status-warning",
    rejected: "border-status-error/30 bg-status-error/10 text-status-error",
  };
  return (
    <span
      className={cn(
        "inline-flex max-w-56 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold leading-tight",
        tones[situation],
      )}
    >
      {situation === "inconsistency" || situation === "rejected" ? (
        <AlertTriangle className="h-3 w-3 shrink-0" />
      ) : situation === "same_day" ? (
        <CheckCircle2 className="h-3 w-3 shrink-0" />
      ) : (
        <Clock3 className="h-3 w-3 shrink-0" />
      )}
      {label}
    </span>
  );
}

function ReadingStatusPill({ status }: { status: string }) {
  const tone =
    status === "aprovado"
      ? "border-status-success/30 bg-status-success/10 text-status-success"
      : status === "rejeitado"
        ? "border-status-error/30 bg-status-error/10 text-status-error"
        : "border-status-warning/30 bg-status-warning/10 text-status-warning";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold",
        tone,
      )}
    >
      {status === "aprovado" ? (
        <CheckCircle2 className="h-3 w-3" />
      ) : (
        <AlertTriangle className="h-3 w-3" />
      )}
      {statusLabel(status)}
    </span>
  );
}

function FleetStatusPill({ summary }: { summary: FleetHourSummary }) {
  const tone =
    summary.status === "aprovado"
      ? "border-status-success/30 bg-status-success/10 text-status-success"
      : summary.status === "pendente_revisao"
        ? "border-status-warning/30 bg-status-warning/10 text-status-warning"
        : "border-status-error/30 bg-status-error/10 text-status-error";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold",
        tone,
      )}
    >
      {summary.status === "aprovado" ? (
        <CheckCircle2 className="h-3 w-3" />
      ) : (
        <AlertTriangle className="h-3 w-3" />
      )}
      {summary.statusLabel}
    </span>
  );
}

function SortButton({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
  align = "left",
}: {
  label: string;
  sortKey: ReadingSortKey;
  activeKey: ReadingSortKey;
  direction: SortDirection;
  onSort: (key: ReadingSortKey) => void;
  align?: "left" | "right";
}) {
  const active = activeKey === sortKey;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={cn(
        "inline-flex w-full items-center gap-1 hover:text-foreground",
        align === "right" ? "justify-end" : "justify-start",
      )}
    >
      {label}
      {active ? (
        direction === "asc" ? (
          <SortAsc className="h-3 w-3 text-primary" />
        ) : (
          <SortDesc className="h-3 w-3 text-primary" />
        )
      ) : (
        <SlidersHorizontal className="h-3 w-3 opacity-40" />
      )}
    </button>
  );
}

function EmptyTableState({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-6 text-center">
      <Filter className="h-8 w-8 text-muted-foreground/40" />
      <p className="text-sm font-semibold text-foreground">Nenhum registro encontrado</p>
      <p className="max-w-lg text-xs text-muted-foreground">{children}</p>
    </div>
  );
}

function HorometrosDashboardPage() {
  const [logs, setLogs] = useState<HorometroReading[]>([]);
  const [filters, setFilters] = useState<HorometroFilters>({ ...EMPTY_HOROMETRO_FILTERS });
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [exporting, setExporting] = useState<ExportKind>(null);
  const [expandedFleets, setExpandedFleets] = useState<Set<string>>(() => new Set());
  const [selectedLogForAudit, setSelectedLogForAudit] = useState<HorometroReading | null>(null);
  const [sortKey, setSortKey] = useState<ReadingSortKey>("createdAt");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await listHorometroLogs({});
      setLogs(data as HorometroReading[]);
      setLastUpdatedAt(new Date());
    } catch (error) {
      console.error(error);
      toast.error("Erro ao carregar os registros de horômetro.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const dashboard = useMemo(() => deriveHorometroDashboard(logs, filters), [filters, logs]);
  const sortedLogs = useMemo(
    () => sortHorometroReadings(dashboard.filteredReadings, sortKey, sortDirection),
    [dashboard.filteredReadings, sortDirection, sortKey],
  );
  const activeFilters = useMemo(() => describeHorometroFilters(filters), [filters]);
  const obras = useMemo(
    () =>
      Array.from(new Set(logs.map((log) => log.obra).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [logs],
  );
  const operators = useMemo(
    () =>
      Array.from(new Set(logs.map((log) => log.operatorName).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [logs],
  );
  const rangeInvalid =
    Boolean(filters.startAt && filters.endAt) &&
    new Date(filters.startAt).getTime() > new Date(filters.endAt).getTime();
  const exportDisabled =
    dashboard.filteredReadings.length === 0 || rangeInvalid || exporting !== null || isLoading;
  const selectedAudit = useMemo(
    () => (selectedLogForAudit ? buildReadingAudit(selectedLogForAudit, logs) : null),
    [logs, selectedLogForAudit],
  );
  const inconsistentReadingIds = useMemo(
    () => new Set(dashboard.issues.map((issue) => issue.reading?.id).filter(Boolean)),
    [dashboard.issues],
  );

  const updateFilter = <Key extends keyof HorometroFilters>(
    key: Key,
    value: HorometroFilters[Key],
  ) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const applyPeriod = (kind: "today" | "last7" | "month") => {
    setFilters((current) => ({ ...current, ...periodRange(kind) }));
  };

  const toggleFleet = (fleet: string) => {
    setExpandedFleets((current) => {
      const next = new Set(current);
      if (next.has(fleet)) next.delete(fleet);
      else next.add(fleet);
      return next;
    });
  };

  const changeSort = (key: ReadingSortKey) => {
    if (key === sortKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDirection(key === "createdAt" ? "desc" : "asc");
  };

  const openDailyDetails = (row: DailyHourRow) => {
    const reading = row.finalReading || row.readings.at(-1) || null;
    if (reading) setSelectedLogForAudit(reading);
  };

  const runExport = async (kind: Exclude<ExportKind, null>) => {
    if (dashboard.filteredReadings.length === 0) {
      toast.info("Não há dados filtrados para exportar.");
      return;
    }
    if (rangeInvalid) {
      toast.error("O período inicial deve ser anterior ao período final.");
      return;
    }
    setExporting(kind);
    const report = createHorometroExportReport(dashboard, filters);
    try {
      if (kind === "excel") await exportHorometroExcel(report);
      else await exportHorometroPdf(report);
      toast.success(
        kind === "excel"
          ? "Excel gerado com os filtros ativos."
          : "PDF gerado com os filtros ativos.",
      );
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o arquivo.");
    } finally {
      setExporting(null);
    }
  };

  return (
    <AppLayout currentTab="horometros">
      <div className="space-y-6 pb-8">
        <header className="flex flex-col gap-4 border-b border-border/50 pb-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.25em] text-primary">
              <TimerReset className="h-4 w-4" />
              Controle operacional
            </div>
            <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">
              Controle de Horômetros
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Acompanhamento de leituras, horas trabalhadas e auditoria por frota.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exportDisabled}
              onClick={() => void runExport("excel")}
              className="gap-2"
              title={
                dashboard.filteredReadings.length === 0 ? "Não há dados para exportar" : undefined
              }
            >
              {exporting === "excel" ? <RefreshCw className="animate-spin" /> : <FileSpreadsheet />}
              Exportar Excel
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exportDisabled}
              onClick={() => void runExport("pdf")}
              className="gap-2"
              title={
                dashboard.filteredReadings.length === 0 ? "Não há dados para exportar" : undefined
              }
            >
              {exporting === "pdf" ? <RefreshCw className="animate-spin" /> : <FileText />}
              Exportar PDF
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void loadLogs()}
              disabled={isLoading}
              className="gap-2"
            >
              <RefreshCw className={isLoading ? "animate-spin" : ""} />
              Atualizar
            </Button>
          </div>
        </header>
        <section className="rounded-xl border border-border/60 bg-card shadow-sm">
          <div className="flex flex-col gap-2 border-b border-border/50 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              <div>
                <h2 className="text-sm font-bold text-foreground">Filtros do relatório</h2>
                <p className="text-[10px] text-muted-foreground">
                  O período considera a data e a hora de registro.
                </p>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground">
              {lastUpdatedAt
                ? "Dados atualizados em " +
                  lastUpdatedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
                : "Aguardando atualização"}
            </p>
          </div>

          <div className="space-y-4 p-4">
            <div className="grid gap-3 xl:grid-cols-12">
              <label className="space-y-1.5 xl:col-span-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Período inicial
                </span>
                <input
                  type="datetime-local"
                  value={filters.startAt}
                  onChange={(event) => updateFilter("startAt", event.target.value)}
                  className={inputClassName}
                />
              </label>
              <label className="space-y-1.5 xl:col-span-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Período final
                </span>
                <input
                  type="datetime-local"
                  value={filters.endAt}
                  onChange={(event) => updateFilter("endAt", event.target.value)}
                  className={inputClassName}
                />
              </label>
              <div className="space-y-1.5 xl:col-span-6">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Atalhos de período
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => applyPeriod("today")}
                  >
                    Hoje
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => applyPeriod("last7")}
                  >
                    Últimos 7 dias
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => applyPeriod("month")}
                  >
                    Este mês
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setFilters({ ...EMPTY_HOROMETRO_FILTERS })}
                    className="gap-1 text-muted-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar filtros
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-3 xl:grid-cols-12">
              <label className="space-y-1.5 xl:col-span-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Buscar por frota
                </span>
                <span className="relative block">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={filters.fleetQuery}
                    onChange={(event) => updateFilter("fleetQuery", event.target.value)}
                    placeholder="Ex.: 16, 0016 ou FR-016"
                    className={cn(inputClassName, "pl-9")}
                  />
                </span>
              </label>
              <label className="space-y-1.5 xl:col-span-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Obra
                </span>
                <Select value={filters.obra} onValueChange={(value) => updateFilter("obra", value)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Todas as obras" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas as obras</SelectItem>
                    {obras.map((obra) => (
                      <SelectItem key={obra} value={obra}>
                        {obra}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-1.5 xl:col-span-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Status
                </span>
                <Select
                  value={filters.status}
                  onValueChange={(value) => updateFilter("status", value)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Todos os status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os status</SelectItem>
                    <SelectItem value="aprovado">Aprovadas</SelectItem>
                    <SelectItem value="pendente_revisao">Pendentes</SelectItem>
                    <SelectItem value="rejeitado">Rejeitadas</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-1.5 xl:col-span-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Operador
                </span>
                <Select
                  value={filters.operator}
                  onValueChange={(value) => updateFilter("operator", value)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Todos os operadores" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os operadores</SelectItem>
                    {operators.map((operator) => (
                      <SelectItem key={operator} value={operator}>
                        {operator}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            </div>

            <div
              className={cn(
                "flex min-h-8 flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-[10px]",
                rangeInvalid
                  ? "border-status-error/40 bg-status-error/10 text-status-error"
                  : "border-border/50 bg-background/50 text-muted-foreground",
              )}
            >
              <Filter className="h-3.5 w-3.5 shrink-0" />
              {rangeInvalid ? (
                <strong>O período inicial deve ser anterior ao período final.</strong>
              ) : activeFilters.length === 0 ? (
                <span>Sem período informado: exibindo todos os registros disponíveis.</span>
              ) : (
                <>
                  <span className="font-bold text-foreground">Filtros ativos:</span>
                  {activeFilters.map(([label, value]) => (
                    <span
                      key={label}
                      className="rounded-full border border-border bg-muted px-2 py-0.5"
                    >
                      {label}: {value}
                    </span>
                  ))}
                  <span className="ml-auto">
                    Exportações usarão exatamente este recorte ({dashboard.filteredReadings.length}{" "}
                    leituras).
                  </span>
                </>
              )}
            </div>
          </div>
        </section>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Total de leituras"
            value={dashboard.stats.totalReadings.toLocaleString("pt-BR")}
            icon={<Clock3 className="h-5 w-5" />}
            tone="primary"
          />
          <MetricCard
            label="Frotas com leitura no período"
            value={dashboard.stats.fleetsWithReadings.toLocaleString("pt-BR")}
            icon={<Truck className="h-5 w-5" />}
            tone="info"
          />
          <MetricCard
            label="Total de horas calculadas"
            value={formatHours(dashboard.stats.totalHours)}
            icon={<TimerReset className="h-5 w-5" />}
            tone="success"
            helper="Somente linhas válidas"
          />
          <MetricCard
            label="Leituras pendentes de revisão"
            value={dashboard.stats.pendingReadings.toLocaleString("pt-BR")}
            icon={<AlertTriangle className="h-5 w-5" />}
            tone="warning"
          />
          <MetricCard
            label="Inconsistências encontradas"
            value={dashboard.stats.inconsistencies.toLocaleString("pt-BR")}
            icon={<ShieldAlert className="h-5 w-5" />}
            tone="danger"
          />
        </section>
        <section className="space-y-4 rounded-xl border border-border/60 bg-card p-4 shadow-sm">
          <SectionHeading
            icon={<CalendarDays className="h-4 w-4" />}
            title="Horas trabalhadas por dia"
            description="Agrupamento por data, frota e obra. Pendências e rejeições permanecem visíveis, mas não somam horas."
            action={
              <div className="rounded-lg border border-primary/20 bg-primary/10 px-3 py-2 text-right">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total válido do período
                </span>
                <strong className="mono text-sm text-primary">
                  {formatHours(dashboard.stats.totalHours)}
                </strong>
              </div>
            }
          />

          {isLoading ? (
            <div className="flex min-h-44 items-center justify-center gap-2 text-sm text-muted-foreground">
              <RefreshCw className="h-5 w-5 animate-spin text-primary" />
              Carregando leituras...
            </div>
          ) : dashboard.dailyRows.length === 0 ? (
            <EmptyTableState>Ajuste os filtros para visualizar o resumo diário.</EmptyTableState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border/50">
              <table className="w-full min-w-[1120px] text-left text-xs">
                <thead className="bg-muted/70 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-3">Data</th>
                    <th className="px-3 py-3">Frota</th>
                    <th className="px-3 py-3">Obra</th>
                    <th className="px-3 py-3 text-right">Horômetro inicial</th>
                    <th className="px-3 py-3 text-right">Horômetro final</th>
                    <th className="px-3 py-3 text-right">Horas trabalhadas</th>
                    <th className="px-3 py-3 text-center">Qtd. leituras</th>
                    <th className="px-3 py-3">Situação</th>
                    <th className="px-3 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {dashboard.dailyRows.map((row) => (
                    <tr
                      key={row.id}
                      className={cn(
                        row.isInconsistency
                          ? "bg-status-error/5"
                          : row.situation === "pending_review"
                            ? "bg-status-warning/5"
                            : "hover:bg-muted/30",
                      )}
                    >
                      <td className="px-3 py-3 font-medium text-foreground">
                        {formatDate(row.date)}
                      </td>
                      <td className="px-3 py-3">
                        <span className="mono rounded-md border border-primary/30 bg-primary/10 px-2 py-1 font-bold text-primary">
                          {row.fleetLabel}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-1.5 text-foreground">
                          <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                          {row.obra}
                        </span>
                      </td>
                      <td className="mono px-3 py-3 text-right text-muted-foreground">
                        {formatHours(row.initialValue)}
                      </td>
                      <td className="mono px-3 py-3 text-right font-bold text-foreground">
                        {formatHours(row.finalValue)}
                      </td>
                      <td
                        className={cn(
                          "mono px-3 py-3 text-right font-black",
                          row.isInconsistency
                            ? "text-status-error"
                            : row.isCounted
                              ? "text-status-success"
                              : "text-muted-foreground",
                        )}
                      >
                        {formatHours(row.workedHours)}
                      </td>
                      <td className="mono px-3 py-3 text-center">{row.readingCount}</td>
                      <td className="px-3 py-3">
                        <SituationPill situation={row.situation} label={row.situationLabel} />
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1"
                          onClick={() => openDailyDetails(row)}
                          disabled={row.readings.length === 0}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Ver detalhes
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="space-y-4 rounded-xl border border-border/60 bg-card p-4 shadow-sm">
          <SectionHeading
            icon={<Layers3 className="h-4 w-4" />}
            title="Resumo por frota"
            description="Visão consolidada do período. Expanda uma frota para conferir dias e leituras relacionadas."
          />

          {dashboard.fleetSummaries.length === 0 ? (
            <EmptyTableState>Nenhuma frota possui leitura no recorte atual.</EmptyTableState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border/50">
              <table className="w-full min-w-[1040px] text-left text-xs">
                <thead className="bg-muted/70 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-3" aria-label="Expandir" />
                    <th className="px-3 py-3">Frota</th>
                    <th className="px-3 py-3">Obra atual</th>
                    <th className="px-3 py-3 text-center">Dias com leitura</th>
                    <th className="px-3 py-3 text-right">Horas totais</th>
                    <th className="px-3 py-3 text-right">Último horômetro</th>
                    <th className="px-3 py-3">Última leitura</th>
                    <th className="px-3 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {dashboard.fleetSummaries.map((summary) => {
                    const expanded = expandedFleets.has(summary.fleet);
                    return (
                      <Fragment key={summary.fleet}>
                        <tr
                          className="cursor-pointer hover:bg-muted/30"
                          onClick={() => toggleFleet(summary.fleet)}
                        >
                          <td className="px-3 py-3 text-primary">
                            {expanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span className="mono font-bold text-primary">
                              {summary.fleetLabel}
                            </span>
                          </td>
                          <td className="px-3 py-3">{summary.currentObra}</td>
                          <td className="mono px-3 py-3 text-center">{summary.daysWithReading}</td>
                          <td className="mono px-3 py-3 text-right font-black text-status-success">
                            {formatHours(summary.totalHours)}
                          </td>
                          <td className="mono px-3 py-3 text-right font-bold">
                            {formatHours(summary.lastHorometer)}
                          </td>
                          <td className="mono px-3 py-3 text-[11px] text-muted-foreground">
                            {formatDateTime(summary.lastReadingAt)}
                          </td>
                          <td className="px-3 py-3">
                            <FleetStatusPill summary={summary} />
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-background/60">
                            <td colSpan={8} className="p-3">
                              <div className="rounded-lg border border-border/50 bg-surface-lowest/40 p-3">
                                <div className="mb-3 flex items-center justify-between">
                                  <div>
                                    <p className="text-xs font-bold text-foreground">
                                      Dias e leituras de {summary.fleetLabel}
                                    </p>
                                    <p className="text-[10px] text-muted-foreground">
                                      {summary.readings.length} leitura(s) no período filtrado
                                    </p>
                                  </div>
                                  <span className="mono text-xs font-bold text-primary">
                                    {formatHours(summary.totalHours)}
                                  </span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full min-w-[820px] text-[11px]">
                                    <thead className="text-[9px] uppercase tracking-wider text-muted-foreground">
                                      <tr>
                                        <th className="px-2 py-2">Data</th>
                                        <th className="px-2 py-2">Obra</th>
                                        <th className="px-2 py-2 text-center">Leituras</th>
                                        <th className="px-2 py-2 text-right">Inicial</th>
                                        <th className="px-2 py-2 text-right">Final</th>
                                        <th className="px-2 py-2 text-right">Horas</th>
                                        <th className="px-2 py-2">Situação</th>
                                        <th className="px-2 py-2 text-right">Ação</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/30">
                                      {summary.days.map((day) => (
                                        <tr key={day.id}>
                                          <td className="px-2 py-2">{formatDate(day.date)}</td>
                                          <td className="px-2 py-2">{day.obra}</td>
                                          <td className="mono px-2 py-2 text-center">
                                            {day.readingCount}
                                          </td>
                                          <td className="mono px-2 py-2 text-right">
                                            {formatHours(day.initialValue)}
                                          </td>
                                          <td className="mono px-2 py-2 text-right">
                                            {formatHours(day.finalValue)}
                                          </td>
                                          <td
                                            className={cn(
                                              "mono px-2 py-2 text-right font-bold",
                                              day.isInconsistency && "text-status-error",
                                            )}
                                          >
                                            {formatHours(day.workedHours)}
                                          </td>
                                          <td className="px-2 py-2">
                                            <SituationPill
                                              situation={day.situation}
                                              label={day.situationLabel}
                                            />
                                          </td>
                                          <td className="px-2 py-2 text-right">
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="sm"
                                              onClick={(event) => {
                                                event.stopPropagation();
                                                openDailyDetails(day);
                                              }}
                                            >
                                              Ver detalhes
                                            </Button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="rounded-xl border border-border/60 bg-card p-4 shadow-sm">
          <SectionHeading
            icon={<History className="h-4 w-4" />}
            title="Histórico detalhado de leituras"
            description="Consulte a evidência original e a trilha de auditoria sem alterar o registro."
            action={
              <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-[10px] font-bold text-muted-foreground">
                <ShieldAlert className="h-3.5 w-3.5 text-primary" />
                Somente consulta
              </span>
            }
          />

          {isLoading ? (
            <div className="flex min-h-44 items-center justify-center gap-2 text-sm text-muted-foreground">
              <RefreshCw className="h-4 w-4 animate-spin" />
              Carregando leituras...
            </div>
          ) : sortedLogs.length === 0 ? (
            <EmptyTableState>
              Revise o período ou os demais filtros para consultar o histórico.
            </EmptyTableState>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[1180px] text-left text-xs">
                <thead className="border-y border-border/50 bg-background/70 text-[9px] font-black uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-3">Foto</th>
                    <th className="px-3 py-3">
                      <SortButton
                        label="Data / Hora"
                        sortKey="createdAt"
                        activeKey={sortKey}
                        direction={sortDirection}
                        onSort={changeSort}
                      />
                    </th>
                    <th className="px-3 py-3">
                      <SortButton
                        label="Frota"
                        sortKey="fleet"
                        activeKey={sortKey}
                        direction={sortDirection}
                        onSort={changeSort}
                      />
                    </th>
                    <th className="px-3 py-3">Obra</th>
                    <th className="px-3 py-3 text-right">
                      <SortButton
                        label="Valor confirmado"
                        sortKey="horometroValue"
                        activeKey={sortKey}
                        direction={sortDirection}
                        onSort={changeSort}
                        align="right"
                      />
                    </th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Confiança IA</th>
                    <th className="px-3 py-3">Operador</th>
                    <th className="px-3 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {sortedLogs.map((log) => {
                    const hasInconsistency = inconsistentReadingIds.has(log.id);
                    return (
                      <tr
                        key={log.id}
                        tabIndex={0}
                        onClick={() => setSelectedLogForAudit(log)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedLogForAudit(log);
                          }
                        }}
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-muted/30 focus:bg-muted/30 focus:outline-none",
                          hasInconsistency && "bg-status-error/5",
                        )}
                      >
                        <td className="px-3 py-2.5">
                          {log.photoUrl ? (
                            <img
                              src={log.photoUrl}
                              alt={"Foto da leitura da frota " + log.fleetLabel}
                              className="h-10 w-14 rounded-md border border-border object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div className="flex h-10 w-14 items-center justify-center rounded-md border border-dashed border-border bg-muted/40 text-[9px] text-muted-foreground">
                              Sem foto
                            </div>
                          )}
                        </td>
                        <td className="mono whitespace-nowrap px-3 py-2.5 text-[11px]">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                              <Truck className="h-3.5 w-3.5" />
                            </span>
                            <div>
                              <p className="font-black text-foreground">
                                {log.fleetLabel || log.fleet}
                              </p>
                              <p className="mono text-[9px] text-muted-foreground">{log.fleet}</p>
                            </div>
                          </div>
                        </td>
                        <td className="max-w-44 truncate px-3 py-2.5" title={log.obra}>
                          {log.obra}
                        </td>
                        <td
                          className={cn(
                            "mono px-3 py-2.5 text-right font-black",
                            hasInconsistency && "text-status-error",
                          )}
                        >
                          {formatHours(log.horometroValue)}
                        </td>
                        <td className="px-3 py-2.5">
                          <ReadingStatusPill status={log.status} />
                        </td>
                        <td className="mono px-3 py-2.5 text-right">
                          {log.ocrConfidence === null || log.ocrConfidence === undefined
                            ? "—"
                            : Math.round(log.ocrConfidence) + "%"}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center gap-1.5">
                            <UserRound className="h-3.5 w-3.5 text-muted-foreground" />
                            {log.operatorName || "Não informado"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="gap-1.5"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedLogForAudit(log);
                            }}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Ver detalhes
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span className="inline-flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-primary" />
            As horas somam somente leituras válidas e aprovadas. Inconsistências são exibidas, mas
            não entram no total.
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Download className="h-3.5 w-3.5 text-primary" />
            Excel e PDF respeitam exatamente os filtros ativos
          </span>
        </aside>
        <Dialog
          open={selectedLogForAudit !== null}
          onOpenChange={(open) => !open && setSelectedLogForAudit(null)}
        >
          <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto border-border bg-card">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <ShieldAlert className="h-5 w-5 text-primary" />
                Auditoria da leitura
              </DialogTitle>
              <DialogDescription>
                Evidência original, contexto operacional e comparação com a leitura válida anterior.
              </DialogDescription>
            </DialogHeader>

            {selectedAudit && (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-border bg-background">
                    {selectedAudit.reading.photoUrl ? (
                      <img
                        src={selectedAudit.reading.photoUrl}
                        alt={"Evidência original da frota " + selectedAudit.reading.fleetLabel}
                        className="aspect-[4/3] w-full object-contain"
                      />
                    ) : (
                      <div className="flex aspect-[4/3] items-center justify-center text-sm text-muted-foreground">
                        Foto original não disponível
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-border/60 bg-background/70 p-3">
                    <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                      Texto bruto do OCR
                    </p>
                    <p className="mono whitespace-pre-wrap break-words text-xs text-foreground">
                      {selectedAudit.reading.rawOcrText || "OCR não informado"}
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
                    <p className="text-[10px] font-black uppercase tracking-wider text-primary">
                      Valor confirmado
                    </p>
                    <p className="mono mt-1 text-3xl font-black text-foreground">
                      {formatHours(selectedAudit.reading.horometroValue)}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <ReadingStatusPill status={selectedAudit.reading.status} />
                      {selectedAudit.isInconsistency && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-status-error/30 bg-status-error/10 px-2 py-1 text-[10px] font-bold text-status-error">
                          <AlertTriangle className="h-3 w-3" /> Inconsistência
                        </span>
                      )}
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg border border-border/60 bg-background/60 p-3">
                      <dt className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                        Frota
                      </dt>
                      <dd className="mt-1 font-bold text-foreground">
                        {selectedAudit.reading.fleetLabel || selectedAudit.reading.fleet}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/60 p-3">
                      <dt className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                        Obra
                      </dt>
                      <dd className="mt-1 font-bold text-foreground">
                        {selectedAudit.reading.obra}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/60 p-3">
                      <dt className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                        Data e hora
                      </dt>
                      <dd className="mono mt-1 text-foreground">
                        {formatDateTime(selectedAudit.reading.createdAt)}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/60 p-3">
                      <dt className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                        Operador
                      </dt>
                      <dd className="mt-1 font-bold text-foreground">
                        {selectedAudit.reading.operatorName || "Não informado"}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/60 p-3">
                      <dt className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                        Confiança IA
                      </dt>
                      <dd className="mono mt-1 text-foreground">
                        {selectedAudit.reading.ocrConfidence === null ||
                        selectedAudit.reading.ocrConfidence === undefined
                          ? "Não informada"
                          : Math.round(selectedAudit.reading.ocrConfidence) + "%"}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/60 p-3">
                      <dt className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                        Tipo de lançamento
                      </dt>
                      <dd className="mt-1 font-bold capitalize text-foreground">
                        {selectedAudit.reading.type}
                      </dd>
                    </div>
                  </dl>

                  <div className="rounded-xl border border-border/60 bg-background/60 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <History className="h-4 w-4 text-primary" />
                      <p className="text-xs font-black uppercase tracking-wider text-foreground">
                        Comparação sequencial
                      </p>
                    </div>
                    {selectedAudit.previousValidReading ? (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                            Leitura válida anterior
                          </p>
                          <p className="mono mt-1 text-lg font-black">
                            {formatHours(selectedAudit.previousValidReading.horometroValue)}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {formatDateTime(selectedAudit.previousValidReading.createdAt)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                            Diferença
                          </p>
                          <p
                            className={cn(
                              "mono mt-1 text-lg font-black",
                              selectedAudit.difference !== null && selectedAudit.difference < 0
                                ? "text-status-error"
                                : "text-status-success",
                            )}
                          >
                            {formatHours(selectedAudit.difference)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Não há leitura válida anterior para esta frota e obra.
                      </p>
                    )}
                  </div>

                  <div
                    className={cn(
                      "rounded-xl border p-4 text-xs",
                      selectedAudit.reason
                        ? "border-status-warning/30 bg-status-warning/10"
                        : "border-status-success/30 bg-status-success/10",
                    )}
                  >
                    <p className="mb-1 font-black text-foreground">
                      Motivo / observação da auditoria
                    </p>
                    <p className="text-muted-foreground">
                      {selectedAudit.reason || "Nenhuma inconsistência identificada nesta leitura."}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
