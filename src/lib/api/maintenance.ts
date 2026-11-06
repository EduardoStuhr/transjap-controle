import { createServerFn } from "@tanstack/react-start";
import { requireServerAuthUser } from "@/lib/api/auth";
import {
  deleteStoreDocument,
  getStoreDocument,
  listStoreDocuments,
  upsertStoreDocument,
} from "@/lib/api/store-documents";
import { isAdminUser } from "@/lib/auth-users";
import type { MaintenanceRecord } from "@/lib/maintenance-store";

const MAINTENANCE_MODULE = "maintenance-records";
const DELETED_MAINTENANCE_MODULE = "maintenance-deleted-records";

async function assertMaintenanceNotDeleted(id: string) {
  if (await getStoreDocument(DELETED_MAINTENANCE_MODULE, id)) {
    throw new Error("Esta manutenção foi excluída. Atualize a lista.");
  }
}

const DELETE_FORBIDDEN = "Apenas administradores podem excluir manutencao.";

export const listMaintenance = createServerFn({ method: "GET" }).handler(async () => {
  const [records, deleted] = await Promise.all([
    listStoreDocuments<MaintenanceRecord>(MAINTENANCE_MODULE),
    listStoreDocuments<{ id: string }>(DELETED_MAINTENANCE_MODULE),
  ]);
  const deletedIds = new Set(deleted.map((record) => record.id));
  return { records: records.filter((record) => !deletedIds.has(record.id)) };
});

export const createMaintenanceRecord = createServerFn({ method: "POST" })
  .inputValidator((record: MaintenanceRecord) => record)
  .handler(async ({ data }) => {
    await assertMaintenanceNotDeleted(data.id);
    return upsertStoreDocument(MAINTENANCE_MODULE, data.id, data);
  });

export const updateMaintenanceRecord = createServerFn({ method: "POST" })
  .inputValidator((record: MaintenanceRecord) => record)
  .handler(async ({ data }) => {
    await assertMaintenanceNotDeleted(data.id);
    return upsertStoreDocument(MAINTENANCE_MODULE, data.id, data);
  });

export const deleteMaintenanceRecord = createServerFn({ method: "POST" })
  .inputValidator((id: string) => id)
  .handler(async ({ data }) => {
    const user = await requireServerAuthUser();
    if (!isAdminUser(user)) {
      throw new Response(DELETE_FORBIDDEN, { status: 403 });
    }

    const existing = await getStoreDocument<MaintenanceRecord>(MAINTENANCE_MODULE, data);
    if (!existing) {
      throw new Response("Manutencao nao encontrada ou ja excluida.", { status: 404 });
    }

    await upsertStoreDocument(DELETED_MAINTENANCE_MODULE, data, {
      id: data,
      deletedAt: new Date().toISOString(),
    });
    await deleteStoreDocument(MAINTENANCE_MODULE, data);
    return { success: true, error: null };
  });
