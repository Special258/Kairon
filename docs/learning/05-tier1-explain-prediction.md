# Feature 1 Learning Notes — "Explain This Prediction" (Per-Account SHAP Panel)

## 1. Plain-Language Explanation
Showing only a raw churn percentage (`64.8%`) forces a Customer Success Manager to guess *why* an account is flagged. Feature 1 adds an interactive **"Explain this prediction (TreeSHAP)"** breakdown inside the existing account detail drawer (`AccountDetailDrawer`), turning local TreeSHAP attributions into a plain-language risk waterfall:
- Displays the mathematical reconciliation: **Portfolio Baseline (`28.1%`) + Net SHAP Shift (`±pts`) = Account Churn Prediction (`%`)**.
- Plots a diverging center-axis bar for each canonical feature, clearly tagged **`Raises risk`** (`+pts`) or **`Lowers risk`** (`-pts`) alongside the account's value and cohort benchmark.

---

## 2. What I Built
- **Backend Schema & Inference ([schemas.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/schemas.py), [predictor.py](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/backend/app/predictor.py)):** Added `shap_base_value_pct: Optional[float]` on `PredictionResponse` populated cleanly from `compute_single_shap_impacts()`.
- **Frontend Types ([index.ts](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/types/index.ts)):** Added optional `shap_base_value_pct?: number` on `PredictionResponse`.
- **Standalone Additive Component ([ShapExplainabilitySection.tsx](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/components/dashboard/ShapExplainabilitySection.tsx)):** Built with existing design tokens (`bg-surface`, `border-border`, `bg-subtle/*`, `font-metric`, `Badge`, `Skeleton`, `text-risk-critical`, `text-risk-low`) with collapsible toggle and bilateral diverging bars.
- **Additive Insertion Only ([AccountDetailDrawer.tsx](file:///c:/Users/jalpa/OneDrive/Desktop/PROJECT%203/frontend/src/components/dashboard/AccountDetailDrawer.tsx)):** Added 1 import line + 1 JSX mount immediately after the existing `Model risk drivers & playbook` card without modifying any existing UI design, text, layout, or CSS.

---

## 3. Alternatives Considered & Why Rejected
- **Generating static Matplotlib PNGs on every drawer open:** Slow (`~150ms+` image serialization overhead, blurry on retina zoom, and fails theme alignment across Warm Sand light mode and Obsidian Pine dark mode). Native React diverging bars using Kairon's existing semantic CSS variables adapt automatically to light/dark themes.
- **Replacing the existing `Model risk drivers & playbook` block:** Violates the Design & Content Freeze; rendering `ShapExplainabilitySection` as an additive card below keeps all existing UI 100% untouched.

---

## 4. Pitfalls & Bugs Avoided
- **Percentage-Point Normalization:** Center-axis bars normalize widths against `max(5, max_i |SHAP_i|)` rather than dividing by `100`, preventing small-magnitude attributions (`±1.8 pts` for Tech Support) from appearing invisible while still ensuring accounts near zero shift stay proportionally modest.

---

## 5. Five Interview Questions & Strong Answers

**Q1: How does your UI ensure the SHAP explanation actually sums back to the live prediction shown to the user?**  
**A:** `PredictionResponse` returns both `shap_base_value_pct` ($E[f(X)] \times 100 = 28.07\%$) and all 6 canonical `FeatureImpact` attributions computed by interventional `TreeExplainer(..., model_output="probability")`. `ShapExplainabilitySection` displays the baseline, the sum of feature shifts (`netDelta`), and `churn_probability`, while automated tests assert $|E[f(X)] + \sum \phi_i - \hat{p}| \le 0.25$ pts.

**Q2: Why aggregate one-hot dummy SHAP values before sending them to the UI drawer?**  
**A:** A user thinks in terms of "Contract Term = Month-to-Month", not `cat__contract_type_One-Year = 0`. Summing dummy columns per canonical feature preserves Shapley additivity mathematically while keeping every UI row directly actionable for Customer Success teams.

**Q3: Why compute SHAP synchronously inside `/api/predict` instead of adding a second round-trip `/api/explain` call?**  
**A:** With `100` background samples on a depth-3 100-tree XGBoost model, exact `TreeExplainer.shap_values` runs in low single-digit milliseconds, so Piggybacking attributions on `PredictionResponse` gives instant drawer rendering with zero waterfall network latency. (And `/api/accounts` draws can display existing drivers seamlessly if offline.)

**Q4: How do you avoid misleading users about features not used by the real Telco-trained model?**  
**A:** `ShapExplainabilitySection` displays only the 6 canonical features present in `metadata.json`'s real IBM Telco training pipeline (`contract_type`, `monthly_charges`, `tenure_months`, `payment_method`, `has_tech_support`, `feature_adoption_rate`). Unmapped B2B telemetry (`support_tickets_90d`, `late_payments_count`, `usage_trend_pct`, `nps_score`) continues driving rule-based retention playbooks transparently without pretending to have learned Telco weights.

**Q5: How do you scale this pattern to dark/light themes without CSS duplication?**  
**A:** By reusing Kairon's existing semantic utility classes (`bg-surface`, `border-border`, `text-risk-critical`, `text-risk-low`, `Badge`) defined via CSS custom properties in Tailwind/index.css, the additive component inherits Warm Sand and Obsidian Pine palettes automatically with zero stylesheet edits.
