import type { RecommendationPolicy } from "../config/profile.js";
import type { Finding, Recommendation, Severity } from "./types.js";

type Row = Record<string, unknown>;

function objectAt(row: unknown, key: string): Row {
  if (typeof row !== "object" || row === null) return {};
  const value = (row as Row)[key];
  return typeof value === "object" && value !== null ? value as Row : {};
}

function stringAt(row: Row, key: string): string {
  const value = row[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function numberAt(row: Row, key: string): number {
  const value = row[key];
  const number = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

export function analyzeTracking(rows: unknown[]): { findings: Finding[]; recommendations: Recommendation[] } {
  const actions = rows.map((row) => objectAt(row, "conversionAction"));
  const enabled = actions.filter((action) => stringAt(action, "status") === "ENABLED");
  const primary = enabled.filter((action) => action.primaryForGoal === true || action.includeInConversionsMetric === true);
  const findings: Finding[] = [];
  const recommendations: Recommendation[] = [];
  if (primary.length === 0) {
    findings.push({
      id: "tracking.no-enabled-primary",
      verdict: "confirmed",
      severity: "critical",
      title: "No enabled primary conversion action was returned",
      evidence: { totalActions: actions.length, enabledActions: enabled.length, primaryActions: 0 },
      consequence: "Automated bidding and ROI recommendations cannot be trusted without a primary conversion signal.",
    });
    recommendations.push({
      id: "tracking.fix-primary",
      action: "Review conversion setup and designate an appropriate primary business outcome.",
      direction: "fix",
      confidence: "high",
      evidence: { enabledPrimaryActions: 0 },
      rationale: "The API evidence contains no enabled primary conversion action.",
      missingFacts: ["The business event that should be the primary optimization goal"],
      requiresApproval: true,
    });
  } else {
    findings.push({
      id: "tracking.enabled-primary-present",
      verdict: "confirmed",
      severity: "info",
      title: "Enabled primary conversion actions are present",
      evidence: { enabledPrimaryActions: primary.length, names: primary.map((action) => stringAt(action, "name")) },
      consequence: "Primary conversion configuration exists; value quality and deduplication still require separate verification.",
    });
  }
  return { findings, recommendations };
}

export function analyzeSearchTerms(rows: unknown[], policy: RecommendationPolicy): { findings: Finding[]; recommendations: Recommendation[] } {
  const recommendations: Recommendation[] = [];
  for (const row of rows) {
    const metrics = objectAt(row, "metrics");
    const searchTerm = objectAt(row, "searchTermView");
    const campaign = objectAt(row, "campaign");
    const adGroup = objectAt(row, "adGroup");
    const clicks = numberAt(metrics, "clicks");
    const conversions = numberAt(metrics, "conversions");
    const costMicros = numberAt(metrics, "costMicros");
    if (clicks >= policy.minimumClicks && conversions === 0 && costMicros >= policy.wasteCostMicros) {
      recommendations.push({
        id: `negative.${stringAt(campaign, "id")}.${stringAt(adGroup, "id")}.${recommendations.length + 1}`,
        action: `Review search term "${stringAt(searchTerm, "searchTerm")}" as a negative-keyword candidate.`,
        direction: "add-negative-review",
        confidence: "medium",
        evidence: {
          campaignId: stringAt(campaign, "id"),
          adGroupId: stringAt(adGroup, "id"),
          clicks,
          conversions,
          costMicros,
          thresholdClicks: policy.minimumClicks,
          thresholdCostMicros: policy.wasteCostMicros,
        },
        rationale: "The term crossed both the no-conversion click threshold and the waste-cost threshold.",
        missingFacts: ["Semantic relevance to the offer", "Assisted or offline conversion evidence", "Required negative match type"],
        requiresApproval: true,
      });
    }
  }
  const findings: Finding[] = [{
    id: "search-terms.screened",
    verdict: "confirmed",
    severity: recommendations.length > 0 ? "medium" : "info",
    title: "Search terms were screened against explicit waste thresholds",
    evidence: { rows: rows.length, candidates: recommendations.length },
    consequence: recommendations.length > 0
      ? "Candidate terms require semantic review before any negative is added."
      : "No term crossed both configured thresholds in the supplied evidence.",
  }];
  return { findings, recommendations };
}

function campaignEvidence(row: unknown): { campaign: Row; metrics: Row; budget: Row } {
  return { campaign: objectAt(row, "campaign"), metrics: objectAt(row, "metrics"), budget: objectAt(row, "campaignBudget") };
}

export function recommendBudgets(rows: unknown[], policy: RecommendationPolicy): { findings: Finding[]; recommendations: Recommendation[] } {
  const recommendations: Recommendation[] = [];
  for (const row of rows) {
    const { campaign, metrics, budget } = campaignEvidence(row);
    const clicks = numberAt(metrics, "clicks");
    const conversions = numberAt(metrics, "conversions");
    const costMicros = numberAt(metrics, "costMicros");
    const value = numberAt(metrics, "conversionsValue");
    const lostBudgetShare = numberAt(metrics, "searchBudgetLostImpressionShare");
    const roas = costMicros > 0 ? value / (costMicros / 1_000_000) : 0;
    const sufficient = clicks >= policy.minimumClicks && conversions >= policy.minimumConversions;
    if (!sufficient || policy.targetRoas === undefined) continue;
    if (roas >= policy.targetRoas * 1.2 && lostBudgetShare >= 0.2) {
      recommendations.push({
        id: `budget.increase.${stringAt(campaign, "id")}`,
        action: `Review a budget increase capped at ${policy.maximumBudgetChangePercent}% for campaign ${stringAt(campaign, "name")}.`,
        direction: "increase",
        confidence: "medium",
        evidence: { campaignId: stringAt(campaign, "id"), budgetMicros: numberAt(budget, "amountMicros"), clicks, conversions, costMicros, conversionValue: value, roas, targetRoas: policy.targetRoas, lostBudgetShare },
        rationale: "Observed ROAS is at least 20% above target and budget-lost impression share is at least 20%.",
        missingFacts: ["Marginal ROAS after scaling", "Budget pacing and cash constraint", "Conversion lag and offline adjustments"],
        requiresApproval: true,
      });
    } else if (roas < policy.targetRoas * 0.7 && costMicros >= policy.wasteCostMicros) {
      recommendations.push({
        id: `budget.decrease.${stringAt(campaign, "id")}`,
        action: `Review a budget decrease capped at ${policy.maximumBudgetChangePercent}% or a pause investigation for campaign ${stringAt(campaign, "name")}.`,
        direction: "decrease",
        confidence: "medium",
        evidence: { campaignId: stringAt(campaign, "id"), clicks, conversions, costMicros, conversionValue: value, roas, targetRoas: policy.targetRoas },
        rationale: "Observed ROAS is below 70% of target after crossing minimum evidence and cost thresholds.",
        missingFacts: ["Conversion lag", "Lead quality and offline revenue", "Brand or experimentation role"],
        requiresApproval: true,
      });
    }
  }
  return {
    findings: [{
      id: "budget.evidence-screened",
      verdict: "confirmed",
      severity: recommendations.length > 0 ? "medium" : "info",
      title: "Campaign budgets were screened against evidence and target thresholds",
      evidence: { rows: rows.length, recommendations: recommendations.length, targetRoasConfigured: policy.targetRoas !== undefined },
      consequence: policy.targetRoas === undefined ? "No directional budget recommendation can be made without target ROAS." : "Recommendations remain proposals and require approval.",
      ...(policy.targetRoas === undefined ? { nextVerification: "Configure a verified business target ROAS in the local profile." } : {}),
    }],
    recommendations,
  };
}

export function recommendBids(rows: unknown[], policy: RecommendationPolicy): { findings: Finding[]; recommendations: Recommendation[] } {
  const recommendations: Recommendation[] = [];
  for (const row of rows) {
    const campaign = objectAt(row, "campaign");
    const metrics = objectAt(row, "metrics");
    const conversions = numberAt(metrics, "conversions");
    const clicks = numberAt(metrics, "clicks");
    const costPerConversion = numberAt(metrics, "costPerConversion");
    if (policy.targetCpaMicros === undefined || clicks < policy.minimumClicks || conversions < policy.minimumConversions) continue;
    const ratio = costPerConversion / policy.targetCpaMicros;
    if (ratio > 1.3) {
      recommendations.push({
        id: `bid.review.${stringAt(campaign, "id")}`,
        action: `Review bidding constraints and traffic quality for campaign ${stringAt(campaign, "name")}; do not change bids automatically.`,
        direction: "decrease",
        confidence: "medium",
        evidence: { campaignId: stringAt(campaign, "id"), biddingStrategyType: stringAt(campaign, "biddingStrategyType"), clicks, conversions, costPerConversionMicros: costPerConversion, targetCpaMicros: policy.targetCpaMicros, ratio },
        rationale: "Cost per conversion is more than 30% above the configured target after the minimum evidence threshold.",
        missingFacts: ["Conversion quality", "Learning status", "Portfolio strategy constraints", "Conversion lag"],
        requiresApproval: true,
      });
    }
  }
  return {
    findings: [{
      id: "bid.evidence-screened",
      verdict: "confirmed",
      severity: recommendations.length > 0 ? "medium" : "info",
      title: "Bid evidence was screened without generating mutations",
      evidence: { rows: rows.length, recommendations: recommendations.length, targetCpaConfigured: policy.targetCpaMicros !== undefined },
      consequence: policy.targetCpaMicros === undefined ? "No target-CPA comparison is available." : "Any change still requires learning-state and conversion-quality review.",
    }],
    recommendations,
  };
}

export function analyzeStructure(data: Record<string, unknown[]>): { findings: Finding[]; recommendations: Recommendation[] } {
  const campaigns = data.campaigns ?? [];
  const adGroups = data.adGroups ?? [];
  const ads = data.ads ?? [];
  const keywords = data.keywords ?? [];
  const negatives = data.negatives ?? [];
  const enabledCampaigns = campaigns.map((row) => objectAt(row, "campaign")).filter((campaign) => stringAt(campaign, "status") === "ENABLED");
  const enabledAdGroups = adGroups.filter((row) => stringAt(objectAt(row, "adGroup"), "status") === "ENABLED");
  const enabledAds = ads.filter((row) => stringAt(objectAt(row, "adGroupAd"), "status") === "ENABLED");
  const broadKeywords = keywords.filter((row) => stringAt(objectAt(objectAt(row, "adGroupCriterion"), "keyword"), "matchType") === "BROAD");
  const findings: Finding[] = [];
  for (const campaign of enabledCampaigns) {
    const campaignId = stringAt(campaign, "id");
    const groups = enabledAdGroups.filter((row) => stringAt(objectAt(row, "campaign"), "id") === campaignId);
    if (groups.length === 0) findings.push({
      id: `structure.no-adgroups.${campaignId}`,
      verdict: "confirmed",
      severity: "high",
      title: "Enabled campaign has no enabled ad groups",
      evidence: { campaignId, campaignName: stringAt(campaign, "name") },
      consequence: "The campaign cannot serve eligible ads through an enabled ad group.",
    });
  }
  findings.push({
    id: "structure.inventory",
    verdict: "confirmed",
    severity: "info",
    title: "Account structure inventory completed",
    evidence: { enabledCampaigns: enabledCampaigns.length, enabledAdGroups: enabledAdGroups.length, enabledAds: enabledAds.length, keywords: keywords.length, broadKeywords: broadKeywords.length, campaignNegatives: negatives.length },
    consequence: broadKeywords.length > 0 && negatives.length === 0 ? "Broad-match keywords exist without returned campaign-level negatives; shared and ad-group negatives still require verification." : "Inventory is available for targeted follow-up.",
  });
  return { findings, recommendations: [] };
}

export function healthScore(findings: Finding[]): { score: number; grade: "healthy" | "watch" | "at-risk" | "blocked" } {
  const weights: Record<Severity, number> = { critical: 40, high: 20, medium: 10, low: 3, info: 0 };
  const score = Math.max(0, 100 - findings.reduce((sum, finding) => sum + weights[finding.severity], 0));
  const grade = score >= 85 ? "healthy" : score >= 70 ? "watch" : score >= 40 ? "at-risk" : "blocked";
  return { score, grade };
}
