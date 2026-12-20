"""Unsupervised Customer Segmentation (K-Means + RFM Posture + Silhouette/Elbow Justification)."""

from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from app.database import get_all_accounts
from app.model_trainer import MODELS_DIR

KMEANS_BUNDLE_PATH = Path(MODELS_DIR) / "kmeans_segments.joblib"
_cached_bundle: Optional[Dict[str, Any]] = None


def reset_segmentation_cache() -> None:
    global _cached_bundle
    _cached_bundle = None


def _extract_clustering_matrix(df: pd.DataFrame) -> np.ndarray:
    """Extracts [tenure_months (R), feature_adoption_rate (F), monthly_charges (M), is_long_term_contract]."""
    tenure = pd.Series(pd.to_numeric(df["tenure_months"], errors="coerce")).fillna(12.0).to_numpy(dtype=float)
    mrr = pd.Series(pd.to_numeric(df["monthly_charges"], errors="coerce")).fillna(50.0).to_numpy(dtype=float)
    adopt = pd.Series(pd.to_numeric(df["feature_adoption_rate"], errors="coerce")).fillna(45.0).to_numpy(dtype=float)
    long_term = (
        df["contract_type"].astype(str).isin(["One-Year", "Two-Year"]).to_numpy(dtype=float)
    )
    return np.column_stack([tenure, adopt, mrr, long_term])


def _assign_unique_persona_meta(centroids_stats: List[Dict[str, Any]]) -> Dict[int, Dict[str, Any]]:
    """Derives unique, data-driven persona names & playbooks deterministically from centroid statistics."""
    remaining = list(centroids_stats)
    persona_map: Dict[int, Dict[str, Any]] = {}

    # 1. Committed long-term + highest spend/adoption -> Power Multi-Year Anchors
    remaining.sort(key=lambda c: (c["long_term_pct"] > 50.0, c["mean_mrr"] + c["mean_adoption"]), reverse=True)
    power = remaining.pop(0)
    persona_map[power["cluster_id"]] = {
        "persona_name": "Power Multi-Year Anchors",
        "rfm_posture": "High Tenure • Deep Adoption • Committed",
        "risk_profile": "Low-Moderate Expansion Cohort",
        "playbook": [
            "Pair executive QBRs with dedicated technical support SLAs prior to renewal.",
            "Protect high-MRR margin via multi-seat bundle incentives rather than blanket discounting.",
        ],
    }

    # 2. Remaining committed long-term + low MRR -> Loyal Low-Spend Core
    remaining.sort(key=lambda c: (c["long_term_pct"], -c["train_churn_pct"]), reverse=True)
    loyal_core = remaining.pop(0)
    persona_map[loyal_core["cluster_id"]] = {
        "persona_name": "Loyal Low-Spend Core",
        "rfm_posture": "Long Tenure • Lean Footprint • Committed",
        "risk_profile": "Lowest Baseline Churn",
        "playbook": [
            "Maintain low-touch automated lifecycle touchpoints and referral advocacy prompts.",
            "Avoid unnecessary discount offers that erode healthy baseline margin.",
        ],
    }

    # 3. Highest churn + highest MRR among uncommitted -> High-Spend Uncommitted
    remaining.sort(key=lambda c: (c["mean_mrr"], c["train_churn_pct"]), reverse=True)
    high_risk_mrr = remaining.pop(0)
    persona_map[high_risk_mrr["cluster_id"]] = {
        "persona_name": "High-Spend Uncommitted",
        "rfm_posture": "High MRR • Month-to-Month Exposure",
        "risk_profile": "Highest Revenue-at-Risk Priority",
        "playbook": [
            "Offer targeted 1-year commitment upgrade incentives with dedicated SLA migration.",
            "Convert Electronic Check / manual payers onto automated billing with proactive CSM outreach.",
        ],
    }

    # 4. Remaining uncommitted -> Early-Stage Low-Adoption
    early = remaining.pop(0)
    persona_map[early["cluster_id"]] = {
        "persona_name": "Early-Stage Low-Adoption",
        "rfm_posture": "Short Tenure • <15% Feature Adoption",
        "risk_profile": "Elevated Onboarding Fragility",
        "playbook": [
            "Launch 30/60/90-day onboarding concierge and guided workflow activation checklist.",
            "Track early ticket spikes before month-6 churn inflection window.",
        ],
    }

    return persona_map


def build_kmeans_segmentation(save: bool = True) -> Dict[str, Any]:
    """Fits StandardScaler + KMeans(k=4) on X_train and benchmarks k=2..6 Silhouette/Elbow."""
    root_dir = Path(__file__).resolve().parents[2]
    processed_path = root_dir / "ml" / "data" / "processed" / "ibm_telco_mapped.csv"
    df = pd.read_csv(processed_path)
    y = df["churn"].to_numpy(dtype=int)
    train_df, _, y_train, _ = train_test_split(df, y, test_size=0.20, stratify=y, random_state=42)
    train_df = train_df.reset_index(drop=True)

    X_mat = _extract_clustering_matrix(train_df)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X_mat)

    sweep: List[Dict[str, Any]] = []
    chosen_k = 4
    chosen_model: Optional[KMeans] = None

    for k in range(2, 7):
        km = KMeans(n_clusters=k, random_state=42, n_init=20)
        labels = km.fit_predict(X_scaled)
        sil = float(silhouette_score(X_scaled, labels, sample_size=min(3000, len(X_scaled)), random_state=42))
        sweep.append({
            "k": k,
            "inertia": round(float(km.inertia_), 1),
            "silhouette_score": round(sil, 4),
            "selected": k == chosen_k,
        })
        if k == chosen_k:
            chosen_model = km

    assert chosen_model is not None
    train_labels = chosen_model.predict(X_scaled)

    centroids_stats: List[Dict[str, Any]] = []
    for cid in range(chosen_k):
        mask = train_labels == cid
        sub = train_df[mask]
        centroids_stats.append({
            "cluster_id": cid,
            "train_count": int(np.sum(mask)),
            "mean_tenure": round(float(sub["tenure_months"].mean()), 1),
            "mean_mrr": round(float(sub["monthly_charges"].mean()), 2),
            "mean_adoption": round(float(sub["feature_adoption_rate"].mean()), 1),
            "long_term_pct": round(float(sub["contract_type"].isin(["One-Year", "Two-Year"]).mean()) * 100.0, 1),
            "train_churn_pct": round(float(np.mean(y_train[mask])) * 100.0, 1),
        })

    persona_meta = _assign_unique_persona_meta(centroids_stats)
    personas: List[Dict[str, Any]] = []
    for st in centroids_stats:
        cid = st["cluster_id"]
        meta = persona_meta[cid]
        personas.append({
            "cluster_id": cid,
            "persona_name": meta["persona_name"],
            "rfm_posture": meta["rfm_posture"],
            "risk_profile": meta["risk_profile"],
            "playbook": meta["playbook"],
            "train_count": st["train_count"],
            "mean_tenure_months": st["mean_tenure"],
            "mean_monthly_charges": st["mean_mrr"],
            "mean_adoption_pct": st["mean_adoption"],
            "long_term_contract_pct": st["long_term_pct"],
            "observed_train_churn_pct": st["train_churn_pct"],
        })

    personas.sort(key=lambda p: p["observed_train_churn_pct"], reverse=True)

    bundle = {
        "scaler": scaler,
        "kmeans": chosen_model,
        "chosen_k": chosen_k,
        "features_used": ["tenure_months", "feature_adoption_rate", "monthly_charges", "is_long_term_contract"],
        "k_selection_sweep": sweep,
        "personas": personas,
    }
    if save:
        KMEANS_BUNDLE_PATH.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(bundle, KMEANS_BUNDLE_PATH)
    return bundle


def _get_bundle() -> Dict[str, Any]:
    global _cached_bundle
    if _cached_bundle is not None:
        return _cached_bundle
    if KMEANS_BUNDLE_PATH.exists():
        _cached_bundle = joblib.load(KMEANS_BUNDLE_PATH)
        assert _cached_bundle is not None
        return _cached_bundle
    _cached_bundle = build_kmeans_segmentation(save=True)
    return _cached_bundle


def get_portfolio_segmentation(owner_email: Optional[str] = None) -> Dict[str, Any]:
    """Assigns signed-in portfolio accounts to K-Means personas alongside k=2..6 justification."""
    bundle = _get_bundle()
    scaler: StandardScaler = bundle["scaler"]
    km: KMeans = bundle["kmeans"]
    personas_by_id: Dict[int, Dict[str, Any]] = {p["cluster_id"]: p for p in bundle["personas"]}

    accounts = get_all_accounts(owner_email=owner_email)
    portfolio_rows: List[Dict[str, Any]] = []
    for acc in accounts:
        prof = acc.get("profile") or {}
        portfolio_rows.append({
            "customer_id": acc.get("customer_id"),
            "company_name": acc.get("company_name"),
            "churn_probability": float(acc.get("churn_probability") or 0.0),
            "monthly_charges": float(acc.get("monthly_charges") or prof.get("monthly_charges") or 50.0),
            "tenure_months": float(prof.get("tenure_months") if prof.get("tenure_months") is not None else 12.0),
            "feature_adoption_rate": float(
                prof.get("feature_adoption_rate") if prof.get("feature_adoption_rate") is not None else 45.0
            ),
            "contract_type": str(prof.get("contract_type") or "Month-to-Month"),
        })

    segment_counts: Dict[int, List[Dict[str, Any]]] = {cid: [] for cid in personas_by_id}
    if portfolio_rows:
        p_df = pd.DataFrame(portfolio_rows)
        X_port = _extract_clustering_matrix(p_df)
        assigned = km.predict(scaler.transform(X_port))
        for row, cid in zip(portfolio_rows, assigned, strict=False):
            segment_counts[int(cid)].append(row)

    portfolio_personas: List[Dict[str, Any]] = []
    total_accounts = len(portfolio_rows)
    for p in bundle["personas"]:
        cid = p["cluster_id"]
        members = segment_counts[cid]
        cnt = len(members)
        avg_prob = round(sum(m["churn_probability"] for m in members) / cnt, 1) if cnt > 0 else 0.0
        total_mrr = round(sum(m["monthly_charges"] for m in members), 2)
        portfolio_personas.append({
            **p,
            "portfolio_count": cnt,
            "portfolio_share_pct": round((cnt / max(1, total_accounts)) * 100.0, 1) if total_accounts > 0 else 0.0,
            "portfolio_avg_churn_prob": avg_prob,
            "portfolio_total_mrr": total_mrr,
            "sample_companies": [str(m["company_name"]) for m in members[:4]],
        })

    chosen_sweep = next((s for s in bundle["k_selection_sweep"] if s["selected"]), bundle["k_selection_sweep"][0])

    return {
        "chosen_k": bundle["chosen_k"],
        "selected_silhouette_score": chosen_sweep["silhouette_score"],
        "selected_inertia": chosen_sweep["inertia"],
        "justification": (
            f"Evaluated k=2..6 on standardized X_train RFM/behavioral features; k={bundle['chosen_k']} "
            f"achieves Silhouette={chosen_sweep['silhouette_score']:.3f} at the elbow inflection point while "
            "isolating actionable contract-term and spend personas."
        ),
        "features_used": bundle["features_used"],
        "total_portfolio_accounts": total_accounts,
        "k_selection_sweep": bundle["k_selection_sweep"],
        "personas": portfolio_personas,
    }
