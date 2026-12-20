# Feature 2 Learning Notes — Cost-Based Threshold & ROI Simulator

## 1. Plain-Language Explanation
Most dashboards freeze classification at `0.50` probability. But Customer Success teams run on unit economics, not fixed coin-flip cutoffs:
- If losing an account costs **$1,200** (`False Negative`) while an outreach discount costs **$150** (`False Positive`), intervening at any predicted probability above $150 / (1200 + 150) \approx 11.1\%$ reduces expected loss.
- If an Enterprise retention incentive costs **$800** to protect a **$12,000** account, the Bayes threshold shifts cleanly to $800 / 12800 = 6.25\%$.
- Feature 2 lets operators test their exact dollar economics against real `1,409` held-out test probabilities and immediately visualize the optimal probability threshold, recall/precision trade-off, and dollar savings vs. the naive `0.50` default.

---

## 2. What I Built
- **Held-Out Empirical Evaluation Cache & Engine ([roi_simulator.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/roi_simulator.py)):** Persists `backend/models/test_eval_cache.npz` (`1,409` true labels + real model probabilities from the locked `20%` test split) and reuses [`compute_business_cost`](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/ml_config.py) to sweep `0.05..0.90` in `< 2ms`.
- **Retrain Synchronization ([train_rigorous.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/ml/src/train_rigorous.py)):** Refreshes `test_eval_cache.npz` automatically whenever the model is retrained.
- **API Endpoint ([main.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/main.py), [schemas.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/schemas.py)):** Auth-gated `POST /api/model/threshold-roi` returning Bayes theoretical threshold, empirical optimal cutoff, cost curve points, and savings vs. `0.50`.
- **Additive UI Card ([ThresholdRoiSimulatorSection.tsx](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/components/dashboard/ThresholdRoiSimulatorSection.tsx)):** Mounted below `ScorerSandboxView`'s `whatif` panel with SMB/Mid-Market/Enterprise presets, KPI summary, and interactive hoverable SVG cost curve using Kairon's existing semantic CSS variables (`var(--accent)`, `var(--amethyst)`, `var(--risk-critical)`).

---

## 3. Alternatives Considered & Why Rejected
- **Synthetic smooth analytical U-curve:** Rejected because smooth formulas hide discrete cohort bumps and calibration nuances. Computing directly on `1,409` real held-out IBM Telco predictions yields honest cost curves and real FN/FP counts.
- **Hardcoding `$1,200 / $150` forever:** Companies vary wildly between SMB and Enterprise ARR tiers. Interactive simulation proves why separating **probability calibration** from **decision policy** makes one calibrated model serve all segments cleanly.

---

## 4. Pitfalls & Bugs Avoided
- **Grid Granularity Misses Exact Cutoffs:** Sweeping at coarse `0.05` steps for the UI curve could skip the exact fine-grid optimum (`0.11`). Searching at `0.01` precision (`np.linspace(0.05, 0.90, 86)`) and injecting `best_thresh` + `0.50` into `plot_thresholds` guarantees the plotted minimum aligns cleanly with the reported optimum.

---

## 5. Five Interview Questions & Strong Answers

**Q1: Why does Bayes decision theory yield a cutoff at $c_{\text{FP}} / (c_{\text{FN}} + c_{\text{FP}})$?**  
**A:** Suppose our calibrated probability is $\hat{p} = P(Y=1 \mid x)$. Intervening costs $c_{\text{FP}}$ when the customer wouldn't have churned (probability $1 - \hat{p}$), whereas ignoring costs $c_{\text{FN}}$ when they churn (probability $\hat{p}$). Intervening has lower expected loss when $(1 - \hat{p}) c_{\text{FP}} < \hat{p} c_{\text{FN}}$, which simplifies directly to $\hat{p} > \frac{c_{\text{FP}}}{c_{\text{FN}} + c_{\text{FP}}}$. Under `$1,200` FN vs `$150` FP, that gives `0.111`—matching our empirical grid minimum of `0.11` (`$103,500` vs `$236,100` at `0.50`).

**Q2: What assumption does the simple cost matrix `(FN * c_FN + FP * c_FP)` make about True Positives?**  
**A:** Setting `TP cost = 0` assumes a retention offer on a true churner recovers roughly its offer cost cleanly (net gain vs loss already baked into `c_FN`). In practice, you can refine the payoff matrix with offer cost on *every* intervened account (`(TP + FP) * c_FP`) and partial save rate (`alpha * V`), which shifts the Bayes threshold slightly higher (`c_FP / (alpha * V)`).

**Q3: Why does changing threshold NEVER change ROC-AUC or Brier Score?**  
**A:** Both `ROC-AUC` (ranking across all cutoffs) and `Brier Score` (squared error of continuous predicted probabilities) are threshold-invariant. Changing the operational cutoff only moves the operating point along the ROC/PR curve (`precision`, `recall`, `F1`, `expected cost`).

**Q4: Why does empirical optimal threshold occasionally differ slightly from exact `0.111`?**  
**A:** Discrete finite sample noise (`1,409` test accounts) and tiny local miscalibration bins cause empirical curves to have slight flat/noisy regions around the theoretical Bayes minimum. Checking both confirms alignment without overfitting cutoffs.

**Q5: How do you test ROI monotonicity automatically?**  
**A:** In `test_roi_simulator.py`, we assert that raising `retention_offer_cost_usd` relative to `customer_value_usd` strictly raises `optimal_threshold`, catching accidental sign inversions or broken optimization loops immediately in CI.
