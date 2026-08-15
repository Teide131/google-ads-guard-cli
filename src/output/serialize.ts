import { open } from "node:fs/promises";
import path from "node:path";
import { GuardError } from "../errors.js";
import type { EvidenceEnvelope } from "../analysis/types.js";

export type OutputFormat = "json" | "ndjson" | "csv";

function flatten(value: unknown, prefix = "", result: Record<string, unknown> = {}): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    result[prefix || "value"] = value;
    return result;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (typeof child === "object" && child !== null && !Array.isArray(child)) flatten(child, next, result);
    else result[next] = child;
  }
  return result;
}

function csvCell(value: unknown): string {
  const text = value === undefined || value === null ? "" : typeof value === "string" ? value : JSON.stringify(value);
  return `"${text.replace(/"/gu, '""')}"`;
}

function csvEnvelope(envelope: EvidenceEnvelope<unknown>): string {
  if (!Array.isArray(envelope.data)) {
    throw new GuardError("INVALID_INPUT", "CSV output requires array data.");
  }
  const metadata = {
    "_meta.schemaVersion": envelope.schemaVersion,
    "_meta.generatedAt": envelope.generatedAt,
    "_meta.command": envelope.command,
    "_meta.profile": envelope.source.profile,
    "_meta.customerId": envelope.source.customer.id,
    "_meta.requestIds": envelope.source.requestIds,
  };
  const rows: Record<string, unknown>[] = envelope.data.map((item) => ({ ...metadata, ...flatten(item) }));
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))].sort();
  return [headers.map(csvCell).join(","), ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(","))].join("\n") + "\n";
}

export function serializeEnvelope(envelope: EvidenceEnvelope<unknown>, format: OutputFormat): string {
  if (format === "json") return JSON.stringify(envelope, null, 2) + "\n";
  if (format === "csv") return csvEnvelope(envelope);
  const { data, ...metadata } = envelope;
  const lines = [JSON.stringify({ type: "metadata", ...metadata })];
  if (Array.isArray(data)) {
    for (const item of data) lines.push(JSON.stringify({ type: "data", value: item }));
  } else {
    lines.push(JSON.stringify({ type: "data", value: data }));
  }
  return lines.join("\n") + "\n";
}

export async function writeOutput(serialized: string, outputPath?: string): Promise<void> {
  if (outputPath === undefined) {
    process.stdout.write(serialized);
    return;
  }
  if (!path.isAbsolute(outputPath)) {
    throw new GuardError("INVALID_INPUT", "Output path must be absolute.");
  }
  let handle;
  try {
    handle = await open(outputPath, "wx");
    await handle.writeFile(serialized, "utf8");
  } catch (error) {
    const code = typeof error === "object" && error !== null ? (error as NodeJS.ErrnoException).code : undefined;
    if (code === "EEXIST") throw new GuardError("OUTPUT_EXISTS", "Output path already exists; choose a new path.");
    throw error;
  } finally {
    await handle?.close();
  }
}
