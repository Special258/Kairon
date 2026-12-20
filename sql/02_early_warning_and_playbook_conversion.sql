-- =============================================================================
-- Kairon SQL Analytics Pack 02: Early-Warning Signals & Playbook Triage
-- Target Engine: SQLite 3.40+ (WAL Mode, JSON1 built-in)
-- Purpose: Joins active tenant accounts, retention_workflows state, and
--          prediction_history to surface unaddressed high-risk accounts.
-- =============================================================================

WITH latest_history AS (
    SELECT
        customer_id,
        churn_probability,
        created_at,
        ROW_NUMBER() OVER (
            PARTITION BY customer_id
            ORDER BY created_at DESC
        ) AS rn,
        LAG(churn_probability) OVER (
            PARTITION BY customer_id
            ORDER BY created_at ASC
        ) AS prev_churn_probability
    FROM prediction_history
),
account_telemetry AS (
    SELECT
        a.id AS account_id,
        a.owner_email,
        a.customer_id,
        a.company_name,
        a.risk_tier,
        a.churn_probability,
        a.revenue_at_risk,
        CAST(COALESCE(json_extract(a.profile_json, '$.usage_trend_pct'), 0.0) AS REAL) AS usage_trend_pct,
        CAST(COALESCE(json_extract(a.profile_json, '$.support_tickets_90d'), 0) AS INTEGER) AS support_tickets_90d,
        CAST(COALESCE(json_extract(a.profile_json, '$.late_payments_count'), 0) AS INTEGER) AS late_payments_count,
        COALESCE(w.status, 'Suggested') AS workflow_status,
        COALESCE(w.owner, 'Unassigned') AS workflow_owner,
        COALESCE(w.action_title, 'Executive retention check-in') AS action_title,
        COALESCE(w.outcome, '') AS workflow_outcome,
        lh.prev_churn_probability,
        ROUND(a.churn_probability - COALESCE(lh.prev_churn_probability, a.churn_probability), 1) AS risk_delta_pts
    FROM accounts a
    LEFT JOIN retention_workflows w
        ON w.account_id = a.id
    LEFT JOIN latest_history lh
        ON lh.customer_id = a.customer_id AND lh.rn = 1
    WHERE lower(a.owner_email) = lower(:owner_email)
)
SELECT
    account_id,
    customer_id,
    company_name,
    risk_tier,
    churn_probability,
    revenue_at_risk,
    usage_trend_pct,
    support_tickets_90d,
    late_payments_count,
    workflow_status,
    workflow_owner,
    action_title,
    workflow_outcome,
    risk_delta_pts,
    CASE
        WHEN usage_trend_pct <= -20.0 OR support_tickets_90d >= 4 OR late_payments_count >= 2 THEN 1
        ELSE 0
    END AS behavioral_early_warning_flag
FROM account_telemetry
WHERE risk_tier IN ('Critical', 'High')
   OR usage_trend_pct <= -20.0
   OR support_tickets_90d >= 4
ORDER BY behavioral_early_warning_flag DESC, revenue_at_risk DESC;
