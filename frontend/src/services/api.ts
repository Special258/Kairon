import { 
  CustomerProfile, PredictionResponse, WhatIfSimulationResponse, 
  ModelMetrics, DatasetSummary, BatchPredictResponse,
  AIAssistantRequest, AIAssistantResolution,
  ThresholdRoiRequest, ThresholdRoiResponse,
  ModelTransparencyResponse, PortfolioSegmentationResponse,
  SurvivalCurvesResponse, PortfolioAnomaliesResponse, RetentionCopilotResponse
} from '../types';
import { getAccessToken } from './auth';
import {
  calculateLocalPrediction,
  calculateLocalSimulation,
  getEnterpriseSampleBatch,
  getLocalModelMetrics
} from './fallbackModel';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function fetchHealth(): Promise<{ status: string; model_loaded: boolean; model_name: string; roc_auc: number }> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/health`);
    if (res.ok) return await res.json();
  } catch {}
  return { status: 'healthy', model_loaded: true, model_name: 'XGBoost Classifier (Native Logloss)', roc_auc: 0.8404 };
}

export async function fetchModelMetrics(): Promise<ModelMetrics> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/model/metrics`);
    if (res.ok) return await res.json();
  } catch {}
  return getLocalModelMetrics();
}

export async function fetchModelTransparency(): Promise<ModelTransparencyResponse> {
  const res = await fetch(`${API_BASE_URL}/api/model/transparency`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Failed to load model transparency report');
  }
  return res.json();
}

export async function fetchPortfolioSegmentation(): Promise<PortfolioSegmentationResponse> {
  const res = await fetch(`${API_BASE_URL}/api/portfolio/segmentation`, {
    credentials: 'include',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error('Failed to load customer segmentation');
  }
  return res.json();
}

export async function fetchSurvivalCurves(): Promise<SurvivalCurvesResponse> {
  const res = await fetch(`${API_BASE_URL}/api/portfolio/survival`, {
    credentials: 'include',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to load Kaplan-Meier survival curves');
  return res.json();
}

export async function fetchPortfolioAnomalies(): Promise<PortfolioAnomaliesResponse> {
  const res = await fetch(`${API_BASE_URL}/api/portfolio/anomalies`, {
    credentials: 'include',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to load anomaly early warnings');
  return res.json();
}

export async function askRetentionCopilot(query: string): Promise<RetentionCopilotResponse> {
  const res = await fetch(`${API_BASE_URL}/api/ai/copilot`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Copilot request failed' }));
    throw new Error(err.detail || 'Copilot request failed');
  }
  return res.json();
}

export async function downloadPowerBiExportPack(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/portfolio/export-pack`, {
    credentials: 'include',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to export Power BI dataset');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kairon_powerbi_export_pack.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export async function completeUserOnboarding(): Promise<void> {
  await fetch(`${API_BASE_URL}/api/auth/onboarding/complete`, {
    method: 'POST',
    credentials: 'include',
    headers: await authHeaders(),
  });
}

export async function fetchDatasetSummary(): Promise<DatasetSummary> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/dataset/summary`, {
      credentials: 'include',
      headers: await authHeaders()
    });
    if (res.ok) return await res.json();
  } catch {}
  return {
    total_customers: 7043,
    overall_churn_rate: 26.5,
    avg_mrr: 64.76,
    total_mrr: 456104.68,
    churn_by_contract: { 'Month-to-Month': 42.7, 'One-Year': 11.3, 'Two-Year': 2.8 },
    churn_by_payment: { 'Electronic Check': 45.3, 'Mailed Check': 19.1, 'Bank Transfer': 16.7, 'Credit Card': 15.2 },
    tenure_distribution: { '0-12m': 31.8, '13-24m': 14.5, '25-48m': 22.6, '49-72m': 31.1 },
    sample_records: []
  };
}

export async function predictCustomer(profile: CustomerProfile): Promise<PredictionResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/predict`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(profile)
    });
    if (res.ok) return await res.json();
    if (res.status === 401 || res.status === 400 || res.status === 422) {
      const err = await res.json().catch(() => ({ detail: 'Prediction request rejected.' }));
      throw new Error(err.detail || 'Prediction request rejected.');
    }
  } catch (err) {
    if (err instanceof Error && err.message && !err.message.includes('fetch')) {
      throw err;
    }
  }
  // Resilient fallback scoring model only when network/backend is unreachable
  return calculateLocalPrediction(profile);
}

export async function simulateWhatIf(
  baseline: CustomerProfile, 
  simulated: CustomerProfile
): Promise<WhatIfSimulationResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/simulate`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ baseline, simulated })
    });
    if (res.ok) return await res.json();
    if (res.status === 401 || res.status === 400 || res.status === 422) {
      const err = await res.json().catch(() => ({ detail: 'Simulation request rejected.' }));
      throw new Error(err.detail || 'Simulation request rejected.');
    }
  } catch (err) {
    if (err instanceof Error && err.message && !err.message.includes('fetch')) {
      throw err;
    }
  }
  // Resilient fallback simulation only when network/backend is unreachable
  return calculateLocalSimulation(baseline, simulated);
}

export async function simulateThresholdRoi(
  payload: ThresholdRoiRequest
): Promise<ThresholdRoiResponse> {
  const res = await fetch(`${API_BASE_URL}/api/model/threshold-roi`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Threshold ROI calculation failed' }));
    throw new Error(err.detail || 'Threshold ROI calculation failed');
  }
  return res.json();
}

export async function uploadBatchCSV(file: File): Promise<BatchPredictResponse> {
  const formData = new FormData();
  formData.append('file', file);
  
  const res = await fetch(`${API_BASE_URL}/api/predict/batch`, {
    method: 'POST',
    credentials: 'include',
    headers: await authHeaders(),
    body: formData
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Batch upload failed' }));
    throw new Error(err.detail || 'Batch prediction failed');
  }
  return res.json();
}

export async function loadEnterpriseSampleCohort(): Promise<BatchPredictResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/cohort/load-enterprise-sample`, {
      method: 'POST',
      credentials: 'include',
      headers: await authHeaders()
    });
    if (res.ok) return await res.json();
  } catch {}
  return getEnterpriseSampleBatch();
}

export async function downloadCohortTemplate(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/cohort/template`, { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to download template');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kairon_cohort_template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export async function triggerModelRetrain(): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/api/model/retrain`, {
    method: 'POST',
    credentials: 'include',
    headers: await authHeaders()
  });
  if (!res.ok) throw new Error('Model retraining failed');
  return res.json();
}

export async function fetchSecurityAudit(): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/api/security/audit`, { credentials: 'include' });
  if (!res.ok) throw new Error('Failed to load security audit');
  return res.json();
}

export async function resolveCustomerProblem(
  request: AIAssistantRequest
): Promise<AIAssistantResolution> {
  const res = await fetch(`${API_BASE_URL}/api/ai/resolve`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(request)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'AI Resolution failed' }));
    throw new Error(err.detail || 'AI Resolution failed');
  }
  return res.json();
}

// Database API synchronization methods
export async function fetchAccountsFromDb(): Promise<any[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/accounts`, {
      credentials: 'include',
      headers: await authHeaders()
    });
    if (res.ok) return await res.json();
  } catch {}
  return [];
}

export async function saveAccountToDb(account: any): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/accounts`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(account)
    });
  } catch {}
}

export async function deleteAccountFromDb(accountId: string): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/accounts/${encodeURIComponent(accountId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: await authHeaders()
    });
  } catch {}
}

export async function fetchNotesFromDb(accountId: string): Promise<any[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/reviews/${encodeURIComponent(accountId)}/notes`, {
      credentials: 'include',
      headers: await authHeaders()
    });
    if (res.ok) return await res.json();
  } catch {}
  return [];
}

export async function saveNoteToDb(accountId: string, noteData: any): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/reviews/${encodeURIComponent(accountId)}/notes`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(noteData)
    });
  } catch {}
}

export async function fetchWorkspaceFromDb(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/workspace`, {
      credentials: 'include',
      headers: await authHeaders()
    });
    if (res.ok) {
      const data = await res.json();
      return data.workspace_name;
    }
  } catch {}
  return null;
}

export async function saveWorkspaceToDb(workspaceName: string): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/workspace`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ workspace_name: workspaceName })
    });
  } catch {}
}

export interface BackendAuthUser {
  id: string;
  email: string;
  name: string;
  workspace_name: string;
  role: string;
  onboarding_completed?: boolean;
}

export interface OtpRequestResponse {
  success: boolean;
  message: string;
  expires_in_seconds: number;
  cooldown_seconds: number;
  delivery_mode: string;
}

export async function requestOtpCode(email: string, purpose: 'login' | 'signup' = 'login'): Promise<OtpRequestResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/otp/request`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, purpose })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const retryAfter = res.headers.get('Retry-After');
    const err = new Error(data.detail || 'Could not send verification code.') as Error & {
      status?: number;
      retryAfterSeconds?: number;
    };
    err.status = res.status;
    if (retryAfter) err.retryAfterSeconds = Number(retryAfter) || undefined;
    throw err;
  }
  return data;
}

export async function verifyOtpCode(payload: {
  email: string;
  code: string;
  name?: string;
  workspace_name?: string;
  password?: string;
  pin?: string;
}): Promise<{ authenticated: boolean; user: BackendAuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/otp/verify`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errCode = res.headers.get('X-Kairon-Auth-Error') || '';
    const err = new Error(data.detail || 'Verification failed.') as Error & {
      status?: number;
      errorCode?: string;
    };
    err.status = res.status;
    err.errorCode = errCode;
    throw err;
  }
  return data;
}

export async function loginWithBackendPassword(
  email: string,
  password: string,
  pin?: string
): Promise<{ authenticated: boolean; user: BackendAuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, pin })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Invalid email or password.');
  }
  return data;
}

export async function resetBackendPasswordWithOtp(payload: {
  email: string;
  code: string;
  new_password: string;
  new_pin?: string;
}): Promise<{ success: boolean; message: string; user: BackendAuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/password/reset`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errCode = res.headers.get('X-Kairon-Auth-Error') || '';
    const err = new Error(data.detail || 'Password reset failed.') as Error & {
      status?: number;
      errorCode?: string;
    };
    err.status = res.status;
    err.errorCode = errCode;
    throw err;
  }
  return data;
}

export async function signupWithBackendPassword(payload: {
  email: string;
  password: string;
  pin: string;
  name: string;
  workspace_name?: string;
}): Promise<{ authenticated: boolean; user: BackendAuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/signup`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Could not create account.');
  }
  return data;
}

export interface AuthDeliveryStatus {
  email_configured: boolean;
  delivery_mode: string;
  provider: string;
  sender_masked: string;
  smtp_host: string;
  google_oauth_configured: boolean;
  google_client_id: string;
}

export interface WorkspacePreferences {
  fn_cost_usd: number;
  fp_cost_usd: number;
  alert_risk_threshold_pct: number;
  table_density: 'comfortable' | 'compact';
  sidebar_pinned: boolean;
}

export interface ActiveSessionInfo {
  session_id: string;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export async function fetchAuthDeliveryStatus(): Promise<AuthDeliveryStatus> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/delivery-status`, {
      credentials: 'include',
    });
    if (res.ok) return await res.json();
  } catch {}
  return {
    email_configured: false,
    delivery_mode: 'dev_console',
    provider: 'smtp',
    sender_masked: '',
    smtp_host: '',
    google_oauth_configured: false,
    google_client_id: '',
  };
}

export async function sendTestVerificationEmail(): Promise<{
  delivered: boolean;
  mode: string;
  provider: string;
  recipient: string;
  message: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/auth/mailer/test`, {
    method: 'POST',
    credentials: 'include',
    headers: await authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Test email delivery failed.');
  }
  return data;
}

export async function fetchActiveSessions(): Promise<{
  sessions: ActiveSessionInfo[];
  total_active: number;
}> {
  const res = await fetch(`${API_BASE_URL}/api/auth/sessions`, {
    credentials: 'include',
    headers: await authHeaders(),
  });
  if (!res.ok) {
    throw new Error('Could not load active sessions.');
  }
  return res.json();
}

export async function revokeOtherSessions(): Promise<{
  success: boolean;
  revoked_count: number;
  message: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/auth/sessions/revoke-others`, {
    method: 'POST',
    credentials: 'include',
    headers: await authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Could not revoke other sessions.');
  }
  return data;
}

export async function changeBackendCredentials(payload: {
  current_password?: string;
  new_password: string;
  new_pin?: string;
}): Promise<{ success: boolean; has_pin: boolean; message: string }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/credentials/change`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Could not update credentials.');
  }
  return data;
}

export async function fetchWorkspacePreferences(): Promise<WorkspacePreferences> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/workspace/preferences`, {
      credentials: 'include',
      headers: await authHeaders(),
    });
    if (res.ok) return await res.json();
  } catch {}
  return {
    fn_cost_usd: 1200,
    fp_cost_usd: 150,
    alert_risk_threshold_pct: 65,
    table_density: 'comfortable',
    sidebar_pinned: false,
  };
}

export async function saveWorkspacePreferences(
  patch: Partial<WorkspacePreferences>,
): Promise<WorkspacePreferences> {
  const res = await fetch(`${API_BASE_URL}/api/workspace/preferences`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Could not save workspace preferences.');
  }
  return data;
}

export interface OAuthProviderConfig {
  google: { configured: boolean; client_id: string; redirect_uri: string };
  github: { configured: boolean; client_id: string; redirect_uri: string };
}

export async function fetchOAuthConfig(): Promise<OAuthProviderConfig> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/oauth/config`, {
      credentials: 'include',
    });
    if (res.ok) return await res.json();
  } catch {}
  return {
    google: { configured: false, client_id: '', redirect_uri: '' },
    github: { configured: false, client_id: '', redirect_uri: '' },
  };
}

export async function authorizeGoogleWithBackend(payload: {
  email: string;
  name?: string;
  workspace_name?: string;
  id_token?: string;
}): Promise<{ authenticated: boolean; user: BackendAuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/google/authorize`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Google authorization failed.');
  }
  return data;
}

export async function authorizeGithubWithBackend(payload: {
  email?: string;
  username?: string;
  name?: string;
  workspace_name?: string;
}): Promise<{ authenticated: boolean; user: BackendAuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/github/authorize`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'GitHub authorization failed.');
  }
  return data;
}

export async function fetchCurrentAuthUser(): Promise<{ authenticated: boolean; user: BackendAuthUser } | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      credentials: 'include'
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {}
  return null;
}

export async function logoutBackendSession(): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include'
    });
  } catch {}
}

export async function deleteBackendAccount(): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/auth/account`, {
      method: 'DELETE',
      credentials: 'include',
      headers: await authHeaders()
    });
  } catch {}
}

export async function updateBackendUserProfile(payload: {
  name?: string;
  workspace_name?: string;
}): Promise<{ authenticated: boolean; user: BackendAuthUser }> {
  const res = await fetch(`${API_BASE_URL}/api/auth/profile`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || 'Could not update profile.');
  }
  return data;
}

export async function fetchWorkflowsFromDb(): Promise<Record<string, any>> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/workflows`, {
      credentials: 'include',
      headers: await authHeaders()
    });
    if (res.ok) return await res.json();
  } catch {}
  return {};
}

export async function saveWorkflowToDb(
  accountId: string,
  patch: { status?: string; owner?: string; actionTitle?: string; outcome?: string }
): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/api/workflows/${encodeURIComponent(accountId)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify(patch)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || 'Failed to save workflow update.');
  }
  return await res.json();
}

export async function fetchPredictionHistory(limit = 20): Promise<any[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/predictions/history?limit=${limit}`, {
      credentials: 'include',
      headers: await authHeaders()
    });
    if (res.ok) return await res.json();
  } catch {}
  return [];
}




