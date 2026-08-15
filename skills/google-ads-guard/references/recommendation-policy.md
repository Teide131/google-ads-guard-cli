# Recommendation policy

## Evidence gates

Use profile thresholds exactly. Do not lower them merely to produce a recommendation.

- Negative-keyword candidate: minimum clicks reached, zero returned conversions, and waste-cost threshold reached.
- Budget increase candidate: minimum clicks and conversions reached, configured target ROAS exists, observed ROAS is at least 20% above target, and budget-lost impression share is at least 20%.
- Budget decrease candidate: minimum evidence reached, configured target ROAS exists, observed ROAS is below 70% of target, and waste-cost threshold is reached.
- Bid review candidate: minimum evidence reached, configured target CPA exists, and observed cost per conversion is more than 30% above target.

These are screening gates, not causal proof.

## Required missing-fact checks

Before treating a candidate as actionable, check the applicable facts:

- conversion lag, deduplication, enhanced/offline conversions, and lead quality;
- attribution window and primary versus secondary conversion status;
- brand, experiment, learning, or portfolio strategy role;
- profit margin, cash constraint, pacing, and marginal return;
- semantic relevance and the scope/match type of any proposed negative;
- shared budgets, shared negatives, account-level exclusions, and manager-level context.

If the evidence cannot establish one of these facts, label it `unknown`; do not infer it from spend or conversion totals.

## Health score

The health score covers returned tracking and structural findings only. It is not a performance, profitability, policy-compliance, or optimization score. Missing data can make the score less complete, never more certain.
