import { validateDateRange, validateLimit, validateSegment } from "../validation.js";

export interface DateRecipeOptions {
  start: string;
  end: string;
  limit: number;
}

export function identityQuery(): string {
  return "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager, customer.test_account, customer.status FROM customer LIMIT 1";
}

export function campaignSnapshotQuery(options: DateRecipeOptions & { segments?: string[] }): string {
  const { start, end } = validateDateRange(options.start, options.end);
  const limit = validateLimit(options.limit);
  const segments = (options.segments ?? []).map(validateSegment);
  const extraSegments = segments.length === 0 ? "" : `, ${segments.map((segment) => `segments.${segment}`).join(", ")}`;
  return `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.bidding_strategy_type, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value, metrics.ctr, metrics.average_cpc, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share${extraSegments} FROM campaign WHERE segments.date BETWEEN '${start}' AND '${end}' AND campaign.status != 'REMOVED' ORDER BY segments.date, campaign.id LIMIT ${limit}`;
}

export function trackingAuditQuery(limit: number): string {
  return `SELECT conversion_action.id, conversion_action.name, conversion_action.status, conversion_action.type, conversion_action.category, conversion_action.primary_for_goal, conversion_action.counting_type, conversion_action.include_in_conversions_metric, conversion_action.click_through_lookback_window_days, conversion_action.view_through_lookback_window_days FROM conversion_action ORDER BY conversion_action.id LIMIT ${validateLimit(limit)}`;
}

export function structureQueries(limit: number): Record<string, string> {
  const bounded = validateLimit(limit);
  return {
    campaigns: `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.bidding_strategy_type FROM campaign WHERE campaign.status != 'REMOVED' ORDER BY campaign.id LIMIT ${bounded}`,
    adGroups: `SELECT campaign.id, ad_group.id, ad_group.name, ad_group.status, ad_group.type FROM ad_group WHERE campaign.status != 'REMOVED' AND ad_group.status != 'REMOVED' ORDER BY campaign.id, ad_group.id LIMIT ${bounded}`,
    ads: `SELECT campaign.id, ad_group.id, ad_group_ad.ad.id, ad_group_ad.status, ad_group_ad.ad.type, ad_group_ad.policy_summary.approval_status FROM ad_group_ad WHERE campaign.status != 'REMOVED' AND ad_group.status != 'REMOVED' AND ad_group_ad.status != 'REMOVED' ORDER BY ad_group.id, ad_group_ad.ad.id LIMIT ${bounded}`,
    keywords: `SELECT campaign.id, ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.status, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.quality_info.quality_score FROM keyword_view WHERE campaign.status != 'REMOVED' AND ad_group.status != 'REMOVED' AND ad_group_criterion.status != 'REMOVED' ORDER BY ad_group.id, ad_group_criterion.criterion_id LIMIT ${bounded}`,
    negatives: `SELECT campaign.id, campaign_criterion.criterion_id, campaign_criterion.negative, campaign_criterion.keyword.text, campaign_criterion.keyword.match_type FROM campaign_criterion WHERE campaign_criterion.type = 'KEYWORD' AND campaign_criterion.negative = TRUE LIMIT ${bounded}`,
  };
}

export function searchTermsQuery(options: DateRecipeOptions): string {
  const { start, end } = validateDateRange(options.start, options.end);
  const limit = validateLimit(options.limit);
  return `SELECT campaign.id, campaign.name, ad_group.id, ad_group.name, search_term_view.search_term, search_term_view.status, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM search_term_view WHERE segments.date BETWEEN '${start}' AND '${end}' AND campaign.status != 'REMOVED' ORDER BY metrics.cost_micros DESC LIMIT ${limit}`;
}

export function budgetEvidenceQuery(options: DateRecipeOptions): string {
  const { start, end } = validateDateRange(options.start, options.end);
  const limit = validateLimit(options.limit);
  return `SELECT campaign.id, campaign.name, campaign.status, campaign.bidding_strategy_type, campaign_budget.id, campaign_budget.amount_micros, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value, metrics.search_budget_lost_impression_share FROM campaign WHERE segments.date BETWEEN '${start}' AND '${end}' AND campaign.status = 'ENABLED' ORDER BY metrics.cost_micros DESC LIMIT ${limit}`;
}

export function bidEvidenceQuery(options: DateRecipeOptions): string {
  const { start, end } = validateDateRange(options.start, options.end);
  const limit = validateLimit(options.limit);
  return `SELECT campaign.id, campaign.name, campaign.status, campaign.bidding_strategy_type, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value, metrics.average_cpc, metrics.cost_per_conversion FROM campaign WHERE segments.date BETWEEN '${start}' AND '${end}' AND campaign.status = 'ENABLED' ORDER BY metrics.cost_micros DESC LIMIT ${limit}`;
}
