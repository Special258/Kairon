# Feature 4 Learning Notes — Model Transparency Card & Segment Fairness Audit

## 1. Plain-Language Explanation
An overall ROC-AUC of `0.8404` can still hide uneven errors across customer segments—for example, over-predicting risk on Electronic Check users or under-calibrating Two-Year accounts. Feature 4 surfaces an honest **Model Transparency & Segment Fairness Audit** directly beneath Model Diagnostics (`GET /api/model/transparency`), showing:
- Exact data provenance (`IBM Telco Customer Churn`, `5,634` train / `1,409` test), excluded telemetry columns, intended uses, out-of-scope warnings, and 1,000-resample bootstrap 95% CIs.
- Held-out subgroup slices (`Contract Plan Tier`, `Spend / Size Proxy`, `Billing Method`, `Support Entitlement`) reporting observed churn vs. mean predicted probability, Recall (`TPR`), False Positive Rate (`FPR`), and Brier calibration gap.

---

## 2. What I Built
- **Fairness & Governance Backend ([model_transparency.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/model_transparency.py)):** Computes exact slice-level confusion-matrix rates and subgroup Brier calibration on the locked `1,409` held-out test set at the live threshold (`0.09`).
- **Endpoint & Schemas ([schemas.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/schemas.py), [main.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/main.py)):** Added `GET /api/model/transparency` and cache invalidation on retrain.
- **Additive UI Cards ([ModelTransparencySection.tsx](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/components/dashboard/ModelTransparencySection.tsx), mounted inside [ModelDiagnosticsView.tsx](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/components/dashboard/ModelDiagnosticsView.tsx)):** Renders CIs, governance boundaries, and interactive fairness dimension tabs reusing existing semantic tokens.

---

## 3. Alternatives Considered & Why Rejected
- **Fabricating "North America / EMEA / Enterprise >500 seats" fairness tables:** IBM Telco has NO region or headcount columns! Auditing observable `Spend Tier (MRR)` and `Contract Plan` while explicitly stating why Region/Size are omitted is 100% honest and defensible in interviews.

---

## 4. Pitfalls & Bugs Avoided
- **Zero-Divisions on Rare-Event Subgroups:** In `Two-Year` contracts (`~2.8%` churn rate), a small sample might have very few churn positives (`FN + TP`). Guarding `tpr = None` if `positives == 0` avoids `ZeroDivisionError` or misleading `0.0%` recall.

---

## 5. Five Interview Questions & Strong Answers

**Q1: Why can a model have equal calibration across groups yet unequal TPR/FPR gaps?**  
**A:** Chouldechova's Impossibility Theorem proves that when two subgroups have legitimately different base rates of churn (`Month-to-Month = 42.7%` vs `Two-Year = 2.8%`), no non-trivial classifier can simultaneously satisfy perfect **calibration**, **equal False Positive Rate**, and **equal True Positive Rate**. Because retention decisions depend on expected financial risk ($E[\text{loss}] = \hat{p} \cdot \text{LTV}$), maintaining tight subgroup **calibration (`Brier`)** is usually the right operational objective while auditing TPR/FPR explicitly.

**Q2: What does subgroup Brier calibration gap (`|mean_pred - observed_rate|`) measure?**  
**A:** It checks whether predicted churn probabilities are systematically biased up or down within that cohort (e.g., if Month-to-Month mean prediction is `42%` when observed churn is `43%`, calibration gap is only `1.0 pt`).

**Q3: Why report bootstrap 95% confidence intervals alongside point metrics?**  
**A:** A single score on `1,409` rows gives false precision. Sampling with replacement `1,000` times reveals realistic statistical uncertainty (`ROC-AUC: 0.8182 – 0.8609`, `PR-AUC: 0.6105 – 0.6935`), preventing teams from mistaking random `0.002` bumps for genuine model wins.

**Q4: Why list out-of-scope boundaries right on the diagnostics view?**  
**A:** Model Cards are operational safety contracts, not hidden PDFs. Surfacing the `$18.25–$118.75` Telco training envelope alongside predictions warns users before misapplying consumer probabilities to `$10k/mo` enterprise pricing decisions.

**Q5: How do you verify segment slicing didn't silently drop test records?**  
**A:** `test_model_transparency.py` asserts that the sum of account counts across slices in every fairness dimension equals `1,409` (`held_out_test_rows`) with zero dropped `NaN` rows.
