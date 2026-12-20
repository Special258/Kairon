export type Page = 'overview' | 'scorer' | 'whatif' | 'customers' | 'reviews' | 'model' | 'profile' | 'settings';

export interface CustomerProfile {
  customer_id?: string;
  company_name?: string;
  tenure_months: number;
  monthly_charges: number;
  contract_type: 'Month-to-Month' | 'One-Year' | 'Two-Year';
  payment_method: 'Electronic Check' | 'Credit Card' | 'Bank Transfer' | 'Manual Invoice';
  support_tickets_90d: number;
  feature_adoption_rate: number;
  late_payments_count: number;
  nps_score: number;
  has_tech_support: boolean;
  usage_trend_pct: number;
}

export interface FeatureImpact {
  feature_name: string;
  display_name: string;
  impact_score: number;
  impact_type: 'risk_increasing' | 'risk_reducing';
  current_value: string | number | boolean;
  benchmark_value: string | number;
  description: string;
}

export interface PrescriptiveAction {
  title: string;
  urgency: 'High' | 'Medium' | 'Low';
  category: 'Pricing' | 'Support' | 'Engagement' | 'Contract';
  description: string;
  estimated_risk_reduction_pct: number;
}

export interface PredictionResponse {
  churn_probability: number;
  risk_tier: 'Low' | 'Moderate' | 'High' | 'Critical';
  risk_color: string;
  predicted_churn: boolean;
  estimated_clv: number;
  revenue_at_risk: number;
  top_drivers: FeatureImpact[];
  retention_playbook: PrescriptiveAction[];
  model_version: string;
  model_name: string;
  shap_base_value_pct?: number;
}

export interface WhatIfSimulationRequest {
  baseline: CustomerProfile;
  simulated: CustomerProfile;
}

export interface WhatIfSimulationResponse {
  baseline_prediction: PredictionResponse;
  simulated_prediction: PredictionResponse;
  probability_delta: number;
  revenue_saved: number;
  key_interventions_identified: string[];
}

export interface ModelMetrics {
  model_name: string;
  version: string;
  roc_auc: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  confusion_matrix: {
    true_negatives: number;
    false_positives: number;
    false_negatives: number;
    true_positives: number;
  };
  roc_curve: Array<{ fpr: number; tpr: number }>;
  feature_importances: Array<{
    feature: string;
    display_name: string;
    importance: number;
    importance_pct: number;
  }>;
  total_training_samples: number;
  test_samples: number;
  pr_auc?: number;
  brier_score?: number;
  decision_threshold?: number;
  confidence_intervals_95?: Record<string, { mean: number; ci_low: number; ci_high: number }>;
  global_shap_importances?: Array<{
    feature: string;
    display_name: string;
    mean_abs_shap_pts: number;
    importance_pct: number;
  }>;
  shap_base_value_pct?: number;
}

export interface DatasetSummary {
  total_customers: number;
  overall_churn_rate: number;
  avg_mrr: number;
  total_mrr: number;
  churn_by_contract: Record<string, number>;
  churn_by_payment: Record<string, number>;
  tenure_distribution: Record<string, number>;
  sample_records: Array<Record<string, any>>;
}

export interface BatchItemResult {
  customer_id: string;
  company_name: string;
  churn_probability: number;
  risk_tier: 'Low' | 'Moderate' | 'High' | 'Critical';
  risk_color: string;
  monthly_charges: number;
  tenure_months?: number;
  contract_type: string;
  payment_method?: string;
  support_tickets_90d: number;
  feature_adoption_rate?: number;
  late_payments_count?: number;
  nps_score: number;
  has_tech_support?: boolean;
  usage_trend_pct?: number;
  estimated_clv?: number;
  revenue_at_risk: number;
  recoverable_arr?: number;
  projected_retained_12m?: number;
  recommended_action?: string;
  top_drivers?: string[];
  early_warning?: boolean;
  anomaly_score?: number;
  early_warning_reason?: string;
}

export interface BatchFutureForecast {
  total_arr: number;
  retained_arr_3m: number;
  retained_arr_6m: number;
  retained_arr_12m: number;
  projected_loss_12m: number;
  recoverable_arr_with_playbooks: number;
  projected_net_retention_pct: number;
  retained_arr_3m_low?: number;
  retained_arr_3m_high?: number;
  retained_arr_6m_low?: number;
  retained_arr_6m_high?: number;
  retained_arr_12m_low?: number;
  retained_arr_12m_high?: number;
}

export interface BatchFeatureDrift {
  feature: string;
  display_name: string;
  kind: 'numeric' | 'categorical';
  psi: number;
  status: 'Stable' | 'Moderate drift' | 'High drift';
  ks_statistic: number | null;
  ks_pvalue: number | null;
  batch_summary: string;
  out_of_training_range_count: number;
}

export interface BatchQualityDriftReport {
  verdict: 'safe_to_trust' | 'review_first';
  verdict_label: string;
  verdict_reason: string;
  reference_dataset: string;
  total_rows: number;
  missing_pct: number;
  duplicate_rows: number;
  duplicate_customer_ids: number;
  outlier_count: number;
  outlier_pct: number;
  defaulted_features: string[];
  max_psi: number;
  small_sample_warning: boolean;
  feature_drifts: BatchFeatureDrift[];
}

export interface BatchPredictResponse {
  total_records: number;
  avg_churn_probability: number;
  high_risk_count: number;
  total_revenue_at_risk: number;
  risk_distribution: {
    Low: number;
    Moderate: number;
    High: number;
    Critical: number;
  };
  future_forecast?: BatchFutureForecast;
  data_quality_and_drift?: BatchQualityDriftReport;
  predictions: BatchItemResult[];
}

export interface AIIntervention {
  id: string;
  title: string;
  category: 'Commercial' | 'Technical' | 'Executive' | 'Product';
  impact: string;
  description: string;
  suggested_changes?: Partial<CustomerProfile>;
}

export interface AIAssistantResolution {
  problem_title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  severity_color: string;
  diagnosis_summary: string;
  root_causes: string[];
  estimated_revenue_at_risk: number;
  recommended_interventions: AIIntervention[];
  executive_outreach_draft: {
    recipient: string;
    subject: string;
    body: string;
  };
  step_by_step_playbook: string[];
  suggested_whatif_baseline?: CustomerProfile;
  suggested_whatif_simulated?: CustomerProfile;
}

export interface AIAssistantRequest {
  problem_type?: string;
  custom_query?: string;
  profile?: CustomerProfile;
}

export interface ThresholdRoiRequest {
  customer_value_usd: number;
  retention_offer_cost_usd: number;
}

export interface ThresholdRoiCurvePoint {
  threshold: number;
  total_cost_usd: number;
  cost_per_account_usd: number;
  expected_savings_vs_050_usd: number;
  recall: number;
  precision: number;
  false_negatives: number;
  false_positives: number;
  true_positives: number;
}

export interface ThresholdRoiResponse {
  customer_value_usd: number;
  retention_offer_cost_usd: number;
  bayes_theoretical_threshold: number;
  optimal_threshold: number;
  min_total_cost_usd: number;
  cost_per_account_usd: number;
  naive_050_cost_usd: number;
  expected_savings_vs_050_usd: number;
  savings_pct_vs_050: number;
  recall_at_optimal: number;
  precision_at_optimal: number;
  true_positives_at_optimal: number;
  false_positives_at_optimal: number;
  false_negatives_at_optimal: number;
  evaluated_sample_count: number;
  cost_curve: ThresholdRoiCurvePoint[];
}

export interface SegmentFairnessSlice {
  segment: string;
  count: number;
  churn_events: number;
  observed_churn_rate_pct: number;
  mean_predicted_prob_pct: number;
  flagged_rate_pct: number;
  tpr_recall_pct: number | null;
  fpr_pct: number | null;
  brier_score: number;
  calibration_gap_pts: number;
}

export interface FairnessDimensionSummary {
  dimension_key: string;
  dimension_label: string;
  decision_threshold: number;
  max_tpr_gap_pts: number;
  max_fpr_gap_pts: number;
  max_calibration_gap_pts: number;
  calibration_verdict: string;
  slices: SegmentFairnessSlice[];
}

export interface ModelTransparencyResponse {
  model_name: string;
  version: string;
  data_source: {
    name: string;
    license: string;
    training_rows: number;
    held_out_test_rows: number;
    positive_class_rate_pct: number;
    verified_features: string[];
    unmapped_telemetry_excluded: string[];
  };
  metrics_with_ci: {
    roc_auc: number;
    pr_auc: number;
    brier_score: number;
    decision_threshold: number;
    confidence_intervals_95: Record<string, { mean: number; ci_low: number; ci_high: number }>;
    calibration_method: string;
    test_business_cost: Record<string, number>;
  };
  intended_use: string[];
  out_of_scope: string[];
  limitations: string[];
  fairness_notes: string;
  fairness_dimensions: FairnessDimensionSummary[];
}

export interface KSelectionSweepPoint {
  k: number;
  inertia: number;
  silhouette_score: number;
  selected: boolean;
}

export interface SegmentationPersona {
  cluster_id: number;
  persona_name: string;
  rfm_posture: string;
  risk_profile: string;
  playbook: string[];
  train_count: number;
  mean_tenure_months: number;
  mean_monthly_charges: number;
  mean_adoption_pct: number;
  long_term_contract_pct: number;
  observed_train_churn_pct: number;
  portfolio_count: number;
  portfolio_share_pct: number;
  portfolio_avg_churn_prob: number;
  portfolio_total_mrr: number;
  sample_companies: string[];
}

export interface PortfolioSegmentationResponse {
  chosen_k: number;
  selected_silhouette_score: number;
  selected_inertia: number;
  justification: string;
  features_used: string[];
  total_portfolio_accounts: number;
  k_selection_sweep: KSelectionSweepPoint[];
  personas: SegmentationPersona[];
}

export interface SurvivalCurveSegment {
  segment: string;
  count: number;
  events: number;
  survival_12m_pct: number;
  survival_12m_ci_low_pct: number;
  survival_12m_ci_high_pct: number;
  survival_24m_pct: number;
  median_survival_months: number | null;
  curve_points: Array<{
    month: number;
    survival_pct: number;
    ci_low_pct: number;
    ci_high_pct: number;
  }>;
}

export interface SurvivalCurvesResponse {
  estimator: string;
  reference_rows: number;
  segments: SurvivalCurveSegment[];
}

export interface PortfolioAnomaliesResponse {
  total_accounts: number;
  early_warning_count: number;
  flagged_accounts: Array<{
    customer_id: string;
    company_name: string;
    churn_probability: number;
    revenue_at_risk: number;
    anomaly_score: number;
    early_warning_reason: string;
  }>;
}

export interface RetentionCopilotResponse {
  answer: string;
  cited_accounts: Array<{
    customer_id: string;
    company_name: string;
    churn_probability: number;
    risk_tier: string;
    revenue_at_risk: number;
    recommended_action: string;
  }>;
  tools_executed: string[];
  draft_email?: {
    recipient: string;
    subject: string;
    body: string;
  } | null;
  grounded_data_only: boolean;
  refused: boolean;
}

