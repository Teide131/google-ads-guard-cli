import type { AuthMaterial } from "./auth/provider.js";
import type { GuardProfile } from "./config/profile.js";
import { GoogleAdsClient, type AccountIdentity, type QueryResult } from "./api/client.js";
import {
  analyzeSearchTerms,
  analyzeStructure,
  analyzeTracking,
  healthScore,
  recommendBids,
  recommendBudgets,
} from "./analysis/engine.js";
import type { EvidenceEnvelope, Finding, Recommendation, SourceMetadata } from "./analysis/types.js";
import {
  bidEvidenceQuery,
  budgetEvidenceQuery,
  campaignSnapshotQuery,
  searchTermsQuery,
  structureQueries,
  trackingAuditQuery,
} from "./gaql/recipes.js";

export interface CommandEvidence {
  data: unknown;
  findings?: Finding[];
  recommendations?: Recommendation[];
  warnings?: string[];
  dateRange?: { start: string; end: string };
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function sourceMetadata(
  profile: GuardProfile,
  auth: AuthMaterial,
  customer: AccountIdentity,
  results: readonly QueryResult[],
  dateRange?: { start: string; end: string },
): SourceMetadata {
  return {
    profile: profile.name,
    apiVersion: profile.apiVersion,
    authProvider: auth.provider,
    principal: auth.principal,
    principalVerification: auth.principalVerification,
    ...(profile.managerCustomerId === undefined ? {} : { managerCustomerId: profile.managerCustomerId }),
    customer,
    ...(dateRange === undefined ? {} : { dateRange }),
    requestIds: unique(results.flatMap((result) => result.requestIds)),
    queryDigests: unique(results.map((result) => result.queryDigest)),
  };
}

export class GuardService {
  readonly profile: GuardProfile;
  readonly auth: AuthMaterial;
  readonly client: GoogleAdsClient;

  constructor(profile: GuardProfile, auth: AuthMaterial, client?: GoogleAdsClient) {
    this.profile = profile;
    this.auth = auth;
    this.client = client ?? new GoogleAdsClient(profile, auth);
  }

  async execute(customerId: string, command: string, work: () => Promise<CommandEvidence & { results: QueryResult[]; customer: AccountIdentity }>): Promise<EvidenceEnvelope<unknown>> {
    const result = await work();
    return {
      schemaVersion: "1.0",
      generatedAt: new Date().toISOString(),
      command,
      readOnly: true,
      source: sourceMetadata(this.profile, this.auth, result.customer, result.results, result.dateRange),
      data: result.data,
      findings: result.findings ?? [],
      recommendations: result.recommendations ?? [],
      warnings: result.warnings ?? [],
    };
  }

  async rawQuery(customerId: string, gaql: string): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "query", async () => {
      const result = await this.client.query(customerId, gaql);
      return { customer: result.identity, results: [result], data: result.rows };
    });
  }

  async snapshot(customerId: string, start: string, end: string, segments: string[] = []): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "snapshot", async () => {
      const result = await this.client.query(customerId, campaignSnapshotQuery({ start, end, limit: this.profile.policy.maxRows, segments }));
      return { customer: result.identity, results: [result], data: result.rows, dateRange: { start, end } };
    });
  }

  async trackingAudit(customerId: string): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "audit tracking", async () => {
      const result = await this.client.query(customerId, trackingAuditQuery(this.profile.policy.maxRows));
      const analysis = analyzeTracking(result.rows);
      return { customer: result.identity, results: [result], data: result.rows, ...analysis };
    });
  }

  async structureAudit(customerId: string): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "audit structure", async () => {
      const collected: Record<string, unknown[]> = {};
      const results: QueryResult[] = [];
      let customer: AccountIdentity | undefined;
      for (const [name, query] of Object.entries(structureQueries(this.profile.policy.maxRows))) {
        const result = await this.client.query(customerId, query);
        collected[name] = result.rows;
        results.push(result);
        customer = result.identity;
      }
      if (!customer) throw new Error("Structure audit did not execute any query.");
      const analysis = analyzeStructure(collected);
      return { customer, results, data: collected, ...analysis };
    });
  }

  async negativeRecommendations(customerId: string, start: string, end: string): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "recommend negatives", async () => {
      const result = await this.client.query(customerId, searchTermsQuery({ start, end, limit: this.profile.policy.maxRows }));
      const analysis = analyzeSearchTerms(result.rows, this.profile.policy);
      return { customer: result.identity, results: [result], data: result.rows, dateRange: { start, end }, ...analysis };
    });
  }

  async budgetRecommendations(customerId: string, start: string, end: string): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "recommend budget", async () => {
      const result = await this.client.query(customerId, budgetEvidenceQuery({ start, end, limit: this.profile.policy.maxRows }));
      const analysis = recommendBudgets(result.rows, this.profile.policy);
      return { customer: result.identity, results: [result], data: result.rows, dateRange: { start, end }, ...analysis };
    });
  }

  async bidRecommendations(customerId: string, start: string, end: string): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "recommend bid", async () => {
      const result = await this.client.query(customerId, bidEvidenceQuery({ start, end, limit: this.profile.policy.maxRows }));
      const analysis = recommendBids(result.rows, this.profile.policy);
      return { customer: result.identity, results: [result], data: result.rows, dateRange: { start, end }, ...analysis };
    });
  }

  async health(customerId: string): Promise<EvidenceEnvelope<unknown>> {
    return this.execute(customerId, "health", async () => {
      const tracking = await this.client.query(customerId, trackingAuditQuery(this.profile.policy.maxRows));
      const collected: Record<string, unknown[]> = {};
      const results: QueryResult[] = [tracking];
      for (const [name, query] of Object.entries(structureQueries(this.profile.policy.maxRows))) {
        const result = await this.client.query(customerId, query);
        collected[name] = result.rows;
        results.push(result);
      }
      const trackingAnalysis = analyzeTracking(tracking.rows);
      const structureAnalysis = analyzeStructure(collected);
      const findings = [...trackingAnalysis.findings, ...structureAnalysis.findings];
      return {
        customer: tracking.identity,
        results,
        data: {
          health: healthScore(findings),
          inventory: collected,
          conversionActions: tracking.rows,
        },
        findings,
        recommendations: [...trackingAnalysis.recommendations, ...structureAnalysis.recommendations],
      };
    });
  }
}
