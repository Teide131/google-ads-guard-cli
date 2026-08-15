#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { loadProfile, type GuardProfile } from "./config/profile.js";
import { resolveAuth } from "./auth/provider.js";
import { GuardError, asGuardError } from "./errors.js";
import { redactSensitive } from "./redact.js";
import { GuardService } from "./service.js";
import { serializeEnvelope, writeOutput, type OutputFormat } from "./output/serialize.js";
import { validateEnum, validateSegment } from "./validation.js";

interface GlobalOptions {
  profile?: string;
  format: string;
  out?: string;
}

function globals(command: Command): GlobalOptions {
  return command.optsWithGlobals() as GlobalOptions;
}

function requireAbsolute(value: string | undefined, label: string): string {
  if (!value) throw new GuardError("INVALID_INPUT", `${label} is required.`);
  if (!path.isAbsolute(value)) throw new GuardError("INVALID_INPUT", `${label} must be an absolute path.`);
  return value;
}

async function serviceFor(command: Command): Promise<{ service: GuardService; profile: GuardProfile }> {
  const options = globals(command);
  const profile = await loadProfile(requireAbsolute(options.profile, "--profile"));
  const auth = await resolveAuth(profile);
  return { profile, service: new GuardService(profile, auth) };
}

async function emit(value: unknown, command: Command): Promise<void> {
  const options = globals(command);
  const format = validateEnum(options.format, ["json", "ndjson", "csv"] as const, "Output format") as OutputFormat;
  await writeOutput(serializeEnvelope(value as Parameters<typeof serializeEnvelope>[0], format), options.out);
}

function addDateOptions(command: Command): Command {
  return command
    .requiredOption("--start <YYYY-MM-DD>", "inclusive start date")
    .requiredOption("--end <YYYY-MM-DD>", "inclusive end date");
}

const program = new Command()
  .name("google-ads-guard")
  .description("Read-only Google Ads evidence, audits, and guarded recommendations")
  .version("0.1.0")
  .option("--profile <absolute-path>", "strict local profile (contains no secret values)")
  .option("--format <format>", "json, ndjson, or csv", "json")
  .option("--out <absolute-path>", "create a new output file; existing files are never overwritten");

program.command("doctor")
  .description("validate the local profile without resolving credentials or calling Google Ads")
  .action(async (_options, command: Command) => {
    const options = globals(command);
    const profilePath = requireAbsolute(options.profile, "--profile");
    const profile = await loadProfile(profilePath);
    process.stdout.write(`${JSON.stringify({
      ok: true,
      readOnly: true,
      networkCalled: false,
      credentialsResolved: false,
      profile: profile.name,
      apiVersion: profile.apiVersion,
      authProvider: profile.auth.type,
      managerCustomerId: profile.managerCustomerId ?? null,
      allowedCustomers: profile.allowedCustomers.map(({ id, name, currencyCode, timeZone }) => ({ id, name, currencyCode, timeZone })),
    }, null, 2)}\n`);
  });

const profileCommand = program.command("profile").description("local profile operations");
profileCommand.command("validate")
  .argument("<absolute-profile>")
  .description("validate a profile file without authentication or API access")
  .action(async (profilePath: string) => {
    const profile = await loadProfile(requireAbsolute(profilePath, "Profile path"));
    process.stdout.write(`${JSON.stringify({ ok: true, readOnly: true, networkCalled: false, profile }, null, 2)}\n`);
  });

program.command("query")
  .argument("<customer-id>")
  .requiredOption("--file <absolute-path>", "read GAQL from a file so queries and secrets are not shell arguments")
  .requiredOption("--allow-raw-query", "acknowledge use of the guarded raw SELECT path")
  .description("run one bounded read-only GAQL SELECT query")
  .action(async (customerId: string, options: { file: string }, command: Command) => {
    const queryPath = requireAbsolute(options.file, "--file");
    const gaql = await readFile(queryPath, "utf8");
    const { service } = await serviceFor(command);
    await emit(await service.rawQuery(customerId, gaql), command);
  });

addDateOptions(program.command("snapshot")
  .argument("<customer-id>")
  .option("--segment <segment...>", "allowlisted segments: device, ad_network_type, day_of_week, hour_of_day")
  .description("return a bounded campaign performance snapshot"))
  .action(async (customerId: string, options: { start: string; end: string; segment?: string[] }, command: Command) => {
    const segments = (options.segment ?? []).map(validateSegment);
    const { service } = await serviceFor(command);
    await emit(await service.snapshot(customerId, options.start, options.end, segments), command);
  });

const audit = program.command("audit").description("evidence-backed configuration audits");
audit.command("tracking")
  .argument("<customer-id>")
  .description("audit conversion-action configuration")
  .action(async (customerId: string, _options, command: Command) => {
    const { service } = await serviceFor(command);
    await emit(await service.trackingAudit(customerId), command);
  });
audit.command("structure")
  .argument("<customer-id>")
  .description("inventory campaigns, groups, ads, keywords, and campaign negatives")
  .action(async (customerId: string, _options, command: Command) => {
    const { service } = await serviceFor(command);
    await emit(await service.structureAudit(customerId), command);
  });

program.command("health")
  .argument("<customer-id>")
  .description("score tracking and structural findings; this is not a performance score")
  .action(async (customerId: string, _options, command: Command) => {
    const { service } = await serviceFor(command);
    await emit(await service.health(customerId), command);
  });

const recommend = program.command("recommend").description("generate proposals only; never mutate an account");
for (const specification of [
  { name: "negatives", description: "screen search terms for negative-keyword review", run: (service: GuardService, id: string, start: string, end: string) => service.negativeRecommendations(id, start, end) },
  { name: "budget", description: "screen budget evidence against configured targets", run: (service: GuardService, id: string, start: string, end: string) => service.budgetRecommendations(id, start, end) },
  { name: "bid", description: "screen bid evidence against configured target CPA", run: (service: GuardService, id: string, start: string, end: string) => service.bidRecommendations(id, start, end) },
] as const) {
  addDateOptions(recommend.command(specification.name).argument("<customer-id>").description(specification.description))
    .action(async (customerId: string, options: { start: string; end: string }, command: Command) => {
      const { service } = await serviceFor(command);
      await emit(await specification.run(service, customerId, options.start, options.end), command);
    });
}

program.command("explain")
  .argument("<absolute-report>")
  .description("summarize a previously saved JSON evidence envelope without network access")
  .action(async (reportPath: string) => {
    const text = await readFile(requireAbsolute(reportPath, "Report path"), "utf8");
    const report = JSON.parse(text) as Record<string, unknown>;
    const findings = Array.isArray(report.findings) ? report.findings : [];
    const recommendations = Array.isArray(report.recommendations) ? report.recommendations : [];
    process.stdout.write(`${JSON.stringify({
      command: report.command ?? "unknown",
      readOnly: report.readOnly === true,
      findings: findings.map((item) => {
        const finding = item as Record<string, unknown>;
        return { verdict: finding.verdict, severity: finding.severity, title: finding.title, consequence: finding.consequence };
      }),
      recommendations: recommendations.map((item) => {
        const recommendation = item as Record<string, unknown>;
        return { action: recommendation.action, confidence: recommendation.confidence, requiresApproval: recommendation.requiresApproval };
      }),
    }, null, 2)}\n`);
  });

program.configureOutput({
  outputError: (text, write) => write(redactSensitive(text)),
});

try {
  await program.parseAsync(process.argv);
} catch (error) {
  const guarded = asGuardError(error);
  const serialized = JSON.stringify({
    ok: false,
    error: guarded.code,
    message: redactSensitive(guarded.message),
    retryable: guarded.retryable,
    ...(guarded.details === undefined ? {} : { details: guarded.details }),
  });
  process.stderr.write(`${redactSensitive(serialized)}\n`);
  process.exitCode = 1;
}
