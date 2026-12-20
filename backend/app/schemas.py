from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class CustomerProfile(BaseModel):
    customer_id: Optional[str] = Field(default="CUST-8821")
    company_name: Optional[str] = Field(default="Acme Corp")
    tenure_months: int = Field(default=12, ge=0, le=360, description="Customer tenure in months")
    monthly_charges: float = Field(default=150.0, ge=0.0, le=1000000.0, description="Monthly recurring revenue in USD")
    contract_type: str = Field(default="Month-to-Month", description="Month-to-Month, One-Year, Two-Year")
    payment_method: str = Field(default="Electronic Check", description="Electronic Check, Credit Card, Bank Transfer, Manual Invoice")
    support_tickets_90d: int = Field(default=4, ge=0, le=500, description="Support tickets logged in past 90 days")
    feature_adoption_rate: float = Field(default=45.0, ge=0.0, le=100.0, description="Feature adoption percentage")
    late_payments_count: int = Field(default=1, ge=0, le=36, description="Number of late invoices")
    nps_score: int = Field(default=6, ge=0, le=10, description="Net Promoter Score (0-10)")
    has_tech_support: bool = Field(default=False, description="Has dedicated technical support tier")
    usage_trend_pct: float = Field(default=-15.0, ge=-100.0, le=500.0, description="Usage growth or dip percentage over 90 days")

class FeatureImpact(BaseModel):
    feature_name: str
    display_name: str
    impact_score: float # positive increases churn risk, negative decreases churn risk
    impact_type: str # "risk_increasing" or "risk_reducing"
    current_value: Any
    benchmark_value: Any
    description: str

class PrescriptiveAction(BaseModel):
    title: str
    urgency: str # "High", "Medium", "Low"
    category: str # "Pricing", "Support", "Engagement", "Contract"
    description: str
    estimated_risk_reduction_pct: float

class PredictionResponse(BaseModel):
    churn_probability: float # e.g. 74.2
    risk_tier: str # "Low", "Moderate", "High", "Critical"
    risk_color: str # hex color
    predicted_churn: bool
    estimated_clv: float
    revenue_at_risk: float
    top_drivers: List[FeatureImpact]
    retention_playbook: List[PrescriptiveAction]
    model_version: str
    model_name: str
    shap_base_value_pct: Optional[float] = None

class WhatIfSimulationRequest(BaseModel):
    baseline: CustomerProfile
    simulated: CustomerProfile

class WhatIfSimulationResponse(BaseModel):
    baseline_prediction: PredictionResponse
    simulated_prediction: PredictionResponse
    probability_delta: float # e.g. -24.5
    revenue_saved: float
    key_interventions_identified: List[str]

class ModelMetrics(BaseModel):
    model_name: str
    version: str = "1.0.0"
    roc_auc: float
    accuracy: float
    precision: float
    recall: float
    f1_score: float
    confusion_matrix: Dict[str, int]
    roc_curve: List[Dict[str, float]]
    feature_importances: List[Dict[str, Any]]
    total_training_samples: int
    test_samples: int
    # Additive Phase 3 rigorous modeling diagnostics (optional for backward compatibility)
    pipeline_mode: Optional[str] = None
    pr_auc: Optional[float] = None
    brier_score: Optional[float] = None
    decision_threshold: Optional[float] = None
    cost_matrix: Optional[Dict[str, float]] = None
    test_business_cost: Optional[Dict[str, Any]] = None
    confidence_intervals_95: Optional[Dict[str, Dict[str, float]]] = None
    calibration_summary: Optional[Dict[str, Any]] = None
    class_weight_vs_smote: Optional[List[Dict[str, Any]]] = None
    all_model_evaluations: Optional[Dict[str, Any]] = None
    training_dataset: Optional[str] = None
    generated_figures: Optional[List[str]] = None
    global_shap_importances: Optional[List[Dict[str, Any]]] = None
    shap_base_value_pct: Optional[float] = None


class ThresholdRoiRequest(BaseModel):
    customer_value_usd: float = Field(default=1200.0, gt=0.0, le=1000000.0)
    retention_offer_cost_usd: float = Field(default=150.0, gt=0.0, le=500000.0)


class ThresholdRoiCurvePoint(BaseModel):
    threshold: float
    total_cost_usd: float
    cost_per_account_usd: float
    expected_savings_vs_050_usd: float
    recall: float
    precision: float
    false_negatives: int
    false_positives: int
    true_positives: int


class ThresholdRoiResponse(BaseModel):
    customer_value_usd: float
    retention_offer_cost_usd: float
    bayes_theoretical_threshold: float
    optimal_threshold: float
    min_total_cost_usd: float
    cost_per_account_usd: float
    naive_050_cost_usd: float
    expected_savings_vs_050_usd: float
    savings_pct_vs_050: float
    recall_at_optimal: float
    precision_at_optimal: float
    true_positives_at_optimal: int
    false_positives_at_optimal: int
    false_negatives_at_optimal: int
    evaluated_sample_count: int
    cost_curve: List[ThresholdRoiCurvePoint]


class SegmentFairnessSlice(BaseModel):
    segment: str
    count: int
    churn_events: int
    observed_churn_rate_pct: float
    mean_predicted_prob_pct: float
    flagged_rate_pct: float
    tpr_recall_pct: Optional[float] = None
    fpr_pct: Optional[float] = None
    brier_score: float
    calibration_gap_pts: float


class FairnessDimensionSummary(BaseModel):
    dimension_key: str
    dimension_label: str
    decision_threshold: float
    max_tpr_gap_pts: float
    max_fpr_gap_pts: float
    max_calibration_gap_pts: float
    calibration_verdict: str
    slices: List[SegmentFairnessSlice]


class ModelTransparencyResponse(BaseModel):
    model_name: str
    version: str
    data_source: Dict[str, Any]
    metrics_with_ci: Dict[str, Any]
    intended_use: List[str]
    out_of_scope: List[str]
    limitations: List[str]
    fairness_notes: str
    fairness_dimensions: List[FairnessDimensionSummary]


class KSelectionSweepPoint(BaseModel):
    k: int
    inertia: float
    silhouette_score: float
    selected: bool


class SegmentationPersona(BaseModel):
    cluster_id: int
    persona_name: str
    rfm_posture: str
    risk_profile: str
    playbook: List[str]
    train_count: int
    mean_tenure_months: float
    mean_monthly_charges: float
    mean_adoption_pct: float
    long_term_contract_pct: float
    observed_train_churn_pct: float
    portfolio_count: int
    portfolio_share_pct: float
    portfolio_avg_churn_prob: float
    portfolio_total_mrr: float
    sample_companies: List[str]


class PortfolioSegmentationResponse(BaseModel):
    chosen_k: int
    selected_silhouette_score: float
    selected_inertia: float
    justification: str
    features_used: List[str]
    total_portfolio_accounts: int
    k_selection_sweep: List[KSelectionSweepPoint]
    personas: List[SegmentationPersona]


class RetentionCopilotRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=1200)


class RetentionCopilotResponse(BaseModel):
    answer: str
    cited_accounts: List[Dict[str, Any]]
    tools_executed: List[str]
    draft_email: Optional[Dict[str, str]] = None
    grounded_data_only: bool = True
    refused: bool = False

class DatasetSummary(BaseModel):
    total_customers: int
    overall_churn_rate: float
    avg_mrr: float
    total_mrr: float
    churn_by_contract: Dict[str, float]
    churn_by_payment: Dict[str, float]
    tenure_distribution: Dict[str, int]
    sample_records: List[Dict[str, Any]]
