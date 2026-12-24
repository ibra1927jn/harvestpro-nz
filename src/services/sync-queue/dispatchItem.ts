/**
 * Envía un elemento de la cola a su procesador, validando antes el payload con Zod.
 */
import { bucketLedgerService } from '../bucket-ledger.service';
import { userService } from '../user.service';
import { toNZST } from '@/utils/nzst';
import type { QueuedSyncItem } from '../db';
import {
  processContract,
  processTransport,
  processTimesheet,
  processAttendance,
  processPicker,
  processQCInspection,
  processUnlink,
  processBin,
  processLeaveRequest,
  processChatReaction,
} from '../sync-processors';
import type { AttendancePayload, PickerPayload, QCInspectionPayload } from '../sync-processors';

export type SyncSchemas = typeof import('../sync.schemas');

type Handler = (item: QueuedSyncItem, schemas: SyncSchemas) => Promise<unknown>;

/**
 * Sin 'MESSAGE': el chat va por messageOutbox y ese procesador llamaba
 * sendMessage(receiverId, content, type) con la firma (conversationId,
 * senderId, content), así que nunca funcionó (auditoría 2026-10-23, punto 7).
 * Un elemento antiguo de ese tipo que quede en un móvil va a la cola de
 * fallidos como tipo desconocido (runQueuePass), no se pierde en silencio.
 */
const HANDLERS: Partial<Record<QueuedSyncItem['type'], Handler>> = {
  SCAN: (item, s) => {
    // 🔧 BUG-3 fix: validar el payload antes de procesarlo
    const scanData = s.ScanPayloadSchema.parse(item.payload);
    return bucketLedgerService.recordBucket({
      ...scanData,
      scanned_at: toNZST(new Date(item.timestamp)),
    } as Parameters<typeof bucketLedgerService.recordBucket>[0]);
  },
  ATTENDANCE: item => processAttendance(item.payload as AttendancePayload, item.updated_at),
  ASSIGNMENT: (item, s) => {
    const assignData = s.AssignmentPayloadSchema.parse(item.payload);
    return userService.assignUserToOrchard(assignData.userId, assignData.orchardId);
  },
  // Procesadores extraídos (Strategy), con validación Zod
  CONTRACT: (item, s) => processContract(s.ContractPayloadSchema.parse(item.payload), item.updated_at),
  TRANSPORT: (item, s) => processTransport(s.TransportPayloadSchema.parse(item.payload), item.updated_at),
  TIMESHEET: (item, s) => processTimesheet(s.TimesheetPayloadSchema.parse(item.payload), item.updated_at),
  PICKER: (item, s) => processPicker(s.PickerPayloadSchema.parse(item.payload) as PickerPayload),
  // Sin inspected_at (la guardó una versión anterior) vale la hora en que se guardó
  QC_INSPECTION: (item, s) =>
    processQCInspection({ inspected_at: toNZST(new Date(item.timestamp)), ...s.QCInspectionPayloadSchema.parse(item.payload) } as QCInspectionPayload),
  UNLINK: (item, s) => processUnlink(s.UnlinkPayloadSchema.parse(item.payload)),
  // Sin `at` (lo guardó una versión anterior) vale la hora en que se hizo: si no, pisaba lo más nuevo
  BIN: (item, s) => processBin({ at: toNZST(new Date(item.timestamp)), ...s.BinPayloadSchema.parse(item.payload) }),
  LEAVE_REQUEST: (item, s) => processLeaveRequest(s.LeaveRequestPayloadSchema.parse(item.payload)),
  CHAT_REACTION: (item, s) => processChatReaction(s.ChatReactionPayloadSchema.parse(item.payload)),
};

/**
 * Procesa el elemento. Devuelve false si el tipo es desconocido para esta versión
 * (no se ha enviado nada); lanza si el procesador o la validación fallan.
 */
export async function dispatchSyncItem(item: QueuedSyncItem, schemas: SyncSchemas): Promise<boolean> {
  const handler = Object.prototype.hasOwnProperty.call(HANDLERS, item.type) ? HANDLERS[item.type] : undefined;
  if (!handler) return false;
  await handler(item, schemas);
  return true;
}
