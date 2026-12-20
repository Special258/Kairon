-- =============================================================================
-- Kairon SQL Analytics Pack 01: Per-User Cohort Retention & ARR Risk Exposure
-- Target Engine: SQLite 3.40+ (WAL Mode, JSON1 built-in)
-- Notes: Parameterized (:owner_email) to preserve multi-tenant workspace isolation.
-- =============================================================================

WITH scoped_accounts AS (
    SELECT
        id,
        owner_email,
        customer_id,
        company_name,
        monthly_charges,
        ROUND(monthly_charges * 12.0, 2) AS annual_arr,
        churn_probability,
        risk_tier,
        revenue_at_risk,
        estimated_clv,
        COALESCE(json_extract(profile_json, '$.contract_type'), 'One-Year') AS contract_type,
        CAST(COALESCE(json_extract(profile_json, '$.tenure_months'), 12) AS INTEGER) AS tenure_months,
        CASE
            WHEN monthly_charges >= 2000 THEN 'Enterprise'
            WHEN monthly_charges >= 500 THEN 'Mid-Market'
            ELSE 'SMB'
        END AS segment,
        CASE
            WHEN CAST(COALESCE(json_extract(profile_json, '$.tenure_months'), 12) AS INTEGER) < 6 THEN '0-6m Ramp'
            WHEN CAST(COALESCE(json_extract(profile_json, '$.tenure_months'), 12) AS INTEGER) < 18 THEN '6-18m Growth'
            ELSE '18m+ Mature'
        END AS tenure_cohort
    FROM accounts
    WHERE lower(owner_email) = lower(:owner_email)
),
cohort_summary AS (
    SELECT
        segment,
        contract_type,
        tenure_cohort,
        COUNT(*) AS account_count,
        ROUND(SUM(annual_arr), 2) AS cohort_arr,
        ROUND(SUM(revenue_at_risk), 2) AS cohort_arr_at_risk,
        ROUND(AVG(churn_probability), 2) AS unweighted_avg_risk_pct,
        ROUND(
            SUM(churn_probability * monthly_charges) / NULLIF(SUM(monthly_charges), 0),
            2
        ) AS revenue_weighted_risk_pct
    FROM scoped_accounts
    GROUP BY segment, contract_type, tenure_cohort
)
SELECT
    segment,
    contract_type,
    tenure_cohort,
    account_count,
    cohort_arr,
    cohort_arr_at_risk,
    unweighted_avg_risk_pct,
    revenue_weighted_risk_pct,
    ROUND(
        100.0 * cohort_arr_at_risk / NULLIF(SUM(cohort_arr_at_risk) OVER (), 0),
        1
    ) AS pct_share_of_total_risk,
    RANK() OVER (
        ORDER BY cohort_arr_at_risk DESC
    ) AS risk_exposure_rank
FROM cohort_summary
ORDER BY cohort_arr_at_risk DESC;
