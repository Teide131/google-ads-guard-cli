import os from "node:os";

export function redactSensitive(value: string, secrets: readonly string[] = []): string {
  let redacted = value
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+/giu, "Bearer [REDACTED]")
    .replace(/(developer-token["'=:\s]+)[^\s,"']+/giu, "$1[REDACTED]")
    .replace(/(access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)(["'=:\s]+)[^\s,"']+/giu, "$1$2[REDACTED]");
  for (const secret of secrets) {
    if (secret.length >= 8) redacted = redacted.split(secret).join("[REDACTED]");
  }
  const home = os.homedir();
  if (home) redacted = redacted.split(home).join("[HOME]");
  return redacted;
}
