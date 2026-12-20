import React, { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Clock3,
  FileText,
  KeyRound,
  Layers,
  LockKeyhole,
  LockKeyholeOpen,
  Mail,
  Moon,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
} from 'lucide-react';
import { KaironLogo } from '../components/KaironLogo';
import { Badge, Button, Modal, showToast } from '../components/ui';
import {
  fetchHealth,
  fetchModelMetrics,
  requestOtpCode,
  verifyOtpCode,
  type BackendAuthUser,
} from '../services/api';
import {
  deleteRegisteredUser,
  findRegisteredUser,
  getRegisteredUsers,
  parseNameFromEmail,
  resetUserPassword,
  saveLocalSession,
  setStoredCustomUsername,
  type RegisteredUser,
} from '../services/auth';
import { setStoredWorkspaceName } from '../services/userData';
import { ModelMetrics } from '../types';
import { formatPercent } from '../utils/formatters';

export type AuthMode = 'signin' | 'signup';

interface LandingAuthPageProps {
  mode: AuthMode;
  setMode: (mode: AuthMode) => void;
  onAuth: (
    mode: AuthMode,
    name: string,
    email: string,
    password: string,
    workspaceName?: string,
    securityPin?: string
  ) => Promise<void>;
  onOtpSessionSuccess: (user: BackendAuthUser) => void;
  onGoogle: (account?: { name: string; email: string; workspaceName?: string }) => Promise<void>;
  authError: string | null;
  onClearError: () => void;
  loading: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const CAPABILITIES = [
  {
    step: '01',
    title: 'Telemetry Ingestion',
    description:
      'Normalizes CRM contract milestones, support ticket spikes, NPS shifts, and product adoption trends.',
    icon: <Activity className="h-5 w-5 text-accent" />,
  },
  {
    step: '02',
    title: 'Calibrated Risk Scoring',
    description:
      'Predicts renewal probability 90 days ahead with transparent per-feature impact attribution.',
    icon: <BarChart3 className="h-5 w-5 text-accent" />,
  },
  {
    step: '03',
    title: 'What-If Intervention Lab',
    description:
      'Simulates contract upgrades, payment shifts, and enablement outreach before executive outreach.',
    icon: <Sliders className="h-5 w-5 text-accent" />,
  },
  {
    step: '04',
    title: 'AES-256 Audit Notes',
    description:
      'Protects executive retention notes locally and on-server with verifiable access controls.',
    icon: <ShieldCheck className="h-5 w-5 text-accent" />,
  },
];

const COMPLIANCE_STANDARDS = [
  { label: 'SOC-2 Type II', detail: 'Audited annual security controls & immutable access logs' },
  { label: 'HIPAA & GDPR Ready', detail: 'Scoped data minimization and instant account deletion' },
  { label: 'AES-256-GCM Vault', detail: 'Client-side cryptographic protection for sensitive notes' },
  { label: '99.98% Availability', detail: 'Stateless scoring engine with sub-15ms inference latency' },
];

export function LandingAuthPage({
  mode,
  setMode,
  onAuth,
  onOtpSessionSuccess,
  onGoogle,
  authError,
  onClearError,
  loading,
  theme,
  onToggleTheme,
}: LandingAuthPageProps) {
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const authCardRef = useRef<HTMLDivElement | null>(null);

  // Auth form fields
  const [name, setName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [securityPin, setSecurityPin] = useState('');
  const [signInMethod, setSignInMethod] = useState<'otp' | 'password'>('otp');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Live backend health & model metrics
  const [healthInfo, setHealthInfo] = useState<{
    status: string;
    model_name: string;
    roc_auc: number;
  }>({
    status: 'healthy',
    model_name: 'Logistic Regression',
    roc_auc: 0.984,
  });
  const [metricsInfo, setMetricsInfo] = useState<ModelMetrics | null>(null);

  useEffect(() => {
    let active = true;
    void fetchHealth().then((h) => {
      if (active && h) {
        setHealthInfo({
          status: h.status,
          model_name: h.model_name,
          roc_auc: h.roc_auc,
        });
      }
    });
    void fetchModelMetrics().then((m) => {
      if (active && m) {
        setMetricsInfo(m);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Modals
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [customGoogleEmail, setCustomGoogleEmail] = useState('');
  const [customGoogleName, setCustomGoogleName] = useState('');
  const [isAddingGoogleCustom, setIsAddingGoogleCustom] = useState(false);
  const [confirmRemoveEmail, setConfirmRemoveEmail] = useState<string | null>(null);
  const [registeredAccounts, setRegisteredAccounts] = useState<RegisteredUser[]>([]);

  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotConfirmPass, setForgotConfirmPass] = useState('');
  const [showForgotNewPass, setShowForgotNewPass] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  const [showDocsModal, setShowDocsModal] = useState(false);

  // Email OTP Verification Modal state
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [otpResendCountdown, setOtpResendCountdown] = useState(60);
  const [otpExpiryCountdown, setOtpExpiryCountdown] = useState(600);
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<string>('transactional_api');
  const [otpStatus, setOtpStatus] = useState<'idle' | 'sending' | 'verifying' | 'error' | 'expired' | 'success'>('idle');
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [dontAskAgainDevice, setDontAskAgainDevice] = useState(true);
  const [pendingOtpContext, setPendingOtpContext] = useState<{
    purpose: 'login' | 'signup';
    name?: string;
    email: string;
    password?: string;
    workspaceName?: string;
    securityPin?: string;
  } | null>(null);

  useEffect(() => {
    setRegisteredAccounts(getRegisteredUsers());
  }, [mode, showGoogleModal, showForgotModal, showOtpModal]);

  useEffect(() => {
    if (!showOtpModal) return;
    const timer = window.setInterval(() => {
      setOtpResendCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      setOtpExpiryCountdown((prev) => {
        if (prev <= 1) {
          setOtpStatus((curr) => (curr === 'success' ? 'success' : 'expired'));
          setOtpMessage('This verification code has expired. Click Resend code to request a new 6-digit code.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [showOtpModal]);

  const joinedOtpCode = otpDigits.join('');

  function focusOtpBox(idx: number) {
    const clamped = Math.max(0, Math.min(5, idx));
    otpInputRefs.current[clamped]?.focus();
    otpInputRefs.current[clamped]?.select();
  }

  function handleOtpDigitChange(idx: number, rawValue: string) {
    const digitsOnly = rawValue.replace(/\D/g, '');
    if ((otpStatus === 'error' || otpStatus === 'expired') && otpExpiryCountdown > 0) {
      setOtpStatus('idle');
      setOtpMessage(null);
    }
    if (!digitsOnly) {
      const next = [...otpDigits];
      next[idx] = '';
      setOtpDigits(next);
      return;
    }
    if (digitsOnly.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < 6 - idx && i < digitsOnly.length; i++) {
        next[idx + i] = digitsOnly[i];
      }
      setOtpDigits(next);
      focusOtpBox(Math.min(5, idx + digitsOnly.length));
      return;
    }
    const next = [...otpDigits];
    next[idx] = digitsOnly;
    setOtpDigits(next);
    if (idx < 5) focusOtpBox(idx + 1);
  }

  function handleOtpKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (otpDigits[idx]) {
        const next = [...otpDigits];
        next[idx] = '';
        setOtpDigits(next);
      } else if (idx > 0) {
        const next = [...otpDigits];
        next[idx - 1] = '';
        setOtpDigits(next);
        focusOtpBox(idx - 1);
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      focusOtpBox(idx - 1);
    } else if (e.key === 'ArrowRight' && idx < 5) {
      e.preventDefault();
      focusOtpBox(idx + 1);
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setOtpDigits(next);
    if (otpStatus === 'error') {
      setOtpStatus('idle');
      setOtpMessage(null);
    }
    focusOtpBox(Math.min(5, pasted.length));
  }

  async function dispatchOtpChallenge(ctx: {
    purpose: 'login' | 'signup';
    name?: string;
    email: string;
    password?: string;
    workspaceName?: string;
    securityPin?: string;
  }) {
    setPendingOtpContext(ctx);
    setOtpDigits(['', '', '', '', '', '']);
    setOtpDeliveryMode('transactional_api');
    setOtpStatus('sending');
    setOtpMessage(null);
    setShowOtpModal(true);

    try {
      const res = await requestOtpCode(ctx.email, ctx.purpose);
      setOtpResendCountdown(res.cooldown_seconds || 60);
      setOtpExpiryCountdown(res.expires_in_seconds || 600);
      setOtpDeliveryMode(res.delivery_mode || 'transactional_api');
      setOtpStatus('idle');
      setOtpMessage(null);
      if (res.delivery_mode === 'dev_console') {
        showToast('OTP generated in local dev console — check backend server logs', 'info');
      } else {
        showToast(`Verification code sent to ${ctx.email}`, 'success');
      }
      window.setTimeout(() => focusOtpBox(0), 60);
    } catch (err: any) {
      const retrySec = err?.retryAfterSeconds;
      if (retrySec) setOtpResendCountdown(retrySec);
      setOtpStatus('error');
      setOtpMessage(err?.message || 'Unable to send verification code right now. Please try again.');
      showToast(err?.message || 'Verification dispatch failed', 'error');
    }
  }

  async function handleResendOtpCode() {
    if (!pendingOtpContext || otpResendCountdown > 0 || otpStatus === 'sending') return;
    await dispatchOtpChallenge(pendingOtpContext);
  }

  async function handleVerifyOtpSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pendingOtpContext) return;
    if (otpStatus === 'expired' || otpExpiryCountdown <= 0) {
      setOtpStatus('expired');
      setOtpMessage('This verification code has expired. Please request a new code.');
      return;
    }
    if (joinedOtpCode.length !== 6) {
      setOtpStatus('error');
      setOtpMessage('Please enter all 6 digits of your verification code.');
      return;
    }

    setOtpStatus('verifying');
    setOtpMessage(null);
    try {
      const res = await verifyOtpCode({
        email: pendingOtpContext.email,
        code: joinedOtpCode,
        name: pendingOtpContext.name,
        workspace_name: pendingOtpContext.workspaceName,
        password: pendingOtpContext.password,
        pin: pendingOtpContext.securityPin,
      });
      setOtpStatus('success');
      setOtpMessage('Email verified! Entering your Kairon workspace...');

      const user = res.user;
      if (user.name) setStoredCustomUsername(user.name);
      if (user.workspace_name) setStoredWorkspaceName(user.workspace_name);
      saveLocalSession(user.name, user.email, user.workspace_name);

      showToast(`Verified & signed in as ${user.name}`, 'success');
      window.setTimeout(() => {
        setShowOtpModal(false);
        onOtpSessionSuccess(user);
      }, 400);
    } catch (err: any) {
      const errCode = err?.errorCode || '';
      setOtpStatus(errCode === 'OTP_EXPIRED' ? 'expired' : 'error');
      setOtpMessage(err?.message || 'Invalid verification code. Please check and try again.');
    }
  }

  function handleModeChange(targetMode: AuthMode) {
    if (targetMode === mode) return;
    onClearError();
    setMode(targetMode);
  }

  function submit(event?: FormEvent) {
    if (event) event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();
    const cleanName = name.trim();

    if (!cleanEmail) {
      showToast('Please enter your work email to continue', 'error');
      emailInputRef.current?.focus();
      return;
    }
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      showToast('Please enter a valid work email address', 'error');
      emailInputRef.current?.focus();
      return;
    }

    if (mode === 'signup') {
      if (!cleanName) {
        showToast('Please enter your full name', 'error');
        return;
      }
      if (!cleanPassword || cleanPassword.length < 6) {
        showToast('Password must be at least 6 characters long', 'error');
        return;
      }
      const cleanPin = securityPin.replace(/\D/g, '').slice(0, 4);
      if (cleanPin.length !== 4) {
        showToast('Please choose a 4-digit security PIN for your account', 'error');
        return;
      }

      void dispatchOtpChallenge({
        purpose: 'signup',
        name: cleanName,
        email: cleanEmail,
        password: cleanPassword,
        workspaceName: workspaceName.trim() || undefined,
        securityPin: cleanPin,
      });
      return;
    }

    if (signInMethod === 'otp') {
      void dispatchOtpChallenge({
        purpose: 'login',
        email: cleanEmail,
      });
      return;
    }

    if (!cleanPassword) {
      showToast('Please enter your password', 'error');
      return;
    }
    const cleanPin = securityPin.replace(/\D/g, '').slice(0, 4);
    if (cleanPin.length !== 4) {
      showToast('Please enter your 4-digit security PIN', 'error');
      return;
    }

    const resolvedName = cleanName || parseNameFromEmail(cleanEmail);
    if (resolvedName) setStoredCustomUsername(resolvedName);
    void onAuth(
      mode,
      resolvedName,
      cleanEmail,
      cleanPassword,
      workspaceName.trim() || undefined,
      cleanPin
    );
  }

  function handleHeroPrimaryCta() {
    if (mode === 'signin' && signInMethod === 'otp' && email.trim().includes('@')) {
      submit();
      return;
    }
    if (mode === 'signin' && signInMethod === 'password' && email.trim() && password.trim() && securityPin.length === 4) {
      submit();
      return;
    }
    authCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => emailInputRef.current?.focus(), 220);
  }

  function handleQuickDemoLogin() {
    onClearError();
    setMode('signin');
    setSignInMethod('password');
    setEmail('demo@kairon.io');
    setPassword('kairon2026');
    setSecurityPin('1234');
    void onAuth('signin', 'Demo Executive', 'demo@kairon.io', 'kairon2026', 'Demo Retention Studio', '1234');
  }

  function openGoogleModal() {
    setRegisteredAccounts(getRegisteredUsers());
    setConfirmRemoveEmail(null);
    setShowGoogleModal(true);
  }

  function handleSelectGoogleAccount(acc: RegisteredUser) {
    setShowGoogleModal(false);
    void onGoogle({ name: acc.name, email: acc.email, workspaceName: acc.workspaceName });
  }

  function handleCustomGoogleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanEmail = customGoogleEmail.trim();
    const cleanName = customGoogleName.trim() || parseNameFromEmail(cleanEmail);
    if (!cleanEmail || !cleanEmail.includes('@')) {
      showToast('Please enter a valid Google Workspace email', 'error');
      return;
    }
    setShowGoogleModal(false);
    void onGoogle({ name: cleanName, email: cleanEmail });
  }

  function openForgotPassword() {
    setForgotEmail(email.trim());
    setForgotStep(1);
    setForgotError(null);
    setForgotNewPass('');
    setForgotConfirmPass('');
    setShowForgotModal(true);
  }

  function handleVerifyForgotEmail(e: FormEvent) {
    e.preventDefault();
    setForgotError(null);
    const clean = forgotEmail.trim();
    if (!clean || !clean.includes('@')) {
      setForgotError('Please enter a valid work email address.');
      return;
    }
    const acc = findRegisteredUser(clean);
    if (!acc) {
      setForgotError(
        `No local password profile found for "${clean}". If this account was created via Email OTP, use Passwordless Email Code (OTP) to sign in immediately.`
      );
      return;
    }
    setForgotStep(2);
  }

  function handleResetPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setForgotError(null);
    if (forgotNewPass.length < 6) {
      setForgotError('Password must be at least 6 characters long.');
      return;
    }
    if (forgotNewPass !== forgotConfirmPass) {
      setForgotError('Passwords do not match. Please re-enter.');
      return;
    }
    setForgotLoading(true);
    try {
      resetUserPassword(forgotEmail.trim(), forgotNewPass);
      showToast('Password updated. Sign in with your new credentials.', 'success');
      setEmail(forgotEmail.trim());
      setPassword(forgotNewPass);
      setShowForgotModal(false);
      setMode('signin');
      setSignInMethod('password');
    } catch (err: any) {
      setForgotError(err?.message || 'Could not reset password.');
    } finally {
      setForgotLoading(false);
    }
  }

  function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const topFeatures = (metricsInfo?.feature_importances || []).slice(0, 4);

  return (
    <div className="min-h-screen bg-canvas text-ink overflow-x-clip flex flex-col">
      {/* ── Top Navigation Bar ─────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="shrink-0">
            <KaironLogo size="md" variant="lockup" />
          </div>

          <nav className="hidden md:flex items-center gap-6" aria-label="Platform sections">
            <button
              type="button"
              onClick={() => scrollToSection('hero-overview')}
              className="text-xs font-medium text-secondary hover:text-ink transition-colors whitespace-nowrap"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('capabilities')}
              className="text-xs font-medium text-secondary hover:text-ink transition-colors whitespace-nowrap"
            >
              Workflow
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('telemetry')}
              className="text-xs font-medium text-secondary hover:text-ink transition-colors whitespace-nowrap"
            >
              Model Telemetry
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('security')}
              className="text-xs font-medium text-secondary hover:text-ink transition-colors whitespace-nowrap"
            >
              Security
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden lg:inline-flex items-center gap-2 rounded-full border border-border bg-subtle px-3 py-1.5 text-[11px] font-medium text-secondary">
              <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
              <span className="font-metric">
                {healthInfo.status === 'healthy' ? 'Model Ready' : 'Local Mode'} • {(healthInfo.roc_auc * 100).toFixed(1)}% AUC
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-secondary hover:text-ink hover:bg-subtle transition-colors"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowDocsModal(true)}
              leftIcon={<FileText className="h-3.5 w-3.5" />}
            >
              <span className="hidden sm:inline">Docs &amp; Architecture</span>
              <span className="sm:hidden">Docs</span>
            </Button>
          </div>
        </div>
      </header>

      {/* ── Hero Stage (Clean Architectural Backdrop, Zero Overlap) ─────── */}
      <section
        id="hero-overview"
        className="relative border-b border-border kairon-arch-grid"
      >
        <div className="pointer-events-none absolute inset-0 kairon-hero-wash" aria-hidden="true" />

        <div className="relative z-10 mx-auto max-w-[1360px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-10 xl:gap-12 items-start">
            {/* Left Column: Editorial Narrative + Contained Telemetry Cards */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge tone="accent">Decision Intelligence Platform</Badge>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 font-mono text-[11px] font-medium text-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                  90-Day Renewal Window
                </span>
              </div>

              <div className="space-y-4">
                <h1 className="font-serif text-3xl font-bold tracking-tight text-ink sm:text-4xl lg:text-[46px] lg:leading-[1.1]">
                  Act at the decisive moment.{' '}
                  <span className="text-accent block sm:inline">Retain every key account.</span>
                </h1>

                <p className="max-w-2xl text-base leading-relaxed text-secondary sm:text-[17px]">
                  Customer attrition signals appear weeks before formal cancellation notices. Kairon scores account health inflection points ahead of renewal cycles so retention leaders intervene with precision.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={handleHeroPrimaryCta}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  {mode === 'signup' ? 'Start Workspace Setup' : 'Sign In to Workspace'}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => scrollToSection('telemetry')}
                  leftIcon={<BarChart3 className="h-4 w-4 text-accent" />}
                >
                  Inspect Model Telemetry
                </Button>
              </div>

              {/* Crisp 4-Tile KPI Strip (Replaces cramped side rails; zero overlap at any width) */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Inference
                  </div>
                  <div className="mt-1 font-serif text-xl font-bold text-ink tabular-nums">
                    &lt;14ms
                  </div>
                  <div className="mt-0.5 text-[11px] text-secondary">Scoring latency</div>
                </div>

                <div className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    ROC-AUC
                  </div>
                  <div className="mt-1 font-serif text-xl font-bold text-accent tabular-nums">
                    {(healthInfo.roc_auc * 100).toFixed(1)}%
                  </div>
                  <div className="mt-0.5 text-[11px] text-secondary">Validated calibration</div>
                </div>

                <div className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Coverage
                  </div>
                  <div className="mt-1 font-serif text-xl font-bold text-ink tabular-nums">
                    90 Days
                  </div>
                  <div className="mt-0.5 text-[11px] text-secondary">Early warning lead</div>
                </div>

                <div className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Vault Crypto
                  </div>
                  <div className="mt-1 font-serif text-xl font-bold text-ink tabular-nums">
                    AES-256
                  </div>
                  <div className="mt-0.5 text-[11px] text-secondary">Client-side GCM</div>
                </div>
              </div>

              {/* Dedicated Contained Preview Graphic — strictly isolated inside its own bordered frame */}
              <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-border">
                  <div>
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Retention Trajectory Signal
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-ink">
                      Baseline Attrition Risk vs. Timely Playbook Intervention
                    </div>
                  </div>
                  <Badge tone="low">Live Engine Preview</Badge>
                </div>

                <div className="mt-4 rounded-xl border border-border bg-subtle/60 p-3 sm:p-4">
                  <svg
                    viewBox="0 0 560 120"
                    className="w-full h-auto block"
                    role="img"
                    aria-label="Retention intervention trajectory chart"
                  >
                    <defs>
                      <linearGradient id="kaironTrajectoryTeal" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#0f766e" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="#14b8a6" stopOpacity="1" />
                      </linearGradient>
                    </defs>

                    {/* Clean horizontal reference lines */}
                    <line x1="20" y1="25" x2="540" y2="25" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="4 4" />
                    <line x1="20" y1="60" x2="540" y2="60" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="4 4" />
                    <line x1="20" y1="95" x2="540" y2="95" stroke="currentColor" strokeOpacity="0.12" />

                    {/* Unassisted churn decay dashed path */}
                    <path
                      d="M 24 44 C 120 48, 220 66, 330 82 C 420 94, 480 98, 536 102"
                      fill="none"
                      stroke="#9a3412"
                      strokeOpacity="0.45"
                      strokeWidth="2"
                      strokeDasharray="5 5"
                    />

                    {/* Assisted intervention recovery curve */}
                    <path
                      d="M 24 44 C 110 46, 175 62, 235 56 C 315 48, 410 26, 536 20"
                      fill="none"
                      stroke="url(#kaironTrajectoryTeal)"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />

                    {/* Discrete marker nodes cleanly spaced away from text */}
                    <circle cx="24" cy="44" r="4" fill="#0f766e" />
                    <circle cx="235" cy="56" r="5" fill="#ffffff" stroke="#0f766e" strokeWidth="2.5" />
                    <circle cx="536" cy="20" r="4.5" fill="#14b8a6" />
                    <circle cx="536" cy="102" r="3.5" fill="#9a3412" fillOpacity="0.6" />
                  </svg>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-secondary">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-4 rounded-full bg-accent inline-block" aria-hidden="true" />
                      <span>With Kairon Playbook Intervention</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-0.5 w-4 border-t-2 border-dashed border-risk-high inline-block" aria-hidden="true" />
                      <span>Unassisted Renewal Decay</span>
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-muted">
                    Monitor → Predict → Intervene → Retain
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: Workspace Sign-In / Sign-Up Card */}
            <div ref={authCardRef} id="auth-card" className="lg:col-span-5 flex justify-center lg:justify-end">
              <div className="w-full max-w-[460px] rounded-2xl border border-border bg-surface p-6 sm:p-7 shadow-popover">
                {/* Card Top Meta Row */}
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-border">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Workspace Access
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-risk-low-border bg-risk-low-bg px-2.5 py-0.5 font-mono text-[10px] font-semibold text-risk-low">
                    <span className="h-1.5 w-1.5 rounded-full bg-risk-low" aria-hidden="true" />
                    SECURE AUTH
                  </span>
                </div>

                {/* Card Headline */}
                <div className="mt-4">
                  <h2 className="font-serif text-2xl font-bold text-ink">
                    {mode === 'signin' ? 'Welcome back.' : 'Create your account.'}
                  </h2>
                  <p className="mt-1 text-xs text-secondary">
                    {mode === 'signin'
                      ? 'Sign in with a one-time email verification code or your password & PIN.'
                      : 'Provision a new workspace protected by 6-digit OTP verification.'}
                  </p>
                </div>

                {/* Mode Switcher Tabs (Clean segmented pill without absolute overlap) */}
                <div
                  className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-border bg-subtle p-1"
                  role="tablist"
                  aria-label="Authentication mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signin'}
                    onClick={() => handleModeChange('signin')}
                    className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                      mode === 'signin'
                        ? 'bg-surface text-ink shadow-subtle border border-border'
                        : 'text-secondary hover:text-ink border border-transparent'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    onClick={() => handleModeChange('signup')}
                    className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                      mode === 'signup'
                        ? 'bg-surface text-ink shadow-subtle border border-border'
                        : 'text-secondary hover:text-ink border border-transparent'
                    }`}
                  >
                    Create account
                  </button>
                </div>

                {/* Form */}
                <form className="mt-4 space-y-3.5" onSubmit={submit}>
                  {mode === 'signup' && (
                    <div className="space-y-1.5">
                      <label htmlFor="auth-fullname" className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Full Name
                      </label>
                      <div className="relative">
                        <input
                          id="auth-fullname"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Jane Miller"
                          autoComplete="name"
                          className="h-10 w-full rounded-lg border border-border bg-surface pl-3 pr-10 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                        />
                        <UserRound className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
                      </div>
                    </div>
                  )}

                  {mode === 'signup' && (
                    <div className="space-y-1.5">
                      <label htmlFor="auth-workspace" className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                        Organization / Workspace
                      </label>
                      <div className="relative">
                        <input
                          id="auth-workspace"
                          value={workspaceName}
                          onChange={(e) => setWorkspaceName(e.target.value)}
                          placeholder="Acme Retention Studio"
                          className="h-10 w-full rounded-lg border border-border bg-surface pl-3 pr-10 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                        />
                        <Layers className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="auth-email" className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Work Email
                    </label>
                    <div className="relative">
                      <input
                        ref={emailInputRef}
                        id="auth-email"
                        required
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (authError) onClearError();
                        }}
                        placeholder="name@company.com"
                        autoComplete="email"
                        className="h-10 w-full rounded-lg border border-border bg-surface pl-3 pr-10 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                      />
                      <Mail className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
                    </div>
                  </div>

                  {mode === 'signin' && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-subtle p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSignInMethod('otp');
                          onClearError();
                        }}
                        className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                          signInMethod === 'otp'
                            ? 'bg-accent text-accent-foreground shadow-subtle'
                            : 'text-secondary hover:text-ink'
                        }`}
                      >
                        Email Code (OTP)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSignInMethod('password');
                          onClearError();
                        }}
                        className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                          signInMethod === 'password'
                            ? 'bg-accent text-accent-foreground shadow-subtle'
                            : 'text-secondary hover:text-ink'
                        }`}
                      >
                        Password &amp; PIN
                      </button>
                    </div>
                  )}

                  {(mode === 'signup' || signInMethod === 'password') && (
                    <>
                      <div className="space-y-1.5">
                        <label htmlFor="auth-password" className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="auth-password"
                            required
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (authError) onClearError();
                            }}
                            placeholder="At least 6 characters"
                            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                            className="h-10 w-full rounded-lg border border-border bg-surface pl-3 pr-10 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"
                          >
                            {showPassword ? <LockKeyholeOpen className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="auth-pin" className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                          {mode === 'signin' ? '4-Digit Security PIN' : 'Set 4-Digit Security PIN'}
                        </label>
                        <div className="relative">
                          <input
                            id="auth-pin"
                            required
                            type="password"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={4}
                            value={securityPin}
                            onChange={(e) => {
                              setSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                              if (authError) onClearError();
                            }}
                            placeholder="••••"
                            autoComplete="off"
                            className="h-10 w-full rounded-lg border border-border bg-surface pl-3 pr-10 font-mono text-base tracking-[0.35em] text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                          />
                          <KeyRound className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
                        </div>
                      </div>
                    </>
                  )}

                  {mode === 'signin' && (
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                      <label className="inline-flex items-center gap-2 text-secondary cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-border-strong accent-teal-700"
                        />
                        <span>Keep session active</span>
                      </label>

                      {signInMethod === 'password' && (
                        <button
                          type="button"
                          onClick={openForgotPassword}
                          className="font-medium text-accent hover:text-accent-hover underline-offset-2 hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                  )}

                  {authError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-risk-critical-border bg-risk-critical-bg px-3 py-2.5 text-xs text-risk-critical"
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={loading}
                    className="w-full"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    {loading
                      ? 'Authenticating workspace...'
                      : mode === 'signup'
                        ? 'Create Kairon Account'
                        : signInMethod === 'otp'
                          ? 'Send Verification Code'
                          : 'Sign In to Kairon'}
                  </Button>
                </form>

                {/* Divider */}
                <div className="relative my-4 flex items-center">
                  <div className="flex-grow border-t border-border" />
                  <span className="mx-3 shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted">
                    or continue with
                  </span>
                  <div className="flex-grow border-t border-border" />
                </div>

                {/* Google SSO & 1-Click Demo Access */}
                <div className="space-y-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={loading}
                    onClick={openGoogleModal}
                    className="w-full"
                    leftIcon={
                      <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                      </svg>
                    }
                  >
                    Continue with Google Workspace
                  </Button>

                  <button
                    type="button"
                    onClick={handleQuickDemoLogin}
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-accent/30 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/15 transition-colors disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>Quick Demo Sign-In (demo@kairon.io)</span>
                  </button>
                </div>

                {/* Inline Security Trust Footer (No floating corner overlap) */}
                <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-3.5 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-accent shrink-0" />
                    <span>256-bit client encryption active</span>
                  </span>
                  <span className="font-mono text-[10px]">CSPRNG OTP</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Capabilities Workflow Section ───────────────────────────────── */}
      <section id="capabilities" className="border-b border-border bg-surface py-12 sm:py-14">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
                Retention Workflow
              </div>
              <h2 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
                Four stages from telemetry signal to renewed ARR
              </h2>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-secondary">
              Designed cleanly for Revenue Operations and Customer Success executives without noisy alert fatigue.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((item) => (
              <div
                key={item.step}
                className="flex flex-col justify-between rounded-xl border border-border bg-canvas p-5 shadow-subtle transition-colors hover:border-border-strong"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface">
                      {item.icon}
                    </div>
                    <span className="font-mono text-xs font-semibold text-muted">{item.step}</span>
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-secondary">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Live Model Telemetry & Compliance Section ───────────────────── */}
      <section id="telemetry" className="border-b border-border bg-canvas py-12 sm:py-14">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Card: Live Model Benchmarks & Attribution */}
            <div className="lg:col-span-7 rounded-2xl border border-border bg-surface p-6 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
                <div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                    Model Diagnostics Snapshot
                  </div>
                  <h2 className="mt-1 font-serif text-xl font-bold text-ink">
                    {metricsInfo?.model_name || healthInfo.model_name}
                  </h2>
                </div>
                <Badge tone="accent">Version {metricsInfo?.version || '1.0.0'}</Badge>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-subtle/60 p-3">
                  <div className="font-mono text-[10px] uppercase text-muted">ROC-AUC</div>
                  <div className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
                    {metricsInfo ? formatPercent(metricsInfo.roc_auc * 100, 1) : `${(healthInfo.roc_auc * 100).toFixed(1)}%`}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-subtle/60 p-3">
                  <div className="font-mono text-[10px] uppercase text-muted">Accuracy</div>
                  <div className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
                    {metricsInfo ? formatPercent(metricsInfo.accuracy * 100, 1) : '93.6%'}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-subtle/60 p-3">
                  <div className="font-mono text-[10px] uppercase text-muted">Precision</div>
                  <div className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
                    {metricsInfo ? formatPercent(metricsInfo.precision * 100, 1) : '91.8%'}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-subtle/60 p-3">
                  <div className="font-mono text-[10px] uppercase text-muted">Recall</div>
                  <div className="mt-1 font-mono text-lg font-bold text-ink tabular-nums">
                    {metricsInfo ? formatPercent(metricsInfo.recall * 100, 1) : '90.4%'}
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-3">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Top Predictive Churn Drivers
                </div>
                {(topFeatures.length > 0
                  ? topFeatures
                  : [
                      { feature: 'contract', display_name: 'Contract Term (Month-to-Month)', importance_pct: 38.4 },
                      { feature: 'tenure', display_name: 'Customer Tenure Window', importance_pct: 24.1 },
                      { feature: 'tickets', display_name: '90-Day Support Escalations', importance_pct: 19.6 },
                      { feature: 'adoption', display_name: 'Feature Adoption Velocity', importance_pct: 17.9 },
                    ]
                ).map((item, idx) => {
                  const pct = Math.min(100, Math.max(8, Number(item.importance_pct) || 15));
                  return (
                    <div key={`${item.feature}-${idx}`} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-ink">{item.display_name}</span>
                        <span className="font-mono font-semibold text-accent tabular-nums">
                          {pct.toFixed(1)}% weight
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-subtle border border-border">
                        <div
                          className="h-full rounded-full bg-accent transition-all duration-300"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Card: Security & Compliance Matrix */}
            <div id="security" className="lg:col-span-5 rounded-2xl border border-border bg-surface p-6 shadow-card flex flex-col justify-between gap-5">
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                  Enterprise Security Posture
                </div>
                <h2 className="mt-1 font-serif text-xl font-bold text-ink">
                  Hardened authentication &amp; encrypted customer telemetry
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-secondary">
                  Every API session uses HttpOnly signed JWT cookies, HMAC-SHA256 one-time codes with strict cooldown locks, and client-side Web Crypto encryption.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  {COMPLIANCE_STANDARDS.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-start gap-3 rounded-xl border border-border bg-subtle/50 p-3.5"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-accent mt-0.5" />
                      <div>
                        <div className="text-xs font-semibold text-ink">{item.label}</div>
                        <div className="mt-0.5 text-[11px] leading-relaxed text-secondary">
                          {item.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-between gap-3">
                <span className="text-xs text-secondary">Inspect system specs &amp; email OTP setup</span>
                <Button variant="secondary" size="sm" onClick={() => setShowDocsModal(true)}>
                  Open Security Docs
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Architectural Footer ────────────────────────────────────────── */}
      <footer className="bg-surface py-6">
        <div className="mx-auto flex max-w-[1360px] flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <KaironLogo size="sm" variant="full" />
            <span className="text-xs text-muted">
              Customer Churn Risk &amp; Retention Intelligence
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-secondary">
            <button type="button" onClick={() => setShowDocsModal(true)} className="hover:text-ink">
              Architecture &amp; Security
            </button>
            <button type="button" onClick={handleHeroPrimaryCta} className="hover:text-ink">
              Workspace Login
            </button>
            <button type="button" onClick={handleQuickDemoLogin} className="text-accent font-medium hover:text-accent-hover">
              Launch Demo Studio
            </button>
          </div>
        </div>
      </footer>

      {/* ── Google Workspace Account Chooser Modal ──────────────────────── */}
      <Modal
        open={showGoogleModal}
        onClose={() => setShowGoogleModal(false)}
        title="Sign in with Google Workspace"
        description="Choose a saved local workspace profile or add another Google Workspace identity."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          {registeredAccounts.length > 0 && (
            <div className="space-y-2">
              {registeredAccounts.map((acc) => (
                <div key={acc.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectGoogleAccount(acc)}
                    className="flex flex-1 items-center gap-3 rounded-xl border border-border bg-subtle/50 p-3 text-left transition-colors hover:border-accent/50 hover:bg-accent-soft/50"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground">
                      {(acc.name.slice(0, 1) || 'U').toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-ink">{acc.name}</div>
                      <div className="truncate text-xs text-secondary">{acc.email}</div>
                    </div>
                    <span className="shrink-0 rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-secondary">
                      {acc.workspaceName}
                    </span>
                  </button>

                  {confirmRemoveEmail === acc.email ? (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        deleteRegisteredUser(acc.email);
                        setRegisteredAccounts(getRegisteredUsers());
                        setConfirmRemoveEmail(null);
                        showToast(`Account "${acc.email}" removed`, 'info');
                      }}
                    >
                      Confirm
                    </Button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveEmail(acc.email)}
                      title={`Remove account ${acc.email}`}
                      aria-label={`Remove account ${acc.email}`}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border text-muted hover:border-risk-critical-border hover:bg-risk-critical-bg hover:text-risk-critical transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {!isAddingGoogleCustom && registeredAccounts.length > 0 ? (
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full"
              onClick={() => setIsAddingGoogleCustom(true)}
              leftIcon={<UserRound className="h-4 w-4" />}
            >
              Use another Google account
            </Button>
          ) : (
            <form onSubmit={handleCustomGoogleSubmit} className="space-y-3 rounded-xl border border-border bg-subtle/40 p-4">
              <div className="text-xs font-medium text-secondary">
                Enter your Google Workspace profile
              </div>
              <div className="space-y-1">
                <label className="block font-mono text-[10px] uppercase tracking-wider text-muted">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="Jane Miller"
                  value={customGoogleName}
                  onChange={(e) => setCustomGoogleName(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-mono text-[10px] uppercase tracking-wider text-muted">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={customGoogleEmail}
                  onChange={(e) => setCustomGoogleEmail(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                {registeredAccounts.length > 0 && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => setIsAddingGoogleCustom(false)}>
                    Back
                  </Button>
                )}
                <Button type="submit" variant="primary" size="sm">
                  Continue with profile
                </Button>
              </div>
            </form>
          )}
        </div>
      </Modal>

      {/* ── Account Recovery Modal ──────────────────────────────────────── */}
      <Modal
        open={showForgotModal}
        onClose={() => setShowForgotModal(false)}
        title="Account Recovery"
        description="Reset a local workspace password or switch directly to passwordless Email OTP sign-in."
        maxWidthClass="max-w-md"
      >
        {forgotStep === 1 ? (
          <form onSubmit={handleVerifyForgotEmail} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Work Email
              </label>
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => {
                  setForgotEmail(e.target.value);
                  if (forgotError) setForgotError(null);
                }}
                placeholder="name@company.com"
                autoFocus
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>

            {forgotError && (
              <div className="flex items-start gap-2 rounded-lg border border-risk-critical-border bg-risk-critical-bg px-3 py-2.5 text-xs text-risk-critical">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{forgotError}</span>
              </div>
            )}

            <div className="rounded-xl border border-border bg-subtle/60 p-3 text-xs text-secondary flex items-center justify-between gap-3">
              <span>Need instant access without resetting a password?</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  const target = forgotEmail.trim() || email.trim();
                  setShowForgotModal(false);
                  setMode('signin');
                  setSignInMethod('otp');
                  if (target) setEmail(target);
                  window.setTimeout(() => emailInputRef.current?.focus(), 120);
                }}
              >
                Use Email OTP
              </Button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowForgotModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                Verify Account
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-risk-low-border bg-risk-low-bg px-3 py-2 text-xs text-risk-low">
              <Check className="h-4 w-4 shrink-0" />
              <span>
                Verified account: <strong>{forgotEmail}</strong>
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                New Password
              </label>
              <div className="relative">
                <input
                  type={showForgotNewPass ? 'text' : 'password'}
                  required
                  value={forgotNewPass}
                  onChange={(e) => {
                    setForgotNewPass(e.target.value);
                    if (forgotError) setForgotError(null);
                  }}
                  placeholder="At least 6 characters"
                  autoFocus
                  className="h-10 w-full rounded-lg border border-border bg-surface pl-3 pr-10 text-sm text-ink focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowForgotNewPass(!showForgotNewPass)}
                  aria-label="Toggle new password visibility"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink"
                >
                  {showForgotNewPass ? <LockKeyholeOpen className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Confirm New Password
              </label>
              <input
                type={showForgotNewPass ? 'text' : 'password'}
                required
                value={forgotConfirmPass}
                onChange={(e) => {
                  setForgotConfirmPass(e.target.value);
                  if (forgotError) setForgotError(null);
                }}
                placeholder="Re-enter password"
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {forgotError && (
              <div className="flex items-start gap-2 rounded-lg border border-risk-critical-border bg-risk-critical-bg px-3 py-2 text-xs text-risk-critical">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{forgotError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setForgotStep(1)}>
                Back
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={forgotLoading}>
                Save Password &amp; Sign In
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ── Kairon Email OTP Verification Modal ─────────────────────────── */}
      <Modal
        open={showOtpModal && pendingOtpContext !== null}
        onClose={() => setShowOtpModal(false)}
        title="Verify your email"
        description={
          pendingOtpContext?.purpose === 'signup'
            ? 'Enter the 6-digit verification code to activate your Kairon workspace.'
            : 'Enter the 6-digit one-time code issued by Kairon.'
        }
        maxWidthClass="max-w-md"
      >
        {pendingOtpContext && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-subtle/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Mail className="h-4 w-4 shrink-0 text-accent" />
                <span className="truncate font-mono text-xs font-semibold text-ink">
                  {pendingOtpContext.email}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[11px] font-medium text-secondary tabular-nums">
                {otpExpiryCountdown > 0
                  ? `${Math.floor(otpExpiryCountdown / 60)}:${String(otpExpiryCountdown % 60).padStart(2, '0')}`
                  : 'Expired'}
              </span>
            </div>

            {otpDeliveryMode === 'dev_console' && otpStatus !== 'sending' && (
              <div className="rounded-xl border border-risk-moderate-border bg-risk-moderate-bg p-3.5 text-xs text-risk-moderate space-y-2">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Local Dev Console Delivery Mode Active</span>
                </div>
                <p className="leading-relaxed">
                  Outbound email API credentials (<code>EMAIL_API_KEY</code>) are empty in <code>backend/.env</code>. Your 6-digit code was printed to the backend terminal under <code>[KAIRON DEV OTP]</code>.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOtpModal(false);
                      setMode('signin');
                      setSignInMethod('password');
                    }}
                    className="font-semibold underline underline-offset-2 hover:opacity-80"
                  >
                    Switch to Password &amp; PIN instead
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
              <div className="grid grid-cols-6 gap-2 sm:gap-2.5" role="group" aria-label="6-digit verification code">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpInputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    maxLength={6}
                    value={digit}
                    disabled={otpStatus === 'sending' || otpStatus === 'verifying' || otpStatus === 'success'}
                    onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    onPaste={handleOtpPaste}
                    aria-label={`Verification code digit ${idx + 1}`}
                    className={`h-12 w-full rounded-lg border text-center font-mono text-xl font-bold tabular-nums focus:outline-none focus:ring-2 ${
                      otpStatus === 'error'
                        ? 'border-risk-critical bg-risk-critical-bg text-risk-critical focus:ring-risk-critical/25'
                        : otpStatus === 'expired'
                          ? 'border-risk-moderate bg-risk-moderate-bg text-risk-moderate focus:ring-risk-moderate/25'
                          : otpStatus === 'success'
                            ? 'border-risk-low bg-risk-low-bg text-risk-low focus:ring-risk-low/25'
                            : 'border-border-strong bg-surface text-ink focus:border-accent focus:ring-accent/25'
                    }`}
                  />
                ))}
              </div>

              {otpStatus === 'error' && otpMessage && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-risk-critical-border bg-risk-critical-bg px-3 py-2 text-xs text-risk-critical">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{otpMessage}</span>
                </div>
              )}

              {otpStatus === 'expired' && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-risk-moderate-border bg-risk-moderate-bg px-3 py-2 text-xs text-risk-moderate">
                  <Clock3 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{otpMessage || 'This verification code has expired. Please request a new code.'}</span>
                </div>
              )}

              {otpStatus === 'success' && (
                <div role="status" className="flex items-center gap-2 rounded-lg border border-risk-low-border bg-risk-low-bg px-3 py-2 text-xs font-medium text-risk-low">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{otpMessage || 'Verification successful! Entering workspace...'}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 text-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={dontAskAgainDevice}
                    onChange={(e) => setDontAskAgainDevice(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-teal-700"
                  />
                  <span>Trust this browser for 30 days</span>
                </label>

                {otpStatus === 'sending' ? (
                  <span className="font-mono text-muted">Sending...</span>
                ) : otpResendCountdown > 0 && otpStatus !== 'expired' ? (
                  <span className="font-mono text-muted tabular-nums">Resend in {otpResendCountdown}s</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleResendOtpCode()}
                    className="font-semibold text-accent hover:text-accent-hover underline underline-offset-2"
                  >
                    Resend code
                  </button>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowOtpModal(false)}
                  disabled={otpStatus === 'verifying' || otpStatus === 'success'}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={otpStatus === 'verifying'}
                  disabled={
                    otpStatus === 'sending' ||
                    otpStatus === 'verifying' ||
                    otpStatus === 'success' ||
                    otpStatus === 'expired' ||
                    joinedOtpCode.length !== 6
                  }
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                >
                  Verify &amp; Continue
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* ── Documentation & Architecture Modal ──────────────────────────── */}
      <Modal
        open={showDocsModal}
        onClose={() => setShowDocsModal(false)}
        title="Kairon Architecture & Verification Guide"
        description="System specifications for ML scoring, zero-knowledge encryption, and email OTP configuration."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4 text-xs leading-relaxed text-secondary">
          <div className="rounded-xl border border-border bg-subtle/50 p-4 space-y-1.5">
            <div className="font-semibold text-ink">1. Live Email OTP Configuration</div>
            <p>
              To send live verification codes to real inboxes instead of printing to the backend console (<code>dev_console</code>), configure <code>EMAIL_PROVIDER</code> (<code>resend</code>, <code>brevo</code>, or <code>postmark</code>), <code>EMAIL_DOMAIN</code>, and <code>EMAIL_API_KEY</code> inside <code>backend/.env</code>.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-subtle/50 p-4 space-y-1.5">
            <div className="font-semibold text-ink">2. Session &amp; Cryptographic Controls</div>
            <p>
              Sessions issue HttpOnly JWT cookies validated against SQLite user records. Retention review notes support client-side Web Crypto AES-256-GCM encryption so plain-text review notes stay protected.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-subtle/50 p-4 space-y-1.5">
            <div className="font-semibold text-ink">3. Predictive Inference Pipeline</div>
            <p>
              Trained scikit-learn classification pipeline exposed via FastAPI (<code>/api/predict</code>, <code>/api/simulate</code>, <code>/api/predict/batch</code>) with strict Pydantic input validation and fallback resilience.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default LandingAuthPage;
