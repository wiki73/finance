import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";

import { AppError } from "@/lib/errors";
import { ingestReceiptEmail } from "@/lib/receipts/ingest";
import {
  getReceiptMailConfig,
  type ReceiptMailConfig,
} from "@/lib/receipts/config";
import type { IncomingReceiptEmail } from "@/lib/receipts/parser";
import type { ReceiptSyncStats } from "@/types";

const globalForReceiptSync = globalThis as unknown as {
  receiptSyncInProgress?: boolean;
};

const SENDER_SEARCH_CHUNK = 20;

function getMessageId(
  config: ReceiptMailConfig,
  uid: number,
  parsedMessageId?: string,
  envelopeMessageId?: string,
): string {
  const messageId = parsedMessageId?.trim() || envelopeMessageId?.trim();
  if (messageId) return messageId;
  return `imap:${config.user}:${config.mailbox}:${uid}`;
}

function getSenderAddress(value: unknown): string | null {
  if (!value) return null;

  if (Array.isArray(value)) {
    const first = value[0] as { address?: unknown } | undefined;
    return typeof first?.address === "string" ? first.address.toLowerCase() : null;
  }

  if (typeof value === "object") {
    const from = value as { value?: Array<{ address?: string }> };
    return from.value?.[0]?.address?.toLowerCase() ?? null;
  }

  return null;
}

async function searchMessageUids(
  client: ImapFlow,
  config: ReceiptMailConfig,
): Promise<number[]> {
  const senderQueries = config.senders.map((sender) => ({ from: sender }));
  const uids = new Set<number>();

  // Some IMAP servers cap the number of OR terms, so search in small groups.
  for (let index = 0; index < senderQueries.length; index += SENDER_SEARCH_CHUNK) {
    const group = senderQueries.slice(index, index + SENDER_SEARCH_CHUNK);
    const found = await client.search(
      {
        since: config.sinceDate,
        ...(group.length === 1 ? group[0] : { or: group }),
      },
      { uid: true },
    );
    for (const uid of found || []) uids.add(uid);
  }

  return Array.from(uids).sort((a, b) => a - b);
}

export async function syncReceipts(ownerId: string): Promise<ReceiptSyncStats> {
  const startedAt = Date.now();
  const config = getReceiptMailConfig();

  if (globalForReceiptSync.receiptSyncInProgress) {
    throw new AppError(
      409,
      "SYNC_IN_PROGRESS",
      "Синхронизация уже выполняется. Дождитесь её завершения",
    );
  }

  globalForReceiptSync.receiptSyncInProgress = true;

  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    logger: false,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 120_000,
  });

  client.on("error", (error) => {
    console.error("IMAP client error", error);
  });

  const stats: ReceiptSyncStats = {
    imported: 0,
    skipped: 0,
    failed: 0,
    pending: 0,
    found: 0,
    durationMs: 0,
  };

  try {
    await client.connect();
    const lock = await client.getMailboxLock(config.mailbox, { readOnly: true });

    try {
      const uids = await searchMessageUids(client, config);
      stats.found = uids.length;

      for (const uid of uids) {
        try {
          const message = await client.fetchOne(
            uid,
            { uid: true, source: true, envelope: true, internalDate: true },
            { uid: true },
          );

          if (!message) {
            stats.failed += 1;
            continue;
          }

          const parsed = message.source
            ? await simpleParser(message.source)
            : null;

          const senderEmail =
            getSenderAddress(parsed?.from) ??
            getSenderAddress(message.envelope?.from) ??
            "";

          if (!config.senders.includes(senderEmail.toLowerCase())) {
            stats.skipped += 1;
            continue;
          }

          const internalDate =
            message.internalDate instanceof Date
              ? message.internalDate
              : message.internalDate
                ? new Date(message.internalDate)
                : new Date();
          const receivedAt =
            parsed?.date instanceof Date ? parsed.date : internalDate;

          const email: IncomingReceiptEmail = {
            externalMessageId: getMessageId(
              config,
              uid,
              parsed?.messageId,
              message.envelope?.messageId,
            ),
            senderEmail,
            subject: parsed?.subject ?? message.envelope?.subject ?? "",
            text: parsed?.text ?? null,
            html: typeof parsed?.html === "string" ? parsed.html : null,
            receivedAt,
          };

          const outcome = await ingestReceiptEmail(ownerId, email);
          if (outcome.outcome === "imported") stats.imported += 1;
          else if (outcome.outcome === "skipped") stats.skipped += 1;
          else if (outcome.outcome === "pending") stats.pending += 1;
          else stats.failed += 1;
        } catch (error) {
          stats.failed += 1;
          console.error(`Failed to import IMAP message UID ${uid}`, error);
        }
      }
    } finally {
      lock.release();
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error("IMAP sync failed", error);
    throw new AppError(
      502,
      "IMAP_SYNC_FAILED",
      "Не удалось синхронизировать почту. Проверьте IMAP-настройки и подключение",
    );
  } finally {
    globalForReceiptSync.receiptSyncInProgress = false;
    await client.logout().catch(() => undefined);
  }

  stats.durationMs = Date.now() - startedAt;
  return stats;
}
