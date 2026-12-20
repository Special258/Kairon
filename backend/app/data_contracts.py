"""Pydantic v2 schema validation contracts for Kairon training datasets and batch CSV inputs."""

from typing import Any, List, Literal, Optional, Tuple, Type

import pandas as pd
from pydantic import BaseModel, ConfigDict, Field, field_validator

ContractTypeLiteral = Literal["Month-to-Month", "One-Year", "Two-Year"]
PaymentMethodLiteral = Literal["Electronic Check", "Credit Card", "Bank Transfer", "Manual Invoice"]


class RawTelcoRow(BaseModel):
    """Schema contract for a single raw row from IBM Telco Customer Churn CSV."""

    model_config = ConfigDict(extra="ignore")

    customerID: str = Field(min_length=1)
    gender: Literal["Female", "Male"]
    SeniorCitizen: Literal[0, 1]
    Partner: Literal["Yes", "No"]
    Dependents: Literal["Yes", "No"]
    tenure: int = Field(ge=0, le=120)
    PhoneService: Literal["Yes", "No"]
    MultipleLines: Literal["Yes", "No", "No phone service"]
    InternetService: Literal["DSL", "Fiber optic", "No"]
    OnlineSecurity: Literal["Yes", "No", "No internet service"]
    OnlineBackup: Literal["Yes", "No", "No internet service"]
    DeviceProtection: Literal["Yes", "No", "No internet service"]
    TechSupport: Literal["Yes", "No", "No internet service"]
    StreamingTV: Literal["Yes", "No", "No internet service"]
    StreamingMovies: Literal["Yes", "No", "No internet service"]
    Contract: Literal["Month-to-month", "One year", "Two year"]
    PaperlessBilling: Literal["Yes", "No"]
    PaymentMethod: Literal[
        "Electronic check",
        "Mailed check",
        "Bank transfer (automatic)",
        "Credit card (automatic)",
    ]
    MonthlyCharges: float = Field(ge=0.0, le=10000.0)
    TotalCharges: Optional[float] = Field(default=None, ge=0.0)
    Churn: Literal["Yes", "No"]

    @field_validator("TotalCharges", mode="before")
    @classmethod
    def _coerce_blank_total_charges(cls, v: Any) -> Optional[float]:
        if v is None:
            return None
        if isinstance(v, float) and pd.isna(v):
            return None
        s = str(v).strip()
        if s == "":
            return None
        return float(s)


class CanonicalTrainingRow(BaseModel):
    """Schema contract for Kairon mapped training records stored in /ml/data/processed/."""

    model_config = ConfigDict(extra="ignore")

    customer_id: str = Field(min_length=1)
    company_name: str = Field(min_length=1)
    tenure_months: int = Field(ge=0, le=360)
    monthly_charges: float = Field(ge=0.0, le=1000000.0)
    contract_type: ContractTypeLiteral
    payment_method: PaymentMethodLiteral
    has_tech_support: bool
    feature_adoption_rate: float = Field(ge=0.0, le=100.0)
    support_tickets_90d: Optional[int] = Field(default=None, ge=0, le=500)
    late_payments_count: Optional[int] = Field(default=None, ge=0, le=36)
    usage_trend_pct: Optional[float] = Field(default=None, ge=-100.0, le=500.0)
    nps_score: Optional[int] = Field(default=None, ge=0, le=10)
    total_charges: Optional[float] = Field(default=None, ge=0.0)
    churn: Literal[0, 1]

    @field_validator(
        "support_tickets_90d",
        "late_payments_count",
        "usage_trend_pct",
        "nps_score",
        "total_charges",
        mode="before",
    )
    @classmethod
    def _nan_to_none(cls, v: Any) -> Any:
        if v is None:
            return None
        if isinstance(v, float) and pd.isna(v):
            return None
        s = str(v).strip()
        if s == "" or s.lower() == "nan":
            return None
        return v


class BatchScoredInputRow(BaseModel):
    """Schema contract applied to normalized business CSV rows prior to batch ML inference."""

    model_config = ConfigDict(extra="ignore")

    customer_id: str = Field(min_length=1, max_length=120)
    company_name: str = Field(min_length=1, max_length=200)
    tenure_months: int = Field(ge=0, le=360)
    monthly_charges: float = Field(ge=0.0, le=1000000.0)
    contract_type: ContractTypeLiteral
    payment_method: PaymentMethodLiteral
    has_tech_support: bool
    feature_adoption_rate: float = Field(ge=0.0, le=100.0)
    support_tickets_90d: int = Field(ge=0, le=500)
    late_payments_count: int = Field(ge=0, le=36)
    usage_trend_pct: float = Field(ge=-100.0, le=500.0)
    nps_score: int = Field(ge=0, le=10)


def validate_dataframe_with_model(
    df: pd.DataFrame,
    model_cls: Type[BaseModel],
    max_rows: Optional[int] = None,
) -> Tuple[int, List[str]]:
    """Validates DataFrame rows row-by-row against a Pydantic v2 contract."""
    if df.empty:
        return 0, ["Input dataset contains 0 rows."]

    subset = df.head(max_rows) if max_rows is not None else df
    errors: List[str] = []
    validated = 0

    for idx, row in enumerate(subset.to_dict(orient="records")):
        try:
            model_cls.model_validate(row)
            validated += 1
        except Exception as exc:
            errors.append(f"Row {idx + 1}: {exc}")
            if len(errors) >= 10:
                break

    return validated, errors
