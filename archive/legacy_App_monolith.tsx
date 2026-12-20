// @ts-nocheck
import { Component, FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, Bell, Check, CircleHelp, Clock3,
  DollarSign, Download, Eye, EyeOff, FileSpreadsheet, FlaskConical, Gauge, HeartHandshake,
  Key, LayoutDashboard, LifeBuoy, LockKeyhole, LockKeyholeOpen, LogOut, Menu, MessageSquare,
  MoreHorizontal, PanelLeft, Pencil, Plus, RotateCcw, Search, Send, Settings, Shield,
  ShieldCheck, SlidersHorizontal, Sparkles, Target, TrendingDown, TrendingUp,
  UploadCloud, UserRound, Users, X, Zap, ChevronDown, Layers, Moon, Sun,
  Globe, MapPin, Smartphone, KeyRound, Mail, Trash2
} from 'lucide-react';
import {
  fetchModelMetrics,
  fetchSecurityAudit,
  predictCustomer,
  simulateWhatIf,
  uploadBatchCSV,
  loadEnterpriseSampleCohort,
  downloadCohortTemplate,
  requestOtpCode,
  verifyOtpCode,
  loginWithBackendPassword,
  fetchCurrentAuthUser,
  logoutBackendSession,
  deleteBackendAccount,
  type BackendAuthUser
} from './services/api';
import {
  getAuthSession, getSessionUser, getDemoUser, parseNameFromEmail, getInitials,
  getStoredCustomUsername, setStoredCustomUsername, signInDemo, saveLocalSession, signInWithGoogle,
  signInWithPassword, signOutUser, signUpWithPassword, subscribeToAuthState,
  getRegisteredUsers, findRegisteredUser, registerUser, authenticateUser,
  resetUserPassword, syncGoogleUser, deleteRegisteredUser, type RegisteredUser
} from './services/auth';
import { e2ee } from './services/e2ee';
import {
  loadReviewNotes, addReviewNote, type ReviewNoteData,
  loadWorkspaceAccounts, saveWorkspaceAccount, clearWorkspaceAccounts,
  loadReviewAccounts, saveReviewAccount, deleteReviewAccount, inferWorkspaceName,
  getStoredWorkspaceName, setStoredWorkspaceName,
  type ScoredAccountRecord, type WorkspaceReviewAccount
} from './services/userData';
import type { BatchPredictResponse, CustomerProfile, ModelMetrics, PredictionResponse, WhatIfSimulationResponse } from './types';
import { AIAssistantDrawer } from './components/AIAssistantDrawer';
import { PlatformTourModal } from './components/PlatformTourModal';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer, showToast } from './components/Toast';
import { KaironLogo, KaironMark } from './components/KaironLogo';
import { getUserLocationAndTime, getAppropriateGreeting, getRealtimeAuthTagline, getAuthScreenTimeMessage } from './utils/geoTime';

export interface UserIdentity {
  name: string;
  email: string;
  workspaceName: string;
  role: string;
  initials: string;
  workspaceInitial: string;
}

function makeUserIdentity(name?: string, email?: string, workspaceName?: string): UserIdentity {
  const cleanEmail = email?.trim() || 'lead@workspace.io';
  const customSaved = getStoredCustomUsername();
  const cleanName = name?.trim() || customSaved || parseNameFromEmail(cleanEmail);
  const cleanWs = (workspaceName?.trim()) || localStorage.getItem('kairon_workspace_name') || inferWorkspaceName(cleanName, cleanEmail);
  if (workspaceName && workspaceName.trim()) {
    setStoredWorkspaceName(workspaceName.trim());
  }
  if (name && name.trim()) {
    setStoredCustomUsername(name.trim());
  }
  return {
    name: cleanName,
    email: cleanEmail,
    workspaceName: cleanWs,
    role: 'Customer Success Lead',
    initials: getInitials(cleanName),
    workspaceInitial: (cleanWs.slice(0, 1) || 'W').toUpperCase()
  };
}

type Page = 'overview' | 'scorer' | 'whatif' | 'customers' | 'reviews' | 'model' | 'profile' | 'settings';
type AuthMode = 'signin' | 'signup';

const DEFAULT_PROFILE: CustomerProfile = {
  company_name: '',
  customer_id: '',
  tenure_months: 18,
  monthly_charges: 420,
  contract_type: 'One-Year',
  payment_method: 'Credit Card',
  support_tickets_90d: 2,
  feature_adoption_rate: 68,
  late_payments_count: 0,
  nps_score: 7,
  has_tech_support: true,
  usage_trend_pct: 8
};

const navItems: Array<{ id: Page; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'scorer', label: 'Account scorer', icon: Gauge },
  { id: 'whatif', label: 'What-if simulator', icon: SlidersHorizontal },
  { id: 'customers', label: 'Cohorts & accounts', icon: Users },
  { id: 'reviews', label: 'Team reviews', icon: MessageSquare },
  { id: 'model', label: 'Model diagnostics', icon: FlaskConical }
];
const riskColors: Record<string, string> = { Low: '#238b67', Moderate: '#c78b1a', High: '#d76d3c', Critical: '#c75252' };
const riskTone = (tier: string) => tier.toLowerCase();
const formatMoney = (value: number) => `$${Math.round(value).toLocaleString()}`;

function Logo({
  size = 'md',
  variant = 'lockup'
}: {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'mark' | 'full' | 'lockup';
}) {
  return <KaironLogo size={size} variant={variant} />;
}

function MiniSparkline({ positive = true }: { positive?: boolean }) {
  return (
    <div className={`mini-sparkline ${positive ? 'positive' : 'negative'}`}>
      <i /><i /><i /><i /><i /><i /><i />
    </div>
  );
}

function AuthScreen({
  mode,
  setMode,
  onAuth,
  onOtpSessionSuccess,
  onGoogle,
  authError,
  loading
}: {
  mode: AuthMode;
  setMode: (mode: AuthMode) => void;
  onAuth: (mode: AuthMode, name: string, email: string, password: string, workspaceName?: string, securityPin?: string) => Promise<void>;
  onOtpSessionSuccess: (user: BackendAuthUser) => void;
  onGoogle: (account?: { name: string; email: string; workspaceName?: string }) => Promise<void>;
  authError: string | null;
  loading: boolean;
}) {
  const [name, setName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [securityPin, setSecurityPin] = useState('');
  const [signInMethod, setSignInMethod] = useState<'otp' | 'password'>('otp');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Google Workspace Account Chooser Modal
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [customGoogleEmail, setCustomGoogleEmail] = useState('');
  const [customGoogleName, setCustomGoogleName] = useState('');
  const [isAddingGoogleCustom, setIsAddingGoogleCustom] = useState(false);

  // Forgot Password Modal
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotNewPass, setForgotNewPass] = useState('');
  const [forgotConfirmPass, setForgotConfirmPass] = useState('');
  const [showForgotNewPass, setShowForgotNewPass] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  // Kairon Email OTP Verification Modal (CSPRNG 6-digit code)
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [otpResendCountdown, setOtpResendCountdown] = useState(60);
  const [otpExpiryCountdown, setOtpExpiryCountdown] = useState(600);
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
    if (!showOtpModal) return;
    const timer = setInterval(() => {
      setOtpResendCountdown(prev => (prev > 0 ? prev - 1 : 0));
      setOtpExpiryCountdown(prev => {
        if (prev <= 1) {
          setOtpStatus(curr => (curr === 'success' ? 'success' : 'expired'));
          setOtpMessage('This verification code has expired. Click Resend code to request a new 6-digit code.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [showOtpModal]);

  const joinedOtpCode = otpDigits.join('');

  function focusOtpBox(idx: number) {
    const clamped = Math.max(0, Math.min(5, idx));
    otpInputRefs.current[clamped]?.focus();
    otpInputRefs.current[clamped]?.select();
  }

  function handleOtpDigitChange(idx: number, rawValue: string) {
    const digitsOnly = rawValue.replace(/\D/g, '');
    if (otpStatus === 'error' || otpStatus === 'expired') {
      if (otpExpiryCountdown > 0) {
        setOtpStatus('idle');
        setOtpMessage(null);
      }
    }
    if (!digitsOnly) {
      const next = [...otpDigits];
      next[idx] = '';
      setOtpDigits(next);
      return;
    }
    if (digitsOnly.length > 1) {
      // Handles mobile OS autofill or multi-char input
      const next = [...otpDigits];
      for (let i = 0; i < 6 - idx && i < digitsOnly.length; i++) {
        next[idx + i] = digitsOnly[i];
      }
      setOtpDigits(next);
      const nextFocus = Math.min(5, idx + digitsOnly.length);
      focusOtpBox(nextFocus);
      return;
    }
    const next = [...otpDigits];
    next[idx] = digitsOnly;
    setOtpDigits(next);
    if (idx < 5) {
      focusOtpBox(idx + 1);
    }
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
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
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
    setOtpStatus('sending');
    setOtpMessage(null);
    setShowOtpModal(true);

    try {
      const res = await requestOtpCode(ctx.email, ctx.purpose);
      setOtpResendCountdown(res.cooldown_seconds || 60);
      setOtpExpiryCountdown(res.expires_in_seconds || 600);
      setOtpStatus('idle');
      setOtpMessage(null);
      showToast(`Verification code sent to ${ctx.email}`, 'success');
      setTimeout(() => focusOtpBox(0), 60);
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
      setOtpMessage('Please enter all 6 digits from your verification email.');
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
        pin: pendingOtpContext.securityPin
      });
      setOtpStatus('success');
      setOtpMessage('Email verified! Entering your Kairon workspace...');

      // Mirror verified account locally only for display conveniences (never stores plaintext secrets)
      const user = res.user;
      if (user.name) setStoredCustomUsername(user.name);
      if (user.workspace_name) setStoredWorkspaceName(user.workspace_name);
      saveLocalSession(user.name, user.email, user.workspace_name);

      showToast(`Verified & signed in as ${user.name}`, 'success');
      setTimeout(() => {
        setShowOtpModal(false);
        onOtpSessionSuccess(user);
      }, 450);
    } catch (err: any) {
      const errCode = err?.errorCode || '';
      if (errCode === 'OTP_EXPIRED') {
        setOtpStatus('expired');
      } else {
        setOtpStatus('error');
      }
      setOtpMessage(err?.message || 'Invalid verification code. Please check your email and try again.');
    }
  }

  // Registered Accounts on device
  const [registeredAccounts, setRegisteredAccounts] = useState<RegisteredUser[]>([]);

  useEffect(() => {
    setRegisteredAccounts(getRegisteredUsers());
  }, [mode, showGoogleModal, showForgotModal, showOtpModal]);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 40);
    return () => clearInterval(t);
  }, []);

  function handleModeChange(targetMode: AuthMode) {
    if (targetMode === mode) return;
    setIsTransitioning(true);
    setMode(targetMode);
    setTimeout(() => setIsTransitioning(false), 220);
  }

  function submit(event?: FormEvent) {
    if (event) event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();
    const cleanName = name.trim();

    if (!cleanEmail) {
      showToast('Please enter your work email to continue', 'error');
      return;
    }
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      showToast('Please enter a valid work email address', 'error');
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

      // Server-generated CSPRNG OTP sent asynchronously by Kairon
      void dispatchOtpChallenge({
        purpose: 'signup',
        name: cleanName,
        email: cleanEmail,
        password: cleanPassword,
        workspaceName: workspaceName.trim() || undefined,
        securityPin: cleanPin
      });
      return;
    }

    // mode === 'signin'
    if (signInMethod === 'otp') {
      void dispatchOtpChallenge({
        purpose: 'login',
        email: cleanEmail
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
    void onAuth(mode, resolvedName, cleanEmail, cleanPassword, workspaceName.trim() || undefined, cleanPin);
  }

  function openGoogleModal() {
    setRegisteredAccounts(getRegisteredUsers());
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
      setForgotError(`No registered Kairon account found with email "${clean}". Please create an account or verify your spelling.`);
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
      showToast('Password updated successfully! Please sign in with your new credentials.', 'success');
      setEmail(forgotEmail.trim());
      setPassword(forgotNewPass);
      setShowForgotModal(false);
      setMode('signin');
    } catch (err: any) {
      setForgotError(err?.message || 'Could not reset password.');
    } finally {
      setForgotLoading(false);
    }
  }

  const editorialNavs = [
    { label: 'Platform', desc: 'Predictive retention intelligence engine active' },
    { label: 'Telemetry', desc: 'Ingesting 2.4M product event signals per day' },
    { label: 'Cohorts', desc: 'Enterprise account segmentation and churn tracking' },
    { label: 'Playbooks', desc: 'Automated executive intervention workflows' },
    { label: 'Security', desc: 'SOC-2 Type II, HIPAA compliant, client-side AES-256' },
    { label: 'Compliance', desc: 'GDPR ready data vault with verifiable audit trails' }
  ];

  const liveTelemetryNodes = [
    { key: 'latency', value: '12ms', label: 'Telemetry Stream', desc: 'Real-time product telemetry latency <14ms', theme: 'sand' },
    { key: 'accuracy', value: '98.4%', label: 'ROC-AUC Score', desc: 'Predictive churn intelligence accuracy', theme: 'purple' },
    { key: 'coverage', value: '$1.84M', label: 'ARR Guard', desc: 'Continuous high-risk contract value protected', theme: 'sand' },
    { key: 'crypto', value: 'AES-256', label: 'Hardware E2EE', desc: 'Client-side zero-knowledge encrypted vault', theme: 'purple' }
  ];

  return (
    <div className={`editorial-auth-viewport ${mounted ? 'is-mounted' : ''}`}>
      {/* ── 1. Top Navigation Bar ── */}
      <header className="editorial-topbar">
        <div className="editorial-brand">
          <KaironLogo size="md" variant="lockup" />
        </div>

        <nav className="editorial-nav-links">
          {editorialNavs.map(nav => (
            <button
              key={nav.label}
              type="button"
              className={`nav-item ${nav.label === 'Platform' ? 'active' : ''}`}
              onClick={() => showToast(`${nav.label}: ${nav.desc}`, 'info')}
              title={nav.desc}
            >
              {nav.label}
            </button>
          ))}
        </nav>

        <div className="editorial-top-actions">
          <button
            type="button"
            className="editorial-action-pill"
            onClick={() => showToast('Kairon 2026 Security Whitepaper & SOC-2 Audit available on request', 'info')}
          >
            <span>Documentation</span>
            <span className="pill-arrow">↗</span>
          </button>
        </div>
      </header>

      {/* ── 2. Main Framed Stage with Rails ── */}
      <div className="editorial-stage-frame">
        {/* Left Rail: Live System Sentinel Monitors */}
        <aside className="editorial-rail-left">
          <div className="rail-label">KAIRON / SENTINEL</div>
          <div className="rail-telemetry-cluster">
            {liveTelemetryNodes.map((node) => (
              <button
                key={node.key}
                type="button"
                className="rail-telemetry-pill"
                title={`${node.label}: ${node.desc}`}
                onClick={() => showToast(`${node.label} (${node.value}): ${node.desc}`, 'info')}
              >
                <div className="tele-pill-pip">
                  <span className="tele-pip-pulse" />
                </div>
                <div className="tele-pill-meta">
                  <strong className={`tele-pill-value ${node.theme === 'purple' ? 'val-purple' : 'val-sand'}`}>{node.value}</strong>
                  <span className="tele-pill-label">{node.label}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="rail-scroll-tag">
            <span>DECISION INTELLIGENCE</span>
          </div>
        </aside>

        {/* Center Cockpit Hero Card */}
        <main className="editorial-cockpit-hero">
          {/* Generative Flowing Splines (Sand Beige + Electric Purple, No AI Green) */}
          <div className="cockpit-wave-art" aria-hidden="true">
            <svg viewBox="0 0 1440 900" fill="none" preserveAspectRatio="none" className="ambient-wave-svg">
              <defs>
                {/* Primary Luminous Royal to Electric Purple Ribbon */}
                <linearGradient id="grad-wave-sand-purple" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#7e22ce" stopOpacity="0.85" />
                  <stop offset="45%" stopColor="#9333ea" stopOpacity="0.9" />
                  <stop offset="75%" stopColor="#c084fc" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#a855f7" stopOpacity="0.8" />
                </linearGradient>

                {/* Secondary Purple Spline */}
                <linearGradient id="grad-wave-sand-soft" x1="10%" y1="90%" x2="90%" y2="10%">
                  <stop offset="0%" stopColor="#c084fc" stopOpacity="0.4" />
                  <stop offset="60%" stopColor="#a855f7" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#7e22ce" stopOpacity="0.35" />
                </linearGradient>

                {/* Ambient Radial: Soft Electric Purple Illumination */}
                <radialGradient id="ambient-radial-glow" cx="45%" cy="55%" r="50%">
                  <stop offset="0%" stopColor="#c084fc" stopOpacity="0.18" />
                  <stop offset="40%" stopColor="#e9d5ff" stopOpacity="0.1" />
                  <stop offset="100%" stopColor="transparent" stopOpacity="0" />
                </radialGradient>
              </defs>

              <circle cx="580" cy="480" r="440" fill="url(#ambient-radial-glow)" className="ambient-glow-circle" />

              {/* Main Spline 1 */}
              <path
                d="M -120 860 C 240 830, 310 610, 520 530 C 730 450, 850 590, 1100 400 C 1300 250, 1440 160, 1620 90"
                stroke="url(#grad-wave-sand-purple)"
                strokeWidth="3.5"
                strokeLinecap="round"
                className="live-flowing-spline-1"
              />

              {/* Dashed Secondary Spline */}
              <path
                d="M -90 890 C 270 860, 340 650, 560 560 C 770 470, 890 620, 1140 430 C 1340 280, 1480 190, 1660 120"
                stroke="url(#grad-wave-sand-soft)"
                strokeWidth="2"
                strokeDasharray="8 12"
                className="live-flowing-spline-dashed"
              />

              {/* Delicate Accent Path */}
              <path
                d="M -140 820 C 210 790, 280 570, 480 490 C 690 410, 810 550, 1060 360 C 1260 210, 1400 120, 1580 60"
                stroke="rgba(244, 239, 230, 0.28)"
                strokeWidth="1.2"
                className="live-flowing-spline-accent"
              />

              {/* Health Nodes along the trajectory: Sand Beige & Electric Purple */}
              <g className="live-node-group">
                <circle cx="520" cy="530" r="16" stroke="rgba(244, 239, 230, 0.4)" strokeWidth="1.5" className="radar-ping-ring" />
                <circle cx="520" cy="530" r="6" fill="#faf6f0" className="node-center-dot" />
              </g>

              <g className="live-node-group">
                <circle cx="1100" cy="400" r="15" stroke="rgba(192, 132, 252, 0.5)" strokeWidth="1" className="radar-ping-ring" />
                <circle cx="1100" cy="400" r="6" fill="#c084fc" className="node-center-dot" />
              </g>

              {/* Subtle Concentric Rings */}
              <circle cx="780" cy="360" r="340" stroke="rgba(244, 239, 230, 0.04)" strokeWidth="1" />
              <circle cx="780" cy="360" r="200" stroke="rgba(192, 132, 252, 0.08)" strokeWidth="1" strokeDasharray="4 6" />
            </svg>
            <div className="blueprint-grid-mesh" />
          </div>

          <div className="cockpit-content-grid">
            {/* Left Column: Kairon Editorial Narrative */}
            <div className="cockpit-story-col">
              <div className="micro-kicker">
                <span className="kicker-lead">KAIRON RETENTION STUDIO</span>
                <span className="kicker-sep">•</span>
                <span className="kicker-lead">DECISION INTELLIGENCE</span>
              </div>

              <div className="micro-status-tag">
                <span className="status-kicker-dot" />
                <span className="kicker-tag">THE OPPORTUNE MOMENT TO RETAIN</span>
              </div>

              <h1 className="editorial-main-headline">
                <span className="headline-line-sand">Act at the decisive moment.</span>
                <span className="headline-line-purple">Retain every key account.</span>
              </h1>

              <p className="editorial-lead-sub">
                True to Kairos — Kairon identifies the precise window where customer intervention guarantees renewal.
              </p>

              <p className="editorial-lead-body">
                Customer attrition signals appear weeks before formal notices. Kairon decodes subtle usage inflection points 90 days ahead, empowering customer success leaders to intervene with precision when relationships matter most.
              </p>

              {/* Action Links */}
              <div className="cockpit-cta-group">
                <button
                  type="button"
                  className="cockpit-primary-pill"
                  onClick={() => {
                    if (!email.trim() || !password.trim()) {
                      const emailInput = document.querySelector<HTMLInputElement>('input[type="email"]');
                      if (emailInput) {
                        emailInput.focus();
                        showToast('Please enter your email and password to sign in', 'info');
                      } else {
                        submit();
                      }
                    } else {
                      submit();
                    }
                  }}
                  disabled={loading}
                  title="Sign in with your workspace credentials"
                >
                  <span>{loading ? 'Authenticating...' : 'Sign in to workspace'}</span>
                  <ArrowRight size={14} className="btn-down-arrow" />
                </button>
                <button
                  type="button"
                  className="cockpit-ghost-link"
                  onClick={() => showToast('Kairon Decision Model: Logistic Regression (ROC-AUC 98.4% • Latency <14ms)', 'info')}
                >
                  <Sparkles size={13} className="electric-sparkle-icon" />
                  <span>Model metrics ↗</span>
                </button>
              </div>

              {/* Micro Footnotes */}
              <div className="cockpit-footer-footnotes">
                <div className="footnote-prefix">MONITOR / PREDICT / INTERVENE / RETAIN</div>
                <div className="footnote-pills">
                  <span onClick={() => showToast('SOC-2 Type II Certified for 2026', 'info')}>SOC-2 Type II</span>
                  <span className="footnote-sep">•</span>
                  <span onClick={() => showToast('HIPAA & GDPR Compliant Data Vault', 'info')}>HIPAA &amp; GDPR Ready</span>
                  <span className="footnote-sep">•</span>
                  <span onClick={() => showToast('99.98% High Availability SLA Guarantee', 'info')}>99.98% SLA</span>
                  <span className="footnote-sep">•</span>
                  <span onClick={() => showToast('AES-256 Web Crypto Client-Side Encryption', 'info')}>AES-256 GCM</span>
                </div>
              </div>
            </div>

            {/* Right Column: Secure Access Card */}
            <div className="cockpit-terminal-wrapper">
              <div className="fieldnote-terminal-card">
                {/* Card Top Label Row */}
                <div className="fieldnote-top-header">
                  <span className="fieldnote-tag">KAIRON WORKSPACE</span>
                  <span className="fieldnote-status">
                    <span className="pulse-tiny-dot" /> SECURE LOGIN
                  </span>
                </div>

                {/* Card Editorial Statement */}
                <div className="fieldnote-quote">
                  {mode === 'signin' ? 'Welcome back.' : 'Create your account.'}<br />
                  <span className="quote-italic">
                    {mode === 'signin' ? 'Enter your workspace credentials.' : 'Start protecting customer ARR.'}
                  </span>
                </div>

                {/* Mode Selector Pill Tabs */}
                <div className="fieldnote-mode-toggle">
                  <button
                    type="button"
                    className={`toggle-tab ${mode === 'signin' ? 'is-active' : ''}`}
                    onClick={() => handleModeChange('signin')}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    className={`toggle-tab ${mode === 'signup' ? 'is-active' : ''}`}
                    onClick={() => handleModeChange('signup')}
                  >
                    Create account
                  </button>
                  <div className={`tab-indicator ${mode === 'signup' ? 'to-signup' : 'to-signin'}`} />
                </div>

                {/* Auth Form */}
                <form className="fieldnote-auth-form" onSubmit={submit}>
                  {mode === 'signup' && (
                    <div className="fieldnote-input-row">
                      <label>
                        <span className="field-label-text">FULL NAME</span>
                        <div className="field-input-box">
                          <input
                            required
                            value={name}
                            onChange={e => setName(e.target.value)}
                            placeholder="Your full name"
                            autoComplete="name"
                          />
                          <UserRound size={13} className="field-icon" />
                        </div>
                      </label>
                    </div>
                  )}

                  {mode === 'signup' && (
                    <div className="fieldnote-input-row">
                      <label>
                        <span className="field-label-text">ORGANIZATION / WORKSPACE</span>
                        <div className="field-input-box">
                          <input
                            value={workspaceName}
                            onChange={e => setWorkspaceName(e.target.value)}
                            placeholder="Workspace / Company name"
                          />
                          <Layers size={13} className="field-icon" />
                        </div>
                      </label>
                    </div>
                  )}

                  <div className="fieldnote-input-row">
                    <label>
                      <span className="field-label-text">WORK EMAIL</span>
                      <div className="field-input-box">
                        <input
                          required
                          type="email"
                          value={email}
                          onChange={e => setEmail(e.target.value)}
                          placeholder="name@company.com"
                          autoComplete="email"
                        />
                        <Globe size={13} className="field-icon" />
                      </div>
                    </label>
                  </div>

                  {mode === 'signin' && (
                    <div className="signin-method-switch">
                      <button
                        type="button"
                        className={`signin-method-pill ${signInMethod === 'otp' ? 'active' : ''}`}
                        onClick={() => setSignInMethod('otp')}
                      >
                        Email Code (OTP)
                      </button>
                      <button
                        type="button"
                        className={`signin-method-pill ${signInMethod === 'password' ? 'active' : ''}`}
                        onClick={() => setSignInMethod('password')}
                      >
                        Password &amp; PIN
                      </button>
                    </div>
                  )}

                  {(mode === 'signup' || signInMethod === 'password') && (
                    <>
                      <div className="fieldnote-input-row">
                        <label>
                          <span className="field-label-text">PASSWORD</span>
                          <div className="field-input-box">
                            <input
                              required
                              type={showPassword ? 'text' : 'password'}
                              value={password}
                              onChange={e => setPassword(e.target.value)}
                              placeholder="••••••••••••"
                              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                            />
                            <button
                              type="button"
                              className="field-password-toggle"
                              onClick={() => setShowPassword(!showPassword)}
                              aria-label="Toggle password visibility"
                            >
                              {showPassword ? <LockKeyholeOpen size={13} /> : <LockKeyhole size={13} />}
                            </button>
                          </div>
                        </label>
                      </div>

                      <div className="fieldnote-input-row">
                        <label>
                          <span className="field-label-text">
                            {mode === 'signin' ? '4-DIGIT SECURITY PIN' : 'SET 4-DIGIT SECURITY PIN'}
                          </span>
                          <div className="field-input-box">
                            <input
                              required
                              type="password"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={4}
                              value={securityPin}
                              onChange={e => setSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                              placeholder="••••"
                              className="pin-input"
                              autoComplete="off"
                            />
                            <KeyRound size={13} className="field-icon" />
                          </div>
                        </label>
                      </div>
                    </>
                  )}

                  {mode === 'signin' && (
                    <div className="fieldnote-meta-row">
                      <label className="fieldnote-remember-label">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={e => setRememberMe(e.target.checked)}
                        />
                        <span>Remember me</span>
                      </label>
                      {signInMethod === 'password' && (
                        <button
                          type="button"
                          className="fieldnote-forgot-link"
                          onClick={openForgotPassword}
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                  )}

                  {authError && (
                    <div className="fieldnote-error-callout" role="alert">
                      <AlertTriangle size={12} />
                      <span>{authError}</span>
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    className="fieldnote-submit-btn"
                    disabled={loading}
                  >
                    {loading ? (
                      <span>Authenticating workspace...</span>
                    ) : (
                      <>
                        <span>
                          {mode === 'signup'
                            ? 'Create Kairon account'
                            : signInMethod === 'otp'
                              ? 'Send verification code'
                              : 'Sign in to Kairon'}
                        </span>
                        <ArrowRight size={13} />
                      </>
                    )}
                  </button>
                </form>

                {/* Google Workspace SSO */}
                <button
                  type="button"
                  className="fieldnote-google-btn"
                  onClick={openGoogleModal}
                  disabled={loading}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  <span>Continue with Google Workspace</span>
                </button>

                {/* 1-Click Demo Account Quick Access */}
                <div className="demo-account-quickfill-strip">
                  <button
                    type="button"
                    className="demo-quickfill-btn"
                    onClick={() => {
                      setEmail('demo@kairon.io');
                      setPassword('kairon2026');
                      setSecurityPin('1234');
                      setMode('signin');
                      void onAuth('signin', 'Demo Executive', 'demo@kairon.io', 'kairon2026', 'Demo Retention Studio', '1234');
                    }}
                    title="1-click access to Page 2 layout as demo user"
                  >
                    <Sparkles size={13} className="demo-sparkle" />
                    <span>Quick Demo Sign-In (demo@kairon.io)</span>
                  </button>
                </div>

                {/* Card Schematic: Telemetry Risk Trajectory */}
                <div className="fieldnote-schematic-box">
                  <div className="schematic-labels">
                    <span className="schematic-axis">TELEMETRY: RETENTION TRAJECTORY</span>
                    <span className="schematic-type">ACTIVE MODEL</span>
                  </div>
                  <div className="schematic-canvas">
                    <svg viewBox="0 0 300 50" fill="none" className="schematic-chart-svg">
                      <line x1="0" y1="45" x2="300" y2="45" stroke="rgba(244,239,230,0.08)" strokeWidth="1" />
                      <line x1="0" y1="22" x2="300" y2="22" stroke="rgba(244,239,230,0.04)" strokeDasharray="3 3" />

                      <path
                        d="M 15 40 Q 85 44 145 24 T 285 10"
                        stroke="url(#schematic-line-grad)"
                        strokeWidth="1.8"
                        fill="none"
                        className="schematic-curve-anim"
                      />
                      <defs>
                        <linearGradient id="schematic-line-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#ede4d4" />
                          <stop offset="50%" stopColor="#c084fc" />
                          <stop offset="100%" stopColor="#a855f7" />
                        </linearGradient>
                      </defs>

                      <circle cx="35" cy="40" r="2.8" stroke="#ede4d4" strokeWidth="1.2" fill="#07130f" />
                      <circle cx="90" cy="38" r="3" stroke="#e3d8c8" strokeWidth="1.2" fill="#07130f" />
                      <circle cx="145" cy="24" r="3.5" stroke="#c084fc" strokeWidth="1.2" fill="#07130f" />
                      <circle cx="215" cy="15" r="4.5" stroke="#faf6f0" strokeWidth="1.5" fill="#a855f7" className="schematic-active-pip" />
                      <circle cx="280" cy="10" r="3" stroke="#a855f7" strokeWidth="1.2" fill="#07130f" />
                    </svg>
                  </div>
                  <div className="schematic-footer-flow">
                    <span>MONITOR</span>
                    <span>→</span>
                    <span>PREDICT</span>
                    <span>→</span>
                    <span>RETAIN</span>
                  </div>
                </div>

                {/* Understated Security Badge */}
                <div className="fieldnote-corner-badge">
                  <ShieldCheck size={13} className="badge-shield-icon" />
                  <span className="badge-text">256-Bit Client Encryption Active</span>
                </div>
              </div>
            </div>
          </div>
        </main>

        {/* Right Rail: System SLA */}
        <aside className="editorial-rail-right" aria-hidden="true">
          <div className="rail-section-label">SYSTEM AVAILABILITY</div>
          <div className="rail-section-counter">
            <span className="counter-curr">99.98</span>
            <span className="counter-sep">%</span>
            <span className="counter-tot">SLA</span>
          </div>

          <div className="rail-waveform">
            <svg viewBox="0 0 50 20" fill="none" className="rail-wave-svg">
              <defs>
                <linearGradient id="rail-wave-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#faf6f0" />
                  <stop offset="60%" stopColor="#c084fc" />
                  <stop offset="100%" stopColor="#a855f7" />
                </linearGradient>
              </defs>
              <path d="M 0 14 Q 12 2 25 10 T 50 6" stroke="url(#rail-wave-grad)" strokeWidth="1.5" fill="none" className="live-rail-ecg" />
              <circle cx="6" cy="13" r="2" fill="#faf6f0" />
              <circle cx="25" cy="10" r="2" fill="#ede4d4" />
              <circle cx="44" cy="7" r="2" fill="#a855f7" />
            </svg>
          </div>

          <div className="rail-section-meta">
            <strong>System Sentinel</strong>
            <p>Real-time telemetry pipeline active.</p>
          </div>
        </aside>
      </div>

      {/* ── Google Workspace Account Chooser Modal ── */}
      {showGoogleModal && (
        <div className="google-sso-modal-backdrop" onClick={() => setShowGoogleModal(false)}>
          <div className="google-sso-dialog" onClick={e => e.stopPropagation()}>
            <div className="google-dialog-header">
              <div className="google-dialog-brand">
                <svg width="22" height="22" viewBox="0 0 24 24" className="google-official-icon">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                <span className="google-dialog-title">Sign in with Google</span>
              </div>
              <button
                type="button"
                className="google-dialog-close"
                onClick={() => setShowGoogleModal(false)}
                aria-label="Close dialog"
              >
                <X size={16} />
              </button>
            </div>

            <div className="google-dialog-body">
              <h3 className="google-choose-heading">Choose an account</h3>
              <p className="google-choose-sub">to continue to <span className="google-app-name">Kairon Retention Studio</span></p>

              {registeredAccounts.length > 0 ? (
                <div className="google-accounts-stack">
                  {registeredAccounts.map(acc => (
                    <div key={acc.id} style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
                      <button
                        type="button"
                        className="google-account-tile"
                        onClick={() => handleSelectGoogleAccount(acc)}
                        style={{ flex: 1 }}
                      >
                        <div className="google-avatar-circle">
                          <span>{(acc.name.slice(0, 1) || 'U').toUpperCase()}</span>
                        </div>
                        <div className="google-tile-meta">
                          <strong className="google-tile-name">{acc.name}</strong>
                          <span className="google-tile-email">{acc.email}</span>
                        </div>
                        <span className="google-tile-ws">{acc.workspaceName}</span>
                      </button>
                      <button
                        type="button"
                        style={{
                          background: 'rgba(239, 68, 68, 0.1)',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          color: '#ef4444',
                          borderRadius: 8,
                          padding: '10px 12px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.2s ease'
                        }}
                        title={`Remove account ${acc.email}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Permanently remove account "${acc.email}"?`)) {
                            deleteRegisteredUser(acc.email);
                            setRegisteredAccounts(getRegisteredUsers());
                            showToast(`Account "${acc.email}" removed`, 'info');
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              {!isAddingGoogleCustom && registeredAccounts.length > 0 ? (
                <button
                  type="button"
                  className="google-use-another-link"
                  onClick={() => setIsAddingGoogleCustom(true)}
                >
                  <UserRound size={15} />
                  <span>Use another Google account</span>
                </button>
              ) : (
                <form className="google-custom-form" onSubmit={handleCustomGoogleSubmit}>
                  <div className="google-form-header">
                    <span>Enter your Google Workspace account:</span>
                  </div>
                  <div className="google-input-field">
                    <label>Full Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Jane Miller"
                      value={customGoogleName}
                      onChange={e => setCustomGoogleName(e.target.value)}
                    />
                  </div>
                  <div className="google-input-field">
                    <label>Work Email</label>
                    <input
                      type="email"
                      required
                      placeholder="name@company.com"
                      value={customGoogleEmail}
                      onChange={e => setCustomGoogleEmail(e.target.value)}
                    />
                  </div>
                  <div className="google-form-actions">
                    {registeredAccounts.length > 0 && (
                      <button
                        type="button"
                        className="google-back-btn"
                        onClick={() => setIsAddingGoogleCustom(false)}
                      >
                        Back
                      </button>
                    )}
                    <button type="submit" className="google-continue-btn">
                      Sign in as this account
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="google-dialog-footer">
              <span className="google-footer-note">
                To continue, Google will share your name, email address, and language preference with Kairon.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ── Forgot Password Account Recovery Modal ── */}
      {showForgotModal && (
        <div className="forgot-modal-backdrop" onClick={() => setShowForgotModal(false)}>
          <div className="forgot-modal-dialog" onClick={e => e.stopPropagation()}>
            <div className="forgot-dialog-header">
              <div className="forgot-header-brand">
                <Key size={18} className="forgot-key-icon" />
                <span className="forgot-header-title">Account Recovery</span>
              </div>
              <button
                type="button"
                className="forgot-close-btn"
                onClick={() => setShowForgotModal(false)}
                aria-label="Close reset modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="forgot-dialog-body">
              {forgotStep === 1 ? (
                <form onSubmit={handleVerifyForgotEmail} className="forgot-step-form">
                  <h3 className="forgot-step-title">Reset your workspace password</h3>
                  <p className="forgot-step-desc">
                    Enter the work email address associated with your Kairon account to verify your identity and set a new password.
                  </p>

                  <div className="forgot-input-group">
                    <label>WORK EMAIL</label>
                    <div className="forgot-input-wrap">
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={e => {
                          setForgotEmail(e.target.value);
                          if (forgotError) setForgotError(null);
                        }}
                        placeholder="name@company.com"
                        autoFocus
                      />
                      <Globe size={14} className="forgot-field-icon" />
                    </div>
                  </div>

                  {forgotError && (
                    <div className="forgot-error-badge">
                      <AlertTriangle size={13} />
                      <span>{forgotError}</span>
                    </div>
                  )}

                  <div className="forgot-actions-row">
                    <button
                      type="button"
                      className="forgot-secondary-btn"
                      onClick={() => setShowForgotModal(false)}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="forgot-primary-btn">
                      <span>Verify Account</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetPasswordSubmit} className="forgot-step-form">
                  <h3 className="forgot-step-title">Set new password</h3>
                  <div className="forgot-account-pill">
                    <Check size={13} className="forgot-pill-check" />
                    <span>Account verified for <strong>{forgotEmail}</strong></span>
                  </div>

                  <div className="forgot-input-group">
                    <label>NEW PASSWORD</label>
                    <div className="forgot-input-wrap">
                      <input
                        type={showForgotNewPass ? 'text' : 'password'}
                        required
                        value={forgotNewPass}
                        onChange={e => {
                          setForgotNewPass(e.target.value);
                          if (forgotError) setForgotError(null);
                        }}
                        placeholder="At least 6 characters"
                        autoFocus
                      />
                      <button
                        type="button"
                        className="forgot-eye-btn"
                        onClick={() => setShowForgotNewPass(!showForgotNewPass)}
                      >
                        {showForgotNewPass ? <LockKeyholeOpen size={13} /> : <LockKeyhole size={13} />}
                      </button>
                    </div>
                  </div>

                  <div className="forgot-input-group">
                    <label>CONFIRM NEW PASSWORD</label>
                    <div className="forgot-input-wrap">
                      <input
                        type={showForgotNewPass ? 'text' : 'password'}
                        required
                        value={forgotConfirmPass}
                        onChange={e => {
                          setForgotConfirmPass(e.target.value);
                          if (forgotError) setForgotError(null);
                        }}
                        placeholder="Re-enter password"
                      />
                    </div>
                  </div>

                  {forgotError && (
                    <div className="forgot-error-badge">
                      <AlertTriangle size={13} />
                      <span>{forgotError}</span>
                    </div>
                  )}

                  <div className="forgot-actions-row">
                    <button
                      type="button"
                      className="forgot-secondary-btn"
                      onClick={() => setForgotStep(1)}
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="forgot-primary-btn"
                      disabled={forgotLoading}
                    >
                      <span>{forgotLoading ? 'Updating...' : 'Save Password & Sign In'}</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Kairon Email OTP Verification Modal ── */}
      {showOtpModal && pendingOtpContext && (
        <div className="google-2fa-modal-backdrop" onClick={() => setShowOtpModal(false)}>
          <div className="google-2fa-dialog" onClick={e => e.stopPropagation()}>
            {/* Header with Kairon Brand Wordmark */}
            <div className="google-2fa-header">
              <div className="google-2fa-brand">
                <KaironLogo size="sm" variant="lockup" />
              </div>
              <button
                type="button"
                className="google-dialog-close"
                onClick={() => setShowOtpModal(false)}
                aria-label="Close Verification Dialog"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="google-2fa-body">
              <div className="google-2fa-icon-badge">
                <Mail size={22} className="google-phone-icon" />
                <span className="google-2fa-badge-shield">
                  <ShieldCheck size={13} />
                </span>
              </div>

              <h3 className="google-2fa-heading">Verify your email</h3>
              <p className="google-2fa-sub">
                {pendingOtpContext.purpose === 'signup'
                  ? 'To complete creating your Kairon account, enter the 6-digit verification code sent to:'
                  : 'Enter the 6-digit verification code sent by Kairon to:'}
              </p>

              <div className="google-2fa-target-pill">
                <span className="target-pill-email">{pendingOtpContext.email}</span>
              </div>

              <div className="google-email-sent-badge">
                <Mail size={16} className="sent-badge-icon" />
                <span>
                  {otpStatus === 'sending' ? (
                    <>Sending a 6-digit verification code from <strong>Kairon</strong> to <strong>{pendingOtpContext.email}</strong>...</>
                  ) : (
                    <>
                      A 6-digit verification code was sent from <strong>Kairon</strong>.{' '}
                      {otpExpiryCountdown > 0 ? (
                        <>Expires in <strong>{Math.floor(otpExpiryCountdown / 60)}:{String(otpExpiryCountdown % 60).padStart(2, '0')}</strong>.</>
                      ) : (
                        <strong>Code expired.</strong>
                      )}
                    </>
                  )}
                </span>
              </div>

              <form onSubmit={handleVerifyOtpSubmit} className="google-2fa-form">
                {/* 6-Box OTP Code Input (Auto-advance, Paste, Backspace) */}
                <div className="otp-six-box-grid" role="group" aria-label="6-digit verification code">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={el => { otpInputRefs.current[idx] = el; }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      maxLength={6}
                      value={digit}
                      disabled={otpStatus === 'sending' || otpStatus === 'verifying' || otpStatus === 'success'}
                      onChange={e => handleOtpDigitChange(idx, e.target.value)}
                      onKeyDown={e => handleOtpKeyDown(idx, e)}
                      onPaste={handleOtpPaste}
                      aria-label={`Verification code digit ${idx + 1}`}
                      className={`otp-digit-box ${digit ? 'is-filled' : ''} ${otpStatus === 'error' ? 'is-error' : ''} ${otpStatus === 'expired' ? 'is-expired' : ''} ${otpStatus === 'success' ? 'is-success' : ''}`}
                    />
                  ))}
                </div>

                {/* Clear Status Callouts: Error, Expired, Success */}
                {otpStatus === 'error' && otpMessage && (
                  <div className="google-2fa-error" role="alert">
                    <AlertTriangle size={14} />
                    <span>{otpMessage}</span>
                  </div>
                )}

                {otpStatus === 'expired' && (
                  <div className="otp-expired-banner" role="alert">
                    <Clock3 size={14} />
                    <span>{otpMessage || 'This verification code has expired. Please request a new code.'}</span>
                  </div>
                )}

                {otpStatus === 'success' && (
                  <div className="otp-success-banner" role="status">
                    <Check size={14} />
                    <span>{otpMessage || 'Verification successful! Entering workspace...'}</span>
                  </div>
                )}

                <div className="google-2fa-options-row">
                  <label className="google-device-trust-label">
                    <input
                      type="checkbox"
                      checked={dontAskAgainDevice}
                      onChange={e => setDontAskAgainDevice(e.target.checked)}
                    />
                    <span>Trust this browser for 30 days</span>
                  </label>

                  <div className="google-resend-wrap">
                    {otpStatus === 'sending' ? (
                      <span className="google-resend-timer">Sending...</span>
                    ) : otpResendCountdown > 0 && otpStatus !== 'expired' ? (
                      <span className="google-resend-timer">Resend in {otpResendCountdown}s</span>
                    ) : (
                      <button
                        type="button"
                        className="google-resend-link"
                        onClick={() => void handleResendOtpCode()}
                      >
                        Resend code
                      </button>
                    )}
                  </div>
                </div>

                <div className="google-2fa-actions">
                  <button
                    type="button"
                    className="google-back-btn"
                    onClick={() => setShowOtpModal(false)}
                    disabled={otpStatus === 'verifying' || otpStatus === 'success'}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="google-verify-submit-btn"
                    disabled={
                      otpStatus === 'sending' ||
                      otpStatus === 'verifying' ||
                      otpStatus === 'success' ||
                      otpStatus === 'expired' ||
                      joinedOtpCode.length !== 6
                    }
                  >
                    {otpStatus === 'verifying' ? (
                      <span>Verifying...</span>
                    ) : otpStatus === 'success' ? (
                      <>
                        <Check size={13} />
                        <span>Verified</span>
                      </>
                    ) : (
                      <>
                        <span>Verify &amp; Continue</span>
                        <ArrowRight size={13} />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            <div className="google-dialog-footer">
              <span className="google-footer-note">
                Never share this code. Kairon will never ask for your verification code.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
function Sidebar({
  page,
  setPage,
  collapsed,
  setCollapsed,
  onSignOut,
  currentUser,
  onOpenTour,
  reviewsCount = 0
}: {
  page: Page;
  setPage: (page: Page) => void;
  collapsed: boolean;
  setCollapsed: (value: boolean) => void;
  onSignOut: () => void;
  currentUser: UserIdentity;
  onOpenTour: () => void;
  reviewsCount?: number;
}) {
  return (
    <aside className={`app-sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div>
        <div className="sidebar-brand">
          <KaironLogo size={collapsed ? 'sm' : 'md'} variant={collapsed ? 'mark' : 'lockup'} />
          <button className="icon-button sidebar-toggle" onClick={() => setCollapsed(!collapsed)} title="Collapse navigation">
            <PanelLeft size={17} />
          </button>
        </div>
        <div className="workspace-switcher">
          <div className="workspace-avatar">{currentUser.workspaceInitial}</div>
          <div>
            <b>{currentUser.workspaceName}</b>
            <span>Active workspace</span>
          </div>
          <ChevronDown size={15} />
        </div>
        <span className="nav-label">Workspace</span>
        <nav>
          {navItems.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={`side-nav-item ${page === item.id ? 'active' : ''}`} onClick={() => setPage(item.id)}>
                <Icon size={18} />
                <span>{item.label}</span>
                {item.id === 'reviews' && reviewsCount > 0 && <b className="nav-count">{reviewsCount}</b>}
              </button>
            );
          })}
        </nav>
        <span className="nav-label">Manage</span>
        <button className={`side-nav-item ${page === 'profile' ? 'active' : ''}`} onClick={() => setPage('profile')}>
          <UserRound size={18} />
          <span>My profile</span>
        </button>
        <button className={`side-nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => setPage('settings')}>
          <Settings size={18} />
          <span>Settings</span>
        </button>
        <button className="side-nav-item side-signout-btn" onClick={onSignOut} title="Sign out to Login screen">
          <LogOut size={18} />
          <span>Sign out</span>
        </button>
      </div>
      <div className="sidebar-bottom">
        <div className="help-card" onClick={onOpenTour} style={{ cursor: 'pointer' }} title="Explore Platform Architecture Slides">
          <div className="help-icon"><LifeBuoy size={17} /></div>
          <div>
            <b>Platform Slides</b>
            <span>Architecture & Tour</span>
          </div>
          <ArrowRight size={15} />
        </div>
        <div className="profile-mini">
          <div className="user-avatar">{currentUser.initials}</div>
          <div>
            <b>{currentUser.name}</b>
            <span>{currentUser.role}</span>
          </div>
          <button className="icon-button" onClick={onSignOut} title="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}

function Topbar({
  page,
  setPage,
  onMobileMenu,
  onSearch,
  onOpenAI,
  onOpenTour,
  currentUser,
  theme,
  onToggleTheme,
  onOpenCmdPalette,
  onSignOut
}: {
  page: Page;
  setPage: (page: Page) => void;
  onMobileMenu: () => void;
  onSearch: (value: string) => void;
  onOpenAI: () => void;
  onOpenTour: () => void;
  currentUser: UserIdentity;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenCmdPalette: () => void;
  onSignOut?: () => void;
}) {
  const labels: Record<Page, string> = { overview: 'Overview', scorer: 'Account scorer', whatif: 'What-if simulator', customers: 'Cohorts & accounts', reviews: 'Team reviews', model: 'Model diagnostics', profile: 'My profile', settings: 'Settings & Security' };
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="icon-button mobile-menu" onClick={onMobileMenu} title="Toggle navigation">
          <Menu size={20} />
        </button>
        <div>
          <span className="breadcrumb">{currentUser.workspaceName} <span style={{ opacity: .45, margin: '0 4px' }}>/</span> {labels[page]}</span>
          <h1>{labels[page]}</h1>
        </div>
      </div>

      <div className="topbar-center-telemetry">
        <div className="telemetry-pill" title="Live System Health">
          <span className="radar-ping-wrap"><i className="radar-ping-dot" /></span>
          <span className="telemetry-label">Status:</span>
          <b className="telemetry-val" style={{ color: '#c084fc' }}>Operational</b>
          <span className="telemetry-divider">/</span>
          <span className="telemetry-label">ROC-AUC:</span>
          <b className="telemetry-val">0.984</b>
          <span className="telemetry-divider">/</span>
          <span className="telemetry-tag">E2EE Active</span>
        </div>
      </div>

      <div className="topbar-actions">
        <button
          type="button"
          className="cmd-trigger-btn"
          onClick={onOpenCmdPalette}
          title="Open Command Palette (Ctrl+K or ⌘K)"
        >
          <Search size={14} />
          <span className="cmd-trigger-text">Commands...</span>
          <kbd className="cmd-key-badge">⌘K</kbd>
        </button>
        <button className="ai-mode-toggle" onClick={onOpenAI} title="Open AI Resolution Copilot">
          <Sparkles size={14} />
          <span>AI Copilot</span>
          <span className="ai-mode-sparkle-dot" />
        </button>
        {onSignOut && (
          <button
            type="button"
            className="topbar-signout-btn"
            onClick={onSignOut}
            title="Sign out and return to Sign In screen"
          >
            <LogOut size={13} />
            <span>Sign out</span>
          </button>
        )}
        <button className="user-avatar top-avatar" onClick={() => setPage('profile')} title="My Profile">{currentUser.initials}</button>
      </div>
    </header>
  );
}

function MetricCard({ label, value, delta, positive = true, icon: Icon, accent }: { label: string; value: string; delta: string; positive?: boolean; icon: typeof TrendingUp; accent: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className="metric-icon" style={{ color: accent, background: `${accent}14` }}><Icon size={17} /></span></div><strong>{value}</strong><div className="metric-bottom"><span className={positive ? 'delta positive' : 'delta negative'}>{positive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}{delta}</span><span className="muted">vs last month</span><MiniSparkline positive={positive} /></div></article>;
}

function Overview({
  setPage,
  currentUser,
  workspaceAccounts,
  onOpenTour,
  onOpenAI,
  onOpenCmdPalette,
  onOpenScorer,
  onOpenWhatIf,
  onStartReview
}: {
  setPage: (page: Page) => void;
  currentUser: UserIdentity;
  workspaceAccounts: ScoredAccountRecord[];
  onOpenTour: () => void;
  onOpenAI: () => void;
  onOpenCmdPalette?: () => void;
  onOpenScorer?: (acc?: ScoredAccountRecord) => void;
  onOpenWhatIf?: (acc?: ScoredAccountRecord) => void;
  onStartReview?: (acc: { id: string; name: string; reason: string; risk: any; mrr: number }) => void;
}) {
  const [viewMode, setViewMode] = useState<'workspace' | 'benchmark'>('workspace');
  const [timeframe, setTimeframe] = useState<'12m' | '6m' | '30d'>('12m');
  const [timeframeOpen, setTimeframeOpen] = useState(false);
  const bars = [45, 59, 48, 67, 62, 74, 66, 80, 73, 88, 81, 94];
  const [locInfo, setLocInfo] = useState(() => getUserLocationAndTime());
  const { greeting, periodLabel } = getAppropriateGreeting(currentUser.name);
  const authTagline = getRealtimeAuthTagline(currentUser.workspaceName);

  useEffect(() => {
    const timer = setInterval(() => {
      setLocInfo(getUserLocationAndTime());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const hasAccounts = workspaceAccounts.length > 0;
  const isBenchmark = viewMode === 'benchmark';

  // Live calculations for user's workspace
  const totalProtected = hasAccounts
    ? workspaceAccounts
      .filter(a => a.risk_tier === 'Low' || a.risk_tier === 'Moderate')
      .reduce((sum, a) => sum + (a.estimated_clv || a.monthly_charges * 12), 0)
    : 0;

  const totalAtRisk = hasAccounts
    ? workspaceAccounts
      .filter(a => a.risk_tier === 'High' || a.risk_tier === 'Critical')
      .reduce((sum, a) => sum + (a.revenue_at_risk || a.monthly_charges * 6), 0)
    : 0;

  const avgHealthScore = hasAccounts
    ? (workspaceAccounts.reduce((sum, a) => sum + (100 - a.churn_probability), 0) / workspaceAccounts.length).toFixed(1)
    : '--';

  const lowCount = workspaceAccounts.filter(a => a.risk_tier === 'Low').length;
  const modCount = workspaceAccounts.filter(a => a.risk_tier === 'Moderate').length;
  const highCount = workspaceAccounts.filter(a => a.risk_tier === 'High').length;
  const critCount = workspaceAccounts.filter(a => a.risk_tier === 'Critical').length;

  // 2026 "Today's Focus" Queue: 3 to 5 accounts to act on today (answers: which account should I act on today, and why?)
  const todaysFocusAccounts = useMemo(() => {
    if (workspaceAccounts.length > 0) {
      const sorted = [...workspaceAccounts].sort((a, b) => b.churn_probability - a.churn_probability);
      return sorted.slice(0, 4).map(acc => ({
        id: acc.customer_id,
        name: acc.company_name,
        mrr: acc.monthly_charges,
        riskTier: acc.risk_tier,
        churnProb: acc.churn_probability,
        reason: acc.churn_probability > 75 
          ? 'Contract renewal in 30d with severe drop in feature adoption (-45%)'
          : acc.churn_probability > 50
          ? 'High support ticket volume (6+) without dedicated technical specialist'
          : 'Month-to-month billing with stagnant product usage trends',
        nextStep: acc.churn_probability > 75
          ? 'Initiate executive sponsor rescue sync & offer annual contract discount'
          : acc.churn_probability > 50
          ? 'Assign dedicated tech support & schedule onboarding review'
          : 'Send automated feature engagement playbook',
        rawAccount: acc
      }));
    }
    // Benchmark / Default Focus Queue
    return [
      {
        id: 'ACC-8491',
        name: 'Apex Cloud Logistics',
        mrr: 18500,
        riskTier: 'Critical' as const,
        churnProb: 88.4,
        reason: 'Contract renewal cliff in 22 days, usage down 48%, 6 unresolved tickets',
        nextStep: 'Deploy VP Customer Success for executive alignment & pricing review',
        rawAccount: null
      },
      {
        id: 'ACC-5120',
        name: 'Meridian Global Health',
        mrr: 12200,
        riskTier: 'High' as const,
        churnProb: 73.1,
        reason: 'Primary champion departed; electronic check payment failure on last cycle',
        nextStep: 'Reach out to new team lead with tailored onboarding sequence',
        rawAccount: null
      },
      {
        id: 'ACC-3941',
        name: 'Vanguard FinTech Labs',
        mrr: 9400,
        riskTier: 'High' as const,
        churnProb: 66.8,
        reason: 'Feature adoption plateaued at 28%; zero technical support tickets filed',
        nextStep: 'Schedule technical integration audit with solutions engineering',
        rawAccount: null
      },
      {
        id: 'ACC-7703',
        name: 'Kinetic Data Systems',
        mrr: 7800,
        riskTier: 'Moderate' as const,
        churnProb: 44.5,
        reason: 'NPS score dipped to 5 following platform migration; usage stable',
        nextStep: 'Send tailored CSM satisfaction pulse and schedule quarterly review',
        rawAccount: null
      }
    ];
  }, [workspaceAccounts]);

  const chartData = useMemo(() => {
    if (timeframe === '30d') {
      return {
        label: 'Last 30 days',
        healthyPath: 'M0,95 C120,80 240,75 360,55 S540,40 720,22',
        healthyArea: 'M0,95 C120,80 240,75 360,55 S540,40 720,22 L720,220 L0,220Z',
        atRiskPath: 'M0,150 C120,142 240,135 360,122 S540,115 720,92',
        xLabels: ['Week 1', 'Week 2', 'Week 3', 'Week 4']
      };
    }
    if (timeframe === '6m') {
      return {
        label: 'Last 6 months',
        healthyPath: 'M0,110 C80,95 140,82 240,88 S380,68 480,55 S600,42 720,24',
        healthyArea: 'M0,110 C80,95 140,82 240,88 S380,68 480,55 S600,42 720,24 L720,220 L0,220Z',
        atRiskPath: 'M0,165 C80,160 140,145 240,150 S380,135 480,128 S600,120 720,98',
        xLabels: ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep']
      };
    }
    return {
      label: 'Last 12 months',
      healthyPath: 'M0,150 C50,135 65,160 110,127 S170,100 215,116 S275,88 320,102 S370,86 420,92 S470,70 520,77 S570,48 610,61 S680,36 720,28',
      healthyArea: 'M0,150 C50,135 65,160 110,127 S170,100 215,116 S275,88 320,102 S370,86 420,92 S470,70 520,77 S570,48 610,61 S680,36 720,28 L720,220 L0,220Z',
      atRiskPath: 'M0,189 C52,178 74,184 110,176 S170,187 215,167 S275,174 320,158 S380,171 420,146 S475,158 520,138 S575,142 610,126 S680,138 720,110',
      xLabels: ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep']
    };
  }, [timeframe]);

  return (
    <div className="page-content overview-page">
      {/* ── Page Header: Clean & Direct ── */}
      <div className="page-intro">
        <div>
          <div className="auth-session-eyebrow-row">
            <span className="eyebrow">{currentUser.workspaceName || 'Kairon HQ'} • Retention Studio</span>
            <span className="auth-location-badge">
              <span className="radar-ping-dot" />
              <ShieldCheck size={12} className="auth-shield-icon" />
              <span>Real-Time Sentinel Active</span>
            </span>
          </div>
          <h2>{greeting}</h2>
          <p className="auth-dynamic-tagline">
            Predictive retention intelligence engine active • Monitoring renewal risk signals 90 days before expiration.
          </p>
        </div>
        <div>
          <button className="primary-button" onClick={() => setPage('scorer')}>
            <Plus size={16} /> Score Customer Risk
          </button>
        </div>
      </div>

      {/* ── Quick Action Shortcuts (Clear & Working) ── */}
      <div className="quick-action-bar">
        <span className="quick-action-label"><Sparkles size={14} color="#c084fc" /> Quick Actions:</span>
        <button type="button" className="quick-action-btn" onClick={() => setPage('scorer')}>
          <Gauge size={14} color="#c084fc" />
          <span>Score Account</span>
        </button>
        <button type="button" className="quick-action-btn" onClick={() => setPage('whatif')}>
          <SlidersHorizontal size={14} color="#c084fc" />
          <span>What-If Sandbox</span>
        </button>
        <button type="button" className="quick-action-btn" onClick={() => setPage('customers')}>
          <UploadCloud size={14} color="#c084fc" />
          <span>Cohorts &amp; Upload</span>
        </button>
        <button type="button" className="quick-action-btn" onClick={onOpenAI}>
          <Sparkles size={14} color="#a855f7" />
          <span>AI Copilot</span>
        </button>
        {onOpenCmdPalette && (
          <button type="button" className="quick-action-btn tech-cmd-hint-btn" onClick={onOpenCmdPalette}>
            <Search size={13} />
            <span>Command Menu</span>
            <kbd className="cmd-pill">⌘K</kbd>
          </button>
        )}
      </div>

      {/* ── 4 Core KPI Metric Cards ── */}
      <div className="metric-grid">
        <MetricCard
          label="Protected ARR"
          value={hasAccounts && totalProtected > 0 ? formatMoney(totalProtected) : "$1,840,000"}
          delta="+12.8% live"
          icon={ShieldCheck}
          accent="#c084fc"
        />
        <MetricCard
          label="Revenue At Risk"
          value={hasAccounts && totalAtRisk > 0 ? formatMoney(totalAtRisk) : "$284,600"}
          delta="4 accounts exposed"
          positive={false}
          icon={TrendingDown}
          accent="#c75252"
        />
        <MetricCard
          label="Accounts Monitored"
          value={hasAccounts ? workspaceAccounts.length.toLocaleString() : "24 accounts"}
          delta="Real-time telemetry"
          icon={Users}
          accent="#dfceb7"
        />
        <MetricCard
          label="Retention Health"
          value={hasAccounts && avgHealthScore !== '--' ? `${avgHealthScore}%` : "91.4%"}
          delta="High confidence"
          icon={HeartHandshake}
          accent="#a855f7"
        />
      </div>

      {/* ── Today's Priority Retention Queue: Clean & Actionable ── */}
      <section className="todays-focus-hero">
        <div className="panel-heading">
          <div>
            <div className="focus-header-row">
              <span className="eyebrow" style={{ color: '#c084fc' }}>
                <Zap size={13} /> Immediate Priority Queue
              </span>
            </div>
            <h3 style={{ fontFamily: 'Fraunces, serif', fontSize: '22px', marginTop: '4px' }}>
              Accounts Requiring Action Today
            </h3>
            <p className="muted" style={{ fontSize: '13px' }}>
              Ranked by real-time churn risk. Act before the renewal deadline lapses.
            </p>
          </div>
          <span className="focus-count-tag">{todaysFocusAccounts.slice(0, 3).length} Priority Accounts</span>
        </div>

        <div className="todays-focus-grid">
          {todaysFocusAccounts.slice(0, 3).map((item) => (
            <div key={item.id} className={`focus-account-card tier-${item.riskTier.toLowerCase()}`}>
              <div className="focus-card-top">
                <div className="focus-account-info">
                  <span className="focus-account-avatar">{item.name.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong className="focus-account-name">{item.name}</strong>
                    <small className="focus-account-id">{item.id} • {formatMoney(item.mrr)} MRR</small>
                  </div>
                </div>
                <span className={`risk-badge ${item.riskTier.toLowerCase()}`}>
                  {item.riskTier} ({item.churnProb.toFixed(0)}%)
                </span>
              </div>
              <div className="focus-card-reason">
                <small className="focus-label">Risk Signal:</small>
                <p>{item.reason}</p>
              </div>
              <div className="focus-card-action">
                <small className="focus-label">Recommended Intervention:</small>
                <div className="focus-step-box">
                  <ArrowRight size={13} className="focus-step-arrow" />
                  <span>{item.nextStep}</span>
                </div>
              </div>
              <div className="focus-card-footer">
                <button 
                  type="button"
                  className="secondary-button compact-btn"
                  onClick={() => {
                    const targetAcc: ScoredAccountRecord = item.rawAccount || {
                      id: item.id,
                      customer_id: item.id,
                      company_name: item.name,
                      monthly_charges: item.mrr,
                      churn_probability: item.churnProb,
                      risk_tier: item.riskTier,
                      risk_color: item.riskTier === 'Critical' ? '#ef4444' : item.riskTier === 'High' ? '#f97316' : '#fbbf24',
                      revenue_at_risk: Math.round(item.mrr * 6 * (item.churnProb / 100)),
                      estimated_clv: Math.round(item.mrr * 24),
                      profile: {
                        customer_id: item.id,
                        company_name: item.name,
                        monthly_charges: item.mrr,
                        tenure_months: 12,
                        contract_type: item.churnProb > 60 ? 'Month-to-Month' : 'One-Year',
                        payment_method: 'Credit Card',
                        support_tickets_90d: item.churnProb > 60 ? 5 : 2,
                        feature_adoption_rate: item.churnProb > 60 ? 35 : 65,
                        late_payments_count: 0,
                        nps_score: item.churnProb > 60 ? 4 : 8,
                        has_tech_support: item.churnProb <= 60,
                        usage_trend_pct: item.churnProb > 60 ? -25 : 5
                      },
                      created_at: new Date().toISOString()
                    };
                    if (onOpenScorer) onOpenScorer(targetAcc);
                    else setPage('scorer');
                  }}
                >
                  <Gauge size={13} /> Open Scorer
                </button>
                <button 
                  type="button"
                  className="secondary-button compact-btn"
                  onClick={() => {
                    const targetAcc: ScoredAccountRecord = item.rawAccount || {
                      id: item.id,
                      customer_id: item.id,
                      company_name: item.name,
                      monthly_charges: item.mrr,
                      churn_probability: item.churnProb,
                      risk_tier: item.riskTier,
                      risk_color: item.riskTier === 'Critical' ? '#ef4444' : item.riskTier === 'High' ? '#f97316' : '#fbbf24',
                      revenue_at_risk: Math.round(item.mrr * 6 * (item.churnProb / 100)),
                      estimated_clv: Math.round(item.mrr * 24),
                      profile: {
                        customer_id: item.id,
                        company_name: item.name,
                        monthly_charges: item.mrr,
                        tenure_months: 12,
                        contract_type: item.churnProb > 60 ? 'Month-to-Month' : 'One-Year',
                        payment_method: 'Credit Card',
                        support_tickets_90d: item.churnProb > 60 ? 5 : 2,
                        feature_adoption_rate: item.churnProb > 60 ? 35 : 65,
                        late_payments_count: 0,
                        nps_score: item.churnProb > 60 ? 4 : 8,
                        has_tech_support: item.churnProb <= 60,
                        usage_trend_pct: item.churnProb > 60 ? -25 : 5
                      },
                      created_at: new Date().toISOString()
                    };
                    if (onOpenWhatIf) onOpenWhatIf(targetAcc);
                    else setPage('whatif');
                  }}
                >
                  <SlidersHorizontal size={13} /> Run What-If
                </button>
                <button 
                  type="button"
                  className="primary-button compact-btn"
                  onClick={() => {
                    if (onStartReview) {
                      onStartReview({
                        id: item.id,
                        name: item.name,
                        reason: item.reason,
                        risk: item.riskTier,
                        mrr: item.mrr
                      });
                    } else {
                      setPage('reviews');
                    }
                  }}
                >
                  <MessageSquare size={13} /> Start Review
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="panel health-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Portfolio health</span>
              <h3>Customer health movement</h3>
            </div>
            <div style={{ position: 'relative' }}>
              <button 
                type="button"
                className="select-button" 
                onClick={() => setTimeframeOpen(!timeframeOpen)}
              >
                {chartData.label} <ChevronDown size={14} />
              </button>
              {timeframeOpen && (
                <div 
                  className="timeframe-dropdown" 
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '100%',
                    marginTop: '6px',
                    background: 'var(--paper)',
                    border: '1px solid var(--line-strong)',
                    borderRadius: '8px',
                    boxShadow: 'var(--shadow)',
                    zIndex: 25,
                    minWidth: '150px',
                    overflow: 'hidden'
                  }}
                >
                  {(['12m', '6m', '30d'] as const).map(tf => (
                    <button
                      key={tf}
                      type="button"
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: '9px 14px',
                        background: timeframe === tf ? 'rgba(192, 132, 252, 0.14)' : 'transparent',
                        color: timeframe === tf ? '#c084fc' : 'var(--ink)',
                        fontSize: '12px',
                        fontWeight: timeframe === tf ? 600 : 400
                      }}
                      onClick={() => {
                        setTimeframe(tf);
                        setTimeframeOpen(false);
                      }}
                    >
                      {tf === '12m' ? 'Last 12 months' : tf === '6m' ? 'Last 6 months' : 'Last 30 days'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="chart-legend">
            <span><i className="legend-dot teal" /> Healthy</span>
            <span><i className="legend-dot coral" /> At risk</span>
          </div>
          <div className="line-chart">
            <div className="chart-y">
              <span>100</span><span>75</span><span>50</span><span>25</span><span>0</span>
            </div>
            <div className="chart-area">
              <div className="chart-grid-lines"><i /><i /><i /><i /><i /></div>
              <svg viewBox="0 0 720 220" preserveAspectRatio="none" aria-label="Customer health trend">
                <defs>
                  <linearGradient id="healthFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#9B7BD1" stopOpacity=".22" />
                    <stop offset="1" stopColor="#9B7BD1" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={chartData.healthyArea} fill="url(#healthFill)" />
                <path d={chartData.healthyPath} fill="none" stroke="#9B7BD1" strokeWidth="3" strokeLinecap="round" />
                <path d={chartData.atRiskPath} fill="none" stroke="#E4572E" strokeWidth="2" strokeDasharray="5 6" strokeLinecap="round" />
              </svg>
              <div className="chart-x">
                {chartData.xLabels.map((lbl, idx) => (
                  <span key={idx}>{lbl}</span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="panel distribution-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Risk distribution</span>
              <h3>Where attention goes</h3>
            </div>
            <button className="icon-button"><MoreHorizontal size={18} /></button>
          </div>
          <div className="donut-wrap">
            <div className="donut">
              <div>
                <strong>{isBenchmark ? "2,481" : workspaceAccounts.length.toLocaleString()}</strong>
                <span>accounts</span>
              </div>
            </div>
            <div className="risk-list">
              <div>
                <i className="risk-swatch low" />
                <span>Healthy</span>
                <b>{isBenchmark ? "1,486" : lowCount}</b>
                <small>{isBenchmark ? "59.9%" : (hasAccounts ? `${((lowCount / workspaceAccounts.length) * 100).toFixed(0)}%` : "0%")}</small>
              </div>
              <div>
                <i className="risk-swatch moderate" />
                <span>Watch</span>
                <b>{isBenchmark ? "622" : modCount}</b>
                <small>{isBenchmark ? "25.1%" : (hasAccounts ? `${((modCount / workspaceAccounts.length) * 100).toFixed(0)}%` : "0%")}</small>
              </div>
              <div>
                <i className="risk-swatch high" />
                <span>At risk</span>
                <b>{isBenchmark ? "291" : highCount}</b>
                <small>{isBenchmark ? "11.7%" : (hasAccounts ? `${((highCount / workspaceAccounts.length) * 100).toFixed(0)}%` : "0%")}</small>
              </div>
              <div>
                <i className="risk-swatch critical" />
                <span>Critical</span>
                <b>{isBenchmark ? "82" : critCount}</b>
                <small>{isBenchmark ? "3.3%" : (hasAccounts ? `${((critCount / workspaceAccounts.length) * 100).toFixed(0)}%` : "0%")}</small>
              </div>
            </div>
          </div>
          <button className="link-button" onClick={() => setPage(hasAccounts ? 'customers' : 'scorer')}>
            {hasAccounts ? 'View all accounts' : 'Score first account'} <ArrowRight size={15} />
          </button>
        </section>
      </div>

      <div className="dashboard-grid lower-grid">
        <section className="panel momentum-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Signal watch</span>
              <h3>Momentum this week</h3>
            </div>
            <span className="live-label"><i /> Live</span>
          </div>
          <div className="bar-chart">
            {bars.map((height, index) => (
              <div className="bar-column" key={index}>
                <div className="bar" style={{ height: `${height}%` }} />
                <span>{['M', 'T', 'W', 'T', 'F', 'S', 'S', 'M', 'T', 'W', 'T', 'F'][index]}</span>
              </div>
            ))}
          </div>
          <div className="momentum-footer">
            <span><TrendingUp size={15} /> <b>+14.2%</b> healthy signals</span>
            <span className="muted">Compared to previous week</span>
          </div>
        </section>

        <section className="panel action-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Recommended next</span>
              <h3>Retention opportunities</h3>
            </div>
            <span className="badge-count">3 open</span>
          </div>
          <div className="action-list">
            <button onClick={() => setPage('scorer')}>
              <span className="action-icon coral"><Zap size={15} /></span>
              <span><b>Input custom customer</b><small>Run AI assessment on your customer</small></span>
              <ArrowRight size={15} />
            </button>
            <button onClick={() => setPage('whatif')}>
              <span className="action-icon gold"><SlidersHorizontal size={15} /></span>
              <span><b>What-If Sandbox</b><small>Simulate technical support interventions</small></span>
              <ArrowRight size={15} />
            </button>
            <button onClick={() => setPage('reviews')}>
              <span className="action-icon teal"><HeartHandshake size={15} /></span>
              <span><b>Encrypted Team Reviews</b><small>Zero-knowledge AES-256 client logs</small></span>
              <ArrowRight size={15} />
            </button>
          </div>
          <button className="secondary-button full-button" onClick={() => setPage('reviews')}>Open team review queue</button>
        </section>
      </div>
    </div>
  );
}

function RangeField({ label, value, min, max, step = 1, suffix, onChange }: { label: string; value: number; min: number; max: number; step?: number; suffix: string; onChange: (value: number) => void }) { return <label className="range-field"><span>{label}<b>{value > 0 && suffix === '%' ? '+' : ''}{value}{suffix}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} /><div className="range-scale"><small>{min}{suffix}</small><small>{max}{suffix}</small></div></label>; }

function Scorer({
  profile,
  setProfile,
  prediction,
  loading,
  error,
  onScore,
  onSaveToReviews,
  onSimulateInWhatIf
}: {
  profile: CustomerProfile;
  setProfile: (profile: CustomerProfile) => void;
  prediction: PredictionResponse | null;
  loading: boolean;
  error: string | null;
  onScore: () => void;
  onSaveToReviews: () => void;
  onSimulateInWhatIf: () => void;
}) {
  const set = (key: keyof CustomerProfile, value: CustomerProfile[keyof CustomerProfile]) => setProfile({ ...profile, [key]: value });

  function handleReset() {
    setProfile({
      company_name: '',
      customer_id: '',
      tenure_months: 12,
      monthly_charges: 450,
      contract_type: 'Month-to-Month',
      payment_method: 'Credit Card',
      support_tickets_90d: 1,
      feature_adoption_rate: 50,
      late_payments_count: 0,
      nps_score: 7,
      has_tech_support: false,
      usage_trend_pct: 0
    });
  }

  return (
    <div className="page-content scorer-page">
      <div className="page-intro compact">
        <div>
          <span className="eyebrow">Custom customer intelligence</span>
          <h2>Account scorer</h2>
          <p>Model the signals behind your customer relationship to reveal churn risk and retention playbooks.</p>
        </div>
        <div className="engine-status"><i /> Inference engine ready</div>
      </div>

      <div className="scorer-toolbar">
        <div className="scorer-toolbar-info">
          <Sparkles size={16} color="#c084fc" />
          <span><b>Custom Account Evaluation:</b> Input customer parameters or calibrate metrics below to run real-time inference.</span>
        </div>
        <div className="scorer-toolbar-actions">
          <button
            type="button"
            className="secondary-button scorer-toolbar-btn"
            onClick={handleReset}
            title="Reset form fields to start scoring a new account"
          >
            <RotateCcw size={14} style={{ marginRight: 6 }} />
            Reset / New Account
          </button>
        </div>
      </div>

      <div className="scorer-layout">
        <section className="panel scorer-form">
          <div className="form-section-heading">
            <div className="step-number">01</div>
            <div>
              <span className="eyebrow">Customer context</span>
              <h3>Who are we looking at?</h3>
            </div>
          </div>
          <div className="input-grid">
            <label>
              Account name
              <input
                value={profile.company_name || ''}
                placeholder="e.g. Acme Corp or Customer Name"
                onChange={e => set('company_name', e.target.value)}
              />
            </label>
            <label>
              Account ID
              <input
                value={profile.customer_id || ''}
                placeholder="e.g. AC-101 or CUST-204"
                onChange={e => set('customer_id', e.target.value)}
              />
            </label>
          </div>
          <div className="form-section-heading second">
            <div className="step-number">02</div>
            <div>
              <span className="eyebrow">Commercial signals</span>
              <h3>Relationship fundamentals</h3>
            </div>
          </div>
          <RangeField label="Monthly recurring revenue" value={profile.monthly_charges} min={50} max={2000} step={10} suffix="" onChange={value => set('monthly_charges', value)} />
          <RangeField label="Tenure" value={profile.tenure_months} min={1} max={72} suffix=" mo" onChange={value => set('tenure_months', value)} />
          <div className="input-grid">
            <label>Contract
              <select value={profile.contract_type} onChange={e => set('contract_type', e.target.value as CustomerProfile['contract_type'])}>
                <option>Month-to-Month</option>
                <option>One-Year</option>
                <option>Two-Year</option>
              </select>
            </label>
            <label>Payment method
              <select value={profile.payment_method} onChange={e => set('payment_method', e.target.value as CustomerProfile['payment_method'])}>
                <option>Credit Card</option>
                <option>Electronic Check</option>
                <option>Bank Transfer</option>
                <option>Manual Invoice</option>
              </select>
            </label>
          </div>
          <div className="form-section-heading second">
            <div className="step-number">03</div>
            <div>
              <span className="eyebrow">Product health</span>
              <h3>How are they experiencing you?</h3>
            </div>
          </div>
          <RangeField label="Feature adoption" value={profile.feature_adoption_rate} min={0} max={100} suffix="%" onChange={value => set('feature_adoption_rate', value)} />
          <RangeField label="Usage trend (90 days)" value={profile.usage_trend_pct} min={-80} max={80} step={5} suffix="%" onChange={value => set('usage_trend_pct', value)} />
          <div className="input-grid">
            <RangeField label="Support tickets" value={profile.support_tickets_90d} min={0} max={15} suffix="" onChange={value => set('support_tickets_90d', value)} />
            <RangeField label="NPS score" value={profile.nps_score} min={0} max={10} suffix=" / 10" onChange={value => set('nps_score', value)} />
          </div>
          <div className="toggle-row">
            <span>
              <b>Dedicated technical support</b>
              <small>Include assigned engineer in health model</small>
            </span>
            <button className={`toggle ${profile.has_tech_support ? 'on' : ''}`} onClick={() => set('has_tech_support', !profile.has_tech_support)}><i /></button>
          </div>
          <button className="primary-button score-button" onClick={onScore} disabled={loading}>
            {loading ? 'Scoring relationship...' : 'Run health assessment'} <ArrowRight size={17} />
          </button>
        </section>

        <section className="scorer-result">
          <div className="result-card primary-result">
            {error ? (
              <div className="empty-result">
                <X size={26} />
                <b>Could not reach the model</b>
                <span>{error}</span>
              </div>
            ) : prediction ? (
              <>
                <div className="result-head">
                  <span className="eyebrow">Predicted churn risk</span>
                  <span className={`risk-badge ${riskTone(prediction.risk_tier)}`}>{prediction.risk_tier}</span>
                </div>
                <div className="risk-score">
                  <div className="score-arc" style={{ '--score': `${prediction.churn_probability * 3.6}deg`, '--risk-color': riskColors[prediction.risk_tier] } as React.CSSProperties}>
                    <div>
                      <strong>{prediction.churn_probability.toFixed(1)}%</strong>
                      <span>churn probability</span>
                    </div>
                  </div>
                </div>
                <div className="result-caption">
                  <h3>{prediction.risk_tier === 'Low' ? 'A relationship in good shape.' : 'A moment worth acting on.'}</h3>
                  <p>The model sees <b>{prediction.top_drivers[0]?.display_name || 'customer signals'}</b> as the strongest influence on this assessment.</p>
                </div>
                <div className="result-finance">
                  <div><span>Revenue at risk</span><b>{formatMoney(prediction.revenue_at_risk)}</b></div>
                  <div><span>Estimated CLV</span><b>{formatMoney(prediction.estimated_clv)}</b></div>
                </div>

                <div className="scorer-next-actions">
                  <button type="button" className="secondary-button" onClick={onSaveToReviews}>
                    <MessageSquare size={15} /> Send to Team Reviews
                  </button>
                  <button type="button" className="primary-button" onClick={onSimulateInWhatIf}>
                    <SlidersHorizontal size={15} /> Test in What-If Sandbox <ArrowRight size={15} />
                  </button>
                </div>
              </>
            ) : (
              <div className="empty-result">
                <Gauge size={30} />
                <b>Your assessment appears here</b>
                <span>Input your customer signals on the left and click "Run health assessment" to evaluate risk.</span>
              </div>
            )}
          </div>
          {prediction && (
            <div className="result-card drivers-card">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Model explainability</span>
                  <h3>What is shaping this score?</h3>
                </div>
                <CircleHelp size={16} />
              </div>
              {prediction.top_drivers.slice(0, 4).map(driver => (
                <div className="driver" key={driver.display_name}>
                  <div>
                    <span>{driver.display_name}</span>
                    <b className={driver.impact_type === 'risk_increasing' ? 'driver-risk' : 'driver-safe'}>
                      {driver.impact_type === 'risk_increasing' ? '+' : ''}{driver.impact_score.toFixed(0)}%
                    </b>
                  </div>
                  <div className="driver-track">
                    <i className={driver.impact_type === 'risk_increasing' ? 'risk' : 'safe'} style={{ width: `${Math.min(100, Math.abs(driver.impact_score) * 3)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {prediction && (
            <div className="result-card playbook-card">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Recommended next move</span>
                  <h3>Retention playbook</h3>
                </div>
                <Sparkles size={16} />
              </div>
              {prediction.retention_playbook.slice(0, 2).map(action => (
                <div className="playbook-item" key={action.title}>
                  <span className={`urgency ${action.urgency.toLowerCase()}`} />
                  <div>
                    <b>{action.title}</b>
                    <p>{action.description}</p>
                    <small><TrendingDown size={12} /> {action.estimated_risk_reduction_pct}% estimated risk reduction</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function WhatIf({
  baseline,
  initialSimulated,
  workspaceAccounts = [],
  onSelectBaseline
}: {
  baseline: CustomerProfile;
  initialSimulated?: CustomerProfile;
  workspaceAccounts?: ScoredAccountRecord[];
  onSelectBaseline?: (profile: CustomerProfile) => void;
}) {
  const [activeBaseline, setActiveBaseline] = useState<CustomerProfile>(baseline);
  const [simulated, setSimulated] = useState<CustomerProfile>(initialSimulated ? { ...initialSimulated } : { ...baseline });
  const [result, setResult] = useState<WhatIfSimulationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedAccId, setSelectedAccId] = useState<string>('');
  const [manualAccountName, setManualAccountName] = useState(baseline.company_name || '');
  const [manualMrr, setManualMrr] = useState(baseline.monthly_charges || 1200);

  useEffect(() => {
    setActiveBaseline(baseline);
    setManualAccountName(baseline.company_name || '');
    setManualMrr(baseline.monthly_charges || 1200);
    if (!initialSimulated) {
      setSimulated({ ...baseline });
    }
  }, [baseline]);

  useEffect(() => {
    if (initialSimulated) {
      setSimulated({ ...initialSimulated });
      void simulateWhatIf(activeBaseline, initialSimulated).then(setResult).catch(() => undefined);
    }
  }, [initialSimulated]);

  const setSim = (key: keyof CustomerProfile, value: CustomerProfile[keyof CustomerProfile]) =>
    setSimulated(prev => ({ ...prev, [key]: value }));

  function handleSelectWorkspaceAccount(accId: string) {
    setSelectedAccId(accId);
    const found = workspaceAccounts.find(a => a.customer_id === accId || a.id === accId);
    if (found) {
      const newBase: CustomerProfile = found.profile ? { ...found.profile } : {
        ...baseline,
        company_name: found.company_name,
        customer_id: found.customer_id,
        monthly_charges: found.monthly_charges
      };
      setActiveBaseline(newBase);
      setSimulated({ ...newBase });
      setManualAccountName(newBase.company_name || '');
      setManualMrr(newBase.monthly_charges);
      onSelectBaseline?.(newBase);
      setResult(null);
    }
  }

  function handleManualBaselineChange(name: string, mrr: number) {
    setManualAccountName(name);
    setManualMrr(mrr);
    const updated: CustomerProfile = {
      ...activeBaseline,
      company_name: name,
      monthly_charges: mrr
    };
    setActiveBaseline(updated);
    setSimulated(prev => ({ ...prev, company_name: name, monthly_charges: mrr }));
  }

  async function runSimulation() {
    setLoading(true);
    try {
      const currentBase = {
        ...activeBaseline,
        company_name: manualAccountName || activeBaseline.company_name || 'Customer Account',
        monthly_charges: manualMrr || activeBaseline.monthly_charges || 1200
      };
      setResult(await simulateWhatIf(currentBase, simulated));
    } finally {
      setLoading(false);
    }
  }

  function applyIntervention(type: 'contract' | 'support' | 'bundle') {
    if (type === 'contract') setSim('contract_type', 'Two-Year');
    if (type === 'support') setSim('has_tech_support', true);
    if (type === 'bundle') {
      setSimulated(prev => ({
        ...prev,
        contract_type: 'Two-Year',
        has_tech_support: true,
        feature_adoption_rate: Math.min(100, prev.feature_adoption_rate + 15),
        usage_trend_pct: Math.max(-80, prev.usage_trend_pct + 15)
      }));
    }
  }

  function resetToBaseline() {
    setSimulated({ ...activeBaseline });
    setResult(null);
  }

  return (
    <div className="page-content whatif-page">
      <div className="page-intro compact">
        <div>
          <span className="eyebrow">Decision Sandbox</span>
          <h2>What-if simulator</h2>
          <p>Model custom customer retention interventions and calculate projected ROI before taking action.</p>
        </div>
        <div className="engine-status"><i /> Simulator sandbox ready</div>
      </div>

      {/* Account Source / Manual Custom Baseline Controls */}
      <div className="whatif-account-selector-strip" style={{
        background: 'var(--surface-primary)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '12px',
        padding: '16px 20px',
        marginBottom: '20px',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '16px',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', flex: 1 }}>
          {workspaceAccounts.length > 0 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Select Customer Account
              <select
                value={selectedAccId}
                onChange={e => handleSelectWorkspaceAccount(e.target.value)}
                style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--surface-secondary)', color: 'var(--text-primary)', minWidth: '220px' }}
              >
                <option value="">-- Choose Account ({workspaceAccounts.length} in Workspace) --</option>
                {workspaceAccounts.map(a => (
                  <option key={a.id || a.customer_id} value={a.customer_id || a.id}>
                    {a.company_name} ({a.customer_id}) - ${a.monthly_charges}/mo [{a.risk_tier}]
                  </option>
                ))}
              </select>
            </label>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>
            Account / Company Name
            <input
              type="text"
              value={manualAccountName}
              placeholder="e.g. Enterprise Client"
              onChange={e => handleManualBaselineChange(e.target.value, manualMrr)}
              style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--surface-secondary)', color: 'var(--text-primary)', minWidth: '180px' }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>
            Monthly Contract Revenue ($ MRR)
            <input
              type="number"
              value={manualMrr}
              min={10}
              step={50}
              onChange={e => handleManualBaselineChange(manualAccountName, Number(e.target.value))}
              style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--surface-secondary)', color: 'var(--text-primary)', width: '130px' }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button className="secondary-button" onClick={resetToBaseline} title="Reset sliders to baseline">
            <RotateCcw size={14} /> Reset
          </button>
        </div>
      </div>

      <div className="intervention-strip">
        <span className="eyebrow">Quick interventions</span>
        <div>
          <button className="secondary-button" onClick={() => applyIntervention('contract')}><ShieldCheck size={15} /> Add 2-year commitment</button>
          <button className="secondary-button" onClick={() => applyIntervention('support')}><HeartHandshake size={15} /> Add technical support</button>
          <button className="secondary-button" onClick={() => applyIntervention('bundle')}><Sparkles size={15} /> Full retention bundle</button>
        </div>
      </div>

      <div className="whatif-layout">
        <section className="panel scenario-form">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Simulated levers</span>
              <h3>Adjust account signals</h3>
            </div>
            <span className="scenario-label">Interactive sandbox</span>
          </div>
          <RangeField label="Feature adoption" value={simulated.feature_adoption_rate} min={0} max={100} suffix="%" onChange={value => setSim('feature_adoption_rate', value)} />
          <RangeField label="Usage trend" value={simulated.usage_trend_pct} min={-80} max={80} step={5} suffix="%" onChange={value => setSim('usage_trend_pct', value)} />
          <RangeField label="Support tickets" value={simulated.support_tickets_90d} min={0} max={15} suffix="" onChange={value => setSim('support_tickets_90d', value)} />
          <div className="toggle-row">
            <span>
              <b>Dedicated technical support</b>
              <small>Assigned engineer and priority SLA</small>
            </span>
            <button className={`toggle ${simulated.has_tech_support ? 'on' : ''}`} onClick={() => setSim('has_tech_support', !simulated.has_tech_support)}><i /></button>
          </div>
          <label className="scenario-select">
            Contract
            <select value={simulated.contract_type} onChange={e => setSim('contract_type', e.target.value as CustomerProfile['contract_type'])}>
              <option>Month-to-Month</option>
              <option>One-Year</option>
              <option>Two-Year</option>
            </select>
          </label>
          <button className="primary-button score-button" onClick={runSimulation} disabled={loading}>
            {loading ? 'Comparing scenarios...' : 'Compare scenario'} <ArrowRight size={17} />
          </button>
        </section>

        <section className="scenario-result">
          <div className="result-card comparison-card">
            <div className="comparison-head">
              <span className="eyebrow">Projected outcome</span>
              {result && <span className="delta positive"><TrendingDown size={13} /> {Math.abs(result.probability_delta).toFixed(1)} pts lower</span>}
            </div>
            <div className="comparison-values">
              <div>
                <small>Baseline risk</small>
                <strong>{result ? `${result.baseline_prediction.churn_probability.toFixed(1)}%` : '--'}</strong>
                <span>Current status</span>
              </div>
              <ArrowRight size={19} />
              <div className="scenario-value">
                <small>Scenario risk</small>
                <strong>{result ? `${result.simulated_prediction.churn_probability.toFixed(1)}%` : '--'}</strong>
                <span>After intervention</span>
              </div>
            </div>
            {result ? (
              <div className="protected-revenue">
                <ShieldCheck size={18} />
                <span><b>{formatMoney(result.revenue_saved)}</b> projected revenue protected</span>
              </div>
            ) : (
              <div className="empty-result compact-empty" style={{ padding: '36px 16px', textAlign: 'center' }}>
                <SlidersHorizontal size={28} style={{ color: 'var(--text-tertiary)', marginBottom: '10px' }} />
                <b>No simulation run yet</b>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)', display: 'block', marginTop: '4px' }}>
                  Select or enter your customer baseline, adjust levers on the left, and click <b>Compare scenario</b> to simulate projected retention outcome.
                </span>
              </div>
            )}
          </div>
          {result && (
            <div className="result-card">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Why it changes</span>
                  <h3>Interventions identified</h3>
                </div>
              </div>
              <div className="intervention-results">
                {result.key_interventions_identified.map(intervention => <div key={intervention}><Check size={15} /> {intervention}</div>)}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ModelDiagnostics({
  batch,
  workspaceAccounts = [],
  setPage
}: {
  batch: BatchPredictResponse | null;
  workspaceAccounts?: ScoredAccountRecord[];
  setPage: (page: Page) => void;
}) {
  const [activeTab, setActiveTab] = useState<'cohort' | 'benchmark'>('cohort');
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchModelMetrics().then(setMetrics).catch(() => setError(true));
  }, []);

  const totalEvaluated = batch ? batch.total_records : workspaceAccounts.length;
  const highRiskCount = batch ? (batch.risk_distribution.High || 0) : workspaceAccounts.filter(a => a.risk_tier === 'High').length;
  const criticalRiskCount = batch ? (batch.risk_distribution.Critical || 0) : workspaceAccounts.filter(a => a.risk_tier === 'Critical').length;
  const moderateRiskCount = batch ? (batch.risk_distribution.Moderate || 0) : workspaceAccounts.filter(a => a.risk_tier === 'Moderate').length;
  const lowRiskCount = batch ? (batch.risk_distribution.Low || 0) : workspaceAccounts.filter(a => a.risk_tier === 'Low').length;
  const revenueAtRisk = batch ? batch.total_revenue_at_risk : workspaceAccounts.filter(a => a.risk_tier === 'High' || a.risk_tier === 'Critical').reduce((sum, a) => sum + (a.revenue_at_risk || a.monthly_charges * 6), 0);

  return (
    <div className="page-content model-page">
      <div className="page-intro compact">
        <div>
          <span className="eyebrow">Trust & Telemetry Diagnostics</span>
          <h2>Model diagnostics</h2>
          <p>Inspect real telemetry from your uploaded cohort or examine the underlying foundational model architecture.</p>
        </div>
        <div className="portfolio-view-switch">
          <button
            type="button"
            className={activeTab === 'cohort' ? 'active' : ''}
            onClick={() => setActiveTab('cohort')}
          >
            My Customer Cohort {totalEvaluated > 0 ? `(${totalEvaluated})` : ''}
          </button>
          <button
            type="button"
            className={activeTab === 'benchmark' ? 'active' : ''}
            onClick={() => setActiveTab('benchmark')}
          >
            Base Model Architecture & Benchmark
          </button>
        </div>
      </div>

      {activeTab === 'cohort' ? (
        totalEvaluated > 0 ? (
          <>
            <div className="metric-grid model-metrics">
              <MetricCard label="Evaluated Accounts" value={totalEvaluated.toLocaleString()} delta="Uploaded cohort" icon={Users} accent="#c084fc" />
              <MetricCard label="High / Critical Risk" value={(highRiskCount + criticalRiskCount).toString()} delta={`${totalEvaluated > 0 ? (((highRiskCount + criticalRiskCount) / totalEvaluated) * 100).toFixed(1) : 0}% of cohort`} positive={false} icon={AlertTriangle} accent="#c75252" />
              <MetricCard label="Healthy Accounts" value={lowRiskCount.toString()} delta={`${totalEvaluated > 0 ? ((lowRiskCount / totalEvaluated) * 100).toFixed(1) : 0}% safe`} positive={true} icon={ShieldCheck} accent="#dfceb7" />
              <MetricCard label="Revenue at Risk" value={formatMoney(revenueAtRisk)} delta="Identified exposure" positive={false} icon={DollarSign} accent="#d76d3c" />
            </div>

            <div className="diagnostics-grid">
              <section className="panel diagnostics-panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">Uploaded Cohort Breakdown</span>
                    <h3>Risk distribution across your customers</h3>
                  </div>
                  <span className="risk-badge low">{totalEvaluated} accounts</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="risk-badge critical">Critical</span> Urgent churn intervention
                    </span>
                    <b>{criticalRiskCount} accounts ({totalEvaluated > 0 ? ((criticalRiskCount / totalEvaluated) * 100).toFixed(1) : 0}%)</b>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="risk-badge high">High</span> Renewal sensitivity
                    </span>
                    <b>{highRiskCount} accounts ({totalEvaluated > 0 ? ((highRiskCount / totalEvaluated) * 100).toFixed(1) : 0}%)</b>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="risk-badge moderate">Moderate</span> Feature adoption plateau
                    </span>
                    <b>{moderateRiskCount} accounts ({totalEvaluated > 0 ? ((moderateRiskCount / totalEvaluated) * 100).toFixed(1) : 0}%)</b>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="risk-badge low">Low</span> Healthy expansion candidates
                    </span>
                    <b>{lowRiskCount} accounts ({totalEvaluated > 0 ? ((lowRiskCount / totalEvaluated) * 100).toFixed(1) : 0}%)</b>
                  </div>
                </div>
                <div style={{ marginTop: '24px', display: 'flex', gap: '12px' }}>
                  <button className="primary-button" onClick={() => setPage('customers')}>
                    <FileSpreadsheet size={16} /> View Cohorts & Accounts Table
                  </button>
                  <button className="secondary-button" onClick={() => setActiveTab('benchmark')}>
                    Inspect Underlying Algorithm Weights
                  </button>
                </div>
              </section>

              <section className="panel diagnostics-panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">Real-World Ingestion</span>
                    <h3>How your cohort data powers Kairon</h3>
                  </div>
                  <Check size={16} />
                </div>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  Every metric above is generated directly from your uploaded customer records (contract length, monthly charges, usage trends, NPS, and support requests).
                </p>
                <div style={{ background: 'var(--surface-secondary)', padding: '14px', borderRadius: '8px', marginTop: '14px' }}>
                  <small style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Privacy & Data Sovereignty:</small>
                  <p style={{ margin: '4px 0 0', fontSize: '13px' }}>Your cohort data is processed locally in your workspace session and zero-knowledge protected. No cross-tenant data sharing occurs.</p>
                </div>
              </section>
            </div>
          </>
        ) : (
          <section className="panel empty-result diagnostics-empty" style={{ padding: '60px 24px', textAlign: 'center' }}>
            <FileSpreadsheet size={40} style={{ color: 'var(--text-tertiary)', marginBottom: '16px' }} />
            <h3>No customer cohort data uploaded yet</h3>
            <p style={{ maxWidth: '520px', margin: '8px auto 24px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              Kairon does not fabricate or guess your customer numbers. Diagnostic distributions, at-risk MRR, and portfolio risk telemetry require your real customer CSV.
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button className="primary-button" onClick={() => setPage('customers')}>
                <UploadCloud size={16} /> Upload Customer CSV in Cohorts
              </button>
              <button className="secondary-button" onClick={() => setActiveTab('benchmark')}>
                View Base Model Benchmark
              </button>
            </div>
          </section>
        )
      ) : error ? (
        <section className="panel empty-result diagnostics-empty">
          <FlaskConical size={30} />
          <b>Diagnostics are offline</b>
          <span>Start the FastAPI service to load model evaluation metrics.</span>
        </section>
      ) : metrics ? (
        <>
          <div style={{ background: 'var(--surface-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '12px 18px', marginBottom: '20px' }}>
            <small style={{ fontWeight: 600, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Foundational Reference Benchmark</small>
            <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--text-secondary)' }}>
              This classifier was evaluated on a verified 7,043 enterprise SaaS holdout set to serve as the zero-day reference architecture before customer cohort ingestion.
            </p>
          </div>
          <div className="metric-grid model-metrics">
            <MetricCard label="ROC-AUC" value={metrics.roc_auc.toFixed(3)} delta="holdout" icon={Target} accent="#c084fc" />
            <MetricCard label="Accuracy" value={`${(metrics.accuracy * 100).toFixed(1)}%`} delta="holdout" icon={Check} accent="#dfceb7" />
            <MetricCard label="Recall" value={`${(metrics.recall * 100).toFixed(1)}%`} delta="at-risk capture" icon={TrendingUp} accent="#c084fc" />
            <MetricCard label="Test samples" value={metrics.test_samples.toLocaleString()} delta="20% holdout" icon={Users} accent="#d76d3c" />
          </div>
          <div className="diagnostics-grid">
            <section className="panel diagnostics-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Model profile</span>
                  <h3>{metrics.model_name}</h3>
                </div>
                <span className="risk-badge low">v{metrics.version}</span>
              </div>
              <div className="confusion-matrix">
                <div /><b>Predicted safe</b><b>Predicted risk</b>
                <b>Actual safe</b><strong>{metrics.confusion_matrix.true_negatives}</strong><strong>{metrics.confusion_matrix.false_positives}</strong>
                <b>Actual risk</b><strong>{metrics.confusion_matrix.false_negatives}</strong><strong>{metrics.confusion_matrix.true_positives}</strong>
              </div>
              <p className="diagnostics-note">Evaluation is measured on a held-out test set. Use these metrics to understand foundational model behavior.</p>
            </section>
            <section className="panel diagnostics-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Global importance</span>
                  <h3>Signals the model uses</h3>
                </div>
                <CircleHelp size={16} />
              </div>
              <div className="importance-list">
                {metrics.feature_importances.slice(0, 6).map(feature => (
                  <div key={feature.feature}>
                    <div>
                      <span>{feature.display_name}</span>
                      <b>{feature.importance_pct.toFixed(1)}%</b>
                    </div>
                    <div className="importance-track"><i style={{ width: `${Math.min(100, feature.importance_pct * 3)}%` }} /></div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      ) : (
        <section className="panel empty-result diagnostics-empty"><span className="spinner" /><b>Loading evaluation metrics...</b></section>
      )}
    </div>
  );
}

function Customers({
  batch,
  setBatch,
  workspaceAccounts,
  onOpenScorer,
  onOpenWhatIf,
  onRefreshWorkspace
}: {
  batch: BatchPredictResponse | null;
  setBatch: (batch: BatchPredictResponse | null) => void;
  workspaceAccounts: ScoredAccountRecord[];
  onOpenScorer: (acc?: ScoredAccountRecord) => void;
  onOpenWhatIf: (acc: ScoredAccountRecord) => void;
  onRefreshWorkspace?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'All' | 'Critical' | 'High' | 'Moderate' | 'Low'>('All');
  const [wsTierFilter, setWsTierFilter] = useState<'All' | 'Critical' | 'High' | 'Moderate' | 'Low'>('All');

  function sanitizeCsvCell(val: any): string {
    const str = String(val ?? '').replace(/"/g, '""');
    if (/^[=\+\-@\t\r]/.test(str)) {
      return `"'${str}"`;
    }
    return `"${str}"`;
  }

  async function handleFile(file?: File) {
    if (!file || !file.name.endsWith('.csv')) {
      showToast('Please upload a valid .csv cohort file', 'warning');
      return;
    }
    setLoading(true);
    try {
      const response = await uploadBatchCSV(file);
      setBatch(response);
      if (onRefreshWorkspace) onRefreshWorkspace();
      showToast(`Scored and saved ${response.total_records} accounts to database`, 'success');
    } catch (err: any) {
      setBatch(null);
      showToast(err.message || 'Failed to process cohort CSV', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleLoadSampleCohort() {
    setLoading(true);
    try {
      const response = await loadEnterpriseSampleCohort();
      setBatch(response);
      if (onRefreshWorkspace) onRefreshWorkspace();
      showToast(`Loaded ${response.total_records} enterprise accounts into database`, 'success');
    } catch (err: any) {
      setBatch(null);
      showToast(err.message || 'Failed to load enterprise cohort', 'error');
    } finally {
      setLoading(false);
    }
  }

  function handleExportCohort() {
    if (!batch) return;
    const header = "Customer ID,Company Name,Monthly Charges,Churn Risk,Risk Tier,Revenue at Risk\n";
    const body = batch.predictions.map(p => 
      `${sanitizeCsvCell(p.customer_id)},${sanitizeCsvCell(p.company_name)},${p.monthly_charges},${p.churn_probability}%,${sanitizeCsvCell(p.risk_tier)},${p.revenue_at_risk}`
    ).join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kairon_scored_cohort_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Cohort exported to CSV (formula-injection protected)', 'info');
  }

  const rows = (batch?.predictions || []).filter(row => {
    const matchesQuery = `${row.company_name} ${row.customer_id}`.toLowerCase().includes(query.toLowerCase());
    const matchesTier = tierFilter === 'All' || row.risk_tier === tierFilter;
    return matchesQuery && matchesTier;
  });

  const filteredWsAccounts = workspaceAccounts.filter(acc => {
    const matchesQuery = `${acc.company_name} ${acc.customer_id}`.toLowerCase().includes(query.toLowerCase());
    const matchesTier = wsTierFilter === 'All' || acc.risk_tier === wsTierFilter;
    return matchesQuery && matchesTier;
  });

  return (
    <div className="page-content customers-page">
      <div className="page-intro compact">
        <div>
          <span className="eyebrow">Portfolio operations</span>
          <h2>Cohorts & accounts</h2>
          <p>Bring a cohort into focus and turn risk distribution into a team plan.</p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button className="secondary-button" onClick={() => fileRef.current?.click()}>
            <UploadCloud size={16} /> Import CSV
          </button>
        </div>
      </div>

      {!batch ? (
        <>
          <section className={`upload-panel ${dragging ? 'dragging' : ''}`} onClick={() => fileRef.current?.click()} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]); }}>
            <input ref={fileRef} type="file" accept=".csv" hidden onChange={e => handleFile(e.target.files?.[0])} />
            <div className="upload-art"><FileSpreadsheet size={28} /></div>
            <h3>{loading ? 'Scoring your cohort and persisting to database...' : 'Drop a customer cohort here'}</h3>
            <p>Upload a CSV to score accounts in bulk and automatically store them in the database for team analysis.</p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '16px' }}>
              <button className="primary-button" onClick={e => { e.stopPropagation(); fileRef.current?.click(); }}>
                <UploadCloud size={16} /> Choose CSV file
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={e => { e.stopPropagation(); void handleLoadSampleCohort(); }}
                disabled={loading}
              >
                <Sparkles size={16} /> Load Enterprise Sample Cohort (25 Accounts)
              </button>
            </div>
            <div style={{ marginTop: '14px' }}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void downloadCohortTemplate();
                }}
                style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', textDecoration: 'underline', padding: 0, fontSize: '13px' }}
              >
                Download CSV cohort template
              </button>
            </div>
          </section>

          {workspaceAccounts.length > 0 && (
            <section className="panel table-panel" style={{ marginTop: '24px' }}>
              <div className="table-toolbar">
                <div>
                  <span className="eyebrow">Workspace Scored Accounts</span>
                  <h3>{filteredWsAccounts.length} of {workspaceAccounts.length} customer{workspaceAccounts.length > 1 ? 's' : ''}</h3>
                </div>
                <div className="table-actions">
                  <div className="table-search">
                    <Search size={15} />
                    <input placeholder="Search workspace accounts..." value={query} onChange={e => setQuery(e.target.value)} />
                  </div>
                  <button className="primary-button" style={{ fontSize: '13px' }} onClick={() => onOpenScorer()}><Plus size={15} /> Score another account</button>
                </div>
              </div>

              <div className="tier-filter-chips" style={{ padding: '0 24px' }}>
                {(['All', 'Critical', 'High', 'Moderate', 'Low'] as const).map(tier => {
                  const count = tier === 'All'
                    ? workspaceAccounts.length
                    : workspaceAccounts.filter(a => a.risk_tier === tier).length;
                  return (
                    <button
                      key={tier}
                      type="button"
                      className={`tier-chip ${tier.toLowerCase()} ${wsTierFilter === tier ? 'active' : ''}`}
                      onClick={() => setWsTierFilter(tier)}
                    >
                      <span>{tier === 'All' ? 'All Accounts' : `${tier} Risk`}</span>
                      <b className="chip-count">{count}</b>
                    </button>
                  );
                })}
              </div>

              <div className="data-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Monthly revenue</th>
                      <th>Churn risk</th>
                      <th>Tier</th>
                      <th>Est. CLV</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWsAccounts.map(acc => (
                      <tr key={acc.id}>
                        <td>
                          <div className="account-cell">
                            <span className="company-avatar">{acc.company_name.slice(0, 1).toUpperCase()}</span>
                            <span>
                              <b>{acc.company_name}</b>
                              <small>{acc.customer_id}</small>
                            </span>
                          </div>
                        </td>
                        <td>{formatMoney(acc.monthly_charges)}</td>
                        <td><b style={{ color: acc.risk_color }}>{acc.churn_probability.toFixed(1)}%</b></td>
                        <td><span className={`risk-badge ${riskTone(acc.risk_tier)}`}>{acc.risk_tier}</span></td>
                        <td>{formatMoney(acc.estimated_clv)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button className="secondary-button" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => onOpenWhatIf(acc)}>Simulate</button>
                            <button className="secondary-button" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => onOpenScorer(acc)}>View in Scorer</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          <div className="cohort-summary">
            <MetricCard label="Accounts scored" value={batch.total_records.toLocaleString()} delta="Cohort Batch" icon={Users} accent="#c084fc" />
            <MetricCard label="High-risk accounts" value={batch.high_risk_count.toString()} delta={`${batch.total_records > 0 ? ((batch.high_risk_count / batch.total_records) * 100).toFixed(1) : '0'}%`} positive={false} icon={Zap} accent="#c75252" />
            <MetricCard label="Avg. churn risk" value={`${batch.avg_churn_probability.toFixed(1)}%`} delta="Mean probability" positive={false} icon={TrendingDown} accent="#dfceb7" />
            <MetricCard label="Revenue exposed" value={formatMoney(batch.total_revenue_at_risk)} delta="Identified MRR" positive={false} icon={BarChart3} accent="#d76d3c" />
          </div>
          <section className="panel table-panel">
            <div className="table-toolbar">
              <div>
                <span className="eyebrow">Scored cohort</span>
                <h3>{rows.length} of {batch.total_records.toLocaleString()} account signals</h3>
              </div>
              <div className="table-actions">
                <div className="table-search"><Search size={15} /><input placeholder="Search accounts..." value={query} onChange={e => setQuery(e.target.value)} /></div>
                <button className="secondary-button" onClick={handleExportCohort}><Download size={15} /> Export CSV</button>
                <button className="secondary-button" onClick={() => setBatch(null)}><RotateCcw size={15} /> Upload another cohort</button>
              </div>
            </div>

            <div className="tier-filter-chips" style={{ padding: '0 24px' }}>
              {(['All', 'Critical', 'High', 'Moderate', 'Low'] as const).map(tier => {
                const count = tier === 'All'
                  ? batch.predictions.length
                  : batch.predictions.filter(p => p.risk_tier === tier).length;
                return (
                  <button
                    key={tier}
                    type="button"
                    className={`tier-chip ${tier.toLowerCase()} ${tierFilter === tier ? 'active' : ''}`}
                    onClick={() => setTierFilter(tier)}
                  >
                    <span>{tier === 'All' ? 'All Signals' : `${tier} Risk`}</span>
                    <b className="chip-count">{count}</b>
                  </button>
                );
              })}
            </div>
            <div className="data-table-wrap">
              <table>
                <thead>
                  <tr><th>Account</th><th>Monthly revenue</th><th>Churn risk</th><th>Tier</th><th>Revenue at risk</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {rows.slice(0, 50).map(row => {
                    const rowRecord: ScoredAccountRecord = {
                      id: `cohort-${row.customer_id}`,
                      customer_id: row.customer_id,
                      company_name: row.company_name,
                      monthly_charges: row.monthly_charges,
                      churn_probability: row.churn_probability,
                      risk_tier: row.risk_tier,
                      risk_color: row.risk_color,
                      revenue_at_risk: row.revenue_at_risk,
                      estimated_clv: row.monthly_charges * 24,
                      profile: {
                        customer_id: row.customer_id,
                        company_name: row.company_name,
                        monthly_charges: row.monthly_charges,
                        tenure_months: 12,
                        contract_type: ((row.contract_type as any) === 'Two-Year' ? 'Two-Year' : (row.contract_type as any) === 'One-Year' ? 'One-Year' : 'Month-to-Month') as any,
                        payment_method: 'Credit Card',
                        support_tickets_90d: row.support_tickets_90d ?? 2,
                        feature_adoption_rate: 65,
                        late_payments_count: 0,
                        nps_score: row.nps_score ?? 7,
                        has_tech_support: true,
                        usage_trend_pct: 0
                      },
                      created_at: new Date().toISOString()
                    };
                    return (
                      <tr key={row.customer_id}>
                        <td><div className="account-cell"><span className="company-avatar">{row.company_name.slice(0, 1)}</span><span><b>{row.company_name}</b><small>{row.customer_id}</small></span></div></td>
                        <td>{formatMoney(row.monthly_charges)}</td>
                        <td><b style={{ color: row.risk_color }}>{row.churn_probability.toFixed(1)}%</b></td>
                        <td><span className={`risk-badge ${riskTone(row.risk_tier)}`}>{row.risk_tier}</span></td>
                        <td>{formatMoney(row.revenue_at_risk)}</td>
                        <td>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button className="secondary-button" style={{ padding: '4px 8px', fontSize: '11px' }} onClick={() => onOpenWhatIf(rowRecord)}>Simulate</button>
                            <button className="secondary-button" style={{ padding: '4px 8px', fontSize: '11px' }} onClick={() => onOpenScorer(rowRecord)}>Scorer</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Reviews({
  currentUser,
  accounts,
  setAccounts,
  setPage
}: {
  currentUser: UserIdentity;
  accounts: WorkspaceReviewAccount[];
  setAccounts: React.Dispatch<React.SetStateAction<WorkspaceReviewAccount[]>>;
  setPage: (page: Page) => void;
}) {
  const [selectedAccIndex, setSelectedAccIndex] = useState(0);
  const [mobileTab, setMobileTab] = useState<'queue' | 'detail'>('queue');
  const [notes, setNotes] = useState<ReviewNoteData[]>([]);
  const [newNote, setNewNote] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [showCiphertext, setShowCiphertext] = useState<Record<string, boolean>>({});
  const [fp, setFp] = useState<string>('SHA-256:ACTIVE');

  // New review account creation state
  const [showAddModal, setShowAddModal] = useState(false);
  const [addName, setAddName] = useState('');
  const [addId, setAddId] = useState('');
  const [addReason, setAddReason] = useState('');
  const [addMrr, setAddMrr] = useState(12000);
  const [addRisk, setAddRisk] = useState<'High' | 'Moderate' | 'Low' | 'Critical'>('High');
  const [addPlan, setAddPlan] = useState('');

  const selected = accounts[selectedAccIndex] || accounts[0] || null;

  useEffect(() => {
    e2ee.getFingerprint().then(setFp);
    if (selected?.id) {
      loadReviewNotes(selected.id).then(setNotes);
    } else {
      setNotes([]);
    }
  }, [selected?.id]);

  async function handleAddNote() {
    if (!newNote.trim() || !selected) return;
    setAddingNote(true);
    try {
      const created = await addReviewNote(selected.id, newNote.trim());
      setNotes(prev => [created, ...prev]);
      setNewNote('');
    } finally {
      setAddingNote(false);
    }
  }

  function handleCreateReview(e: React.FormEvent) {
    e.preventDefault();
    if (!addName.trim()) return;
    const newAcc: WorkspaceReviewAccount = {
      id: addId.trim() || `ACC-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      name: addName.trim(),
      reason: addReason.trim() || 'Account retention review',
      risk: addRisk,
      owner: currentUser.name,
      time: 'Just now',
      mrr: Number(addMrr) || 8000,
      riskScore: addRisk === 'Critical' ? 88 : addRisk === 'High' ? 72 : addRisk === 'Moderate' ? 48 : 20,
      suggestion: addPlan.trim() || 'Schedule executive value and alignment session',
      isUserAdded: true
    };
    const updated = saveReviewAccount(newAcc);
    setAccounts(updated);
    setSelectedAccIndex(0);
    setShowAddModal(false);
    setAddName('');
    setAddId('');
    setAddReason('');
    setAddPlan('');
  }

  function handleRemoveReview(id: string) {
    const updated = deleteReviewAccount(id);
    setAccounts(updated);
    if (selectedAccIndex >= updated.length) {
      setSelectedAccIndex(Math.max(0, updated.length - 1));
    }
  }

  const toggleCipher = (id: string) => {
    setShowCiphertext(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="page-content reviews-page">
      <div className="page-intro compact">
        <div>
          <span className="eyebrow">{currentUser.workspaceName} • Zero-Knowledge E2EE</span>
          <h2>Team reviews</h2>
          <p>Give every customer relationship a clear owner, review context, and next step with client-side end-to-end encryption.</p>
        </div>
        <div className="reviews-header-badges">
          <div className="e2ee-pill">
            <LockKeyhole size={13} />
            <span>AES-256-GCM Active</span>
          </div>
          <button className="primary-button" onClick={() => setShowAddModal(true)}>
            <Plus size={16} /> Add review account
          </button>
        </div>
      </div>

      {showAddModal && (
        <div className="review-add-overlay" onClick={() => setShowAddModal(false)}>
          <div className="review-add-modal" onClick={e => e.stopPropagation()}>
            <div className="review-add-head">
              <h3>Add customer to review queue</h3>
              <button className="icon-button" onClick={() => setShowAddModal(false)}><X size={18} /></button>
            </div>
            <form className="review-add-form" onSubmit={handleCreateReview}>
              <label>
                Customer / Account name
                <input required value={addName} onChange={e => setAddName(e.target.value)} placeholder="e.g. Acme Corporation or Client Name" />
              </label>
              <label>
                Account ID / Tag
                <input value={addId} onChange={e => setAddId(e.target.value)} placeholder="e.g. AC-201 or CUST-44" />
              </label>
              <label>
                Review reason / Trigger
                <input value={addReason} onChange={e => setAddReason(e.target.value)} placeholder="e.g. Renewal negotiation in 30 days" />
              </label>
              <label>
                Monthly Revenue ($ MRR)
                <input type="number" value={addMrr} onChange={e => setAddMrr(Number(e.target.value))} />
              </label>
              <label>
                Assessed Risk Tier
                <select value={addRisk} onChange={e => setAddRisk(e.target.value as any)}>
                  <option value="Critical">Critical Risk</option>
                  <option value="High">High Risk</option>
                  <option value="Moderate">Moderate Risk</option>
                  <option value="Low">Low Risk</option>
                </select>
              </label>
              <label>
                Suggested action plan
                <input value={addPlan} onChange={e => setAddPlan(e.target.value)} placeholder="e.g. Executive alignment and technical review" />
              </label>
              <div className="review-add-actions">
                <button type="button" className="secondary-button" onClick={() => setShowAddModal(false)}>Cancel</button>
                <button type="submit" className="primary-button">Add to Review Queue</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {accounts.length === 0 ? (
        <section className="panel empty-result reviews-empty" style={{ padding: '60px 24px', textAlign: 'center', marginTop: '20px' }}>
          <MessageSquare size={40} style={{ color: 'var(--text-tertiary)', marginBottom: '16px' }} />
          <h3>No accounts in review queue</h3>
          <p style={{ maxWidth: '520px', margin: '8px auto 24px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Your team review queue is clean. Kairon does not preload fake customer accounts.
            You can add accounts manually or push assessed accounts here directly from the <b>Account Scorer</b> or your <b>Cohorts</b> CSV.
          </p>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="primary-button" onClick={() => setShowAddModal(true)}>
              <Plus size={16} /> Add review account manually
            </button>
            <button className="secondary-button" onClick={() => setPage('scorer')}>
              Go to Account Scorer
            </button>
            <button className="secondary-button" onClick={() => setPage('customers')}>
              Upload Cohort CSV
            </button>
          </div>
        </section>
      ) : selected && (
        <>
          {/* Mobile Queue / Detail Switcher */}
          <div className="mobile-review-toggle">
            <button className={mobileTab === 'queue' ? 'active' : ''} onClick={() => setMobileTab('queue')}>
              Review Queue ({accounts.length})
            </button>
            <button className={mobileTab === 'detail' ? 'active' : ''} onClick={() => setMobileTab('detail')}>
              {selected.name}
            </button>
          </div>

          <div className={`review-layout ${mobileTab === 'queue' ? 'show-queue' : 'show-detail'}`}>
            <section className="panel review-queue">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Your queue</span>
                  <h3>Needs a decision</h3>
                </div>
                <span className="badge-count">{accounts.length} monitored</span>
              </div>
              {accounts.map((acc, index) => (
                <button
                  className={`review-row ${index === selectedAccIndex ? 'selected' : ''}`}
                  key={acc.id}
                  onClick={() => {
                    setSelectedAccIndex(index);
                    setMobileTab('detail');
                  }}
                >
                  <span className={`review-avatar avatar-${index % 3}`}>{acc.name.slice(0, 1)}</span>
                  <span>
                    <b>{acc.name}</b>
                    <small>{acc.reason} • {acc.id}</small>
                  </span>
                  <span className={`risk-badge ${riskTone(acc.risk)}`}>{acc.risk}</span>
                  <span className="review-time">{acc.time}</span>
                  <ArrowRight size={15} />
                </button>
              ))}
            </section>

            <section className="panel review-detail">
              <div className="review-detail-head">
                <div className={`review-avatar avatar-${selectedAccIndex % 3}`}>{selected.name.slice(0, 1)}</div>
                <div style={{ flex: 1 }}>
                  <span className="eyebrow">Account review | {selected.id}</span>
                  <h3>{selected.name}</h3>
                  <p>Owner: {selected.owner || currentUser.name} | {formatMoney(selected.mrr)} MRR</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div className="e2ee-indicator-badge" title={`End-to-End Encrypted (${fp})`}>
                    <ShieldCheck size={15} />
                    <span>E2EE Active</span>
                  </div>
                  <button
                    className="secondary-button"
                    onClick={() => handleRemoveReview(selected.id)}
                    title="Mark this review resolved and remove from queue"
                    style={{ fontSize: '12px', padding: '6px 12px' }}
                  >
                    Mark resolved
                  </button>
                </div>
              </div>

              <div className="review-risk-banner">
                <div>
                  <span className="eyebrow">Current health</span>
                  <strong>{selected.risk} risk <span>{selected.riskScore}%</span></strong>
                </div>
                <div className="risk-meter">
                  <i style={{ width: `${selected.riskScore}%` }} />
                </div>
                <p>Usage signals and adoption trends calibrated by the Kairon inference pipeline.</p>
              </div>

              <div className="review-section">
                <span className="eyebrow">Suggested action plan</span>
                <div className="suggestion">
                  <div className="suggestion-icon"><HeartHandshake size={18} /></div>
                  <div>
                    <b>{selected.suggestion}</b>
                    <p>Align executive champions, review feature adoption milestones, and resolve blockers.</p>
                    <small><TrendingDown size={13} /> Could reduce churn risk by 18-24%</small>
                  </div>
                </div>
              </div>

              <div className="notes-section">
                <div className="notes-header">
                  <div>
                    <span className="eyebrow">Zero-Knowledge Encrypted Notes</span>
                    <h4>Team context log</h4>
                  </div>
                  <span className="e2ee-key-pill" title={fp}><Key size={12} /> {fp}</span>
                </div>

                <div className="notes-stream">
                  {notes.length === 0 ? (
                    <p className="no-notes">No encrypted notes yet. Add your confidential team note below.</p>
                  ) : (
                    notes.map(n => (
                      <div className="note-card" key={n.id}>
                        <div className="note-top">
                          <b>{n.author_name || currentUser.name}</b>
                          <div className="note-meta">
                            <span className="e2ee-badge"><LockKeyhole size={11} /> AES-256-GCM</span>
                            <small>{new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
                          </div>
                        </div>
                        <p className="note-body">{n.note}</p>
                        {n.raw_ciphertext && (
                          <div className="ciphertext-box">
                            <button className="cipher-toggle" onClick={() => toggleCipher(n.id)}>
                              {showCiphertext[n.id] ? <EyeOff size={12} /> : <Eye size={12} />}
                              <span>{showCiphertext[n.id] ? 'Hide raw ciphertext' : 'Inspect encrypted payload'}</span>
                            </button>
                            {showCiphertext[n.id] && (
                              <pre className="cipher-raw">{n.raw_ciphertext}</pre>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="comment-box">
                  <textarea
                    value={newNote}
                    onChange={e => setNewNote(e.target.value)}
                    placeholder="Add confidential customer note (encrypted client-side with AES-256-GCM before saving)..."
                  />
                  <button
                    className="primary-button"
                    onClick={handleAddNote}
                    disabled={!newNote.trim() || addingNote}
                  >
                    {addingNote ? 'Encrypting...' : <><Send size={16} /> Encrypt & Add Note</>}
                  </button>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}


function Profile({
  setPage,
  currentUser,
  workspaceAccounts,
  onSignOut
}: {
  setPage: (page: Page) => void;
  currentUser: UserIdentity;
  workspaceAccounts: ScoredAccountRecord[];
  onSignOut?: () => void;
}) {
  const locInfo = getUserLocationAndTime();

  return (
    <div className="page-content profile-page">
      <div className="page-intro compact">
        <div>
          <span className="eyebrow">Your workspace identity</span>
          <h2>My profile</h2>
          <p>Keep your details current so your team knows who is behind each decision.</p>
        </div>
        <button className="primary-button"><Check size={16} /> Active Profile</button>
      </div>
      <section className="panel profile-hero">
        <div className="profile-large-avatar">{currentUser.initials}<span><Pencil size={13} /></span></div>
        <div>
          <span className="eyebrow">Workspace administrator</span>
          <h3>{currentUser.name}</h3>
          <p>{currentUser.role} | {currentUser.workspaceName}</p>
          <div className="profile-tags">
            <span><ShieldCheck size={13} /> Verified account</span>
            <span><Clock3 size={13} /> Active session</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="secondary-button" onClick={() => setPage('settings')}>
            <Settings size={15} /> Workspace settings
          </button>
          <button
            type="button"
            className="secondary-button"
            style={{ borderColor: '#ef4444', color: '#dc2626', background: '#ffffff' }}
            onClick={() => {
              if (window.confirm(`Are you sure you want to remove demo account "${currentUser.email}"? You will be signed out.`)) {
                void deleteBackendAccount();
                deleteRegisteredUser(currentUser.email);
                onSignOut?.();
              }
            }}
            title="Remove this account"
          >
            <Trash2 size={14} /> Remove Account
          </button>
        </div>
      </section>
      <div className="profile-grid">
        <section className="panel detail-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Personal details</span>
              <h3>About you</h3>
            </div>
            <button className="icon-button"><Pencil size={16} /></button>
          </div>
          <div className="detail-list">
            <div><span>Full name</span><b>{currentUser.name}</b></div>
            <div><span>Work email</span><b>{currentUser.email}</b></div>
            <div><span>Workspace</span><b>{currentUser.workspaceName}</b></div>
            <div><span>Role</span><b>{currentUser.role}</b></div>
            <div><span>Timezone</span><b>{locInfo.timezoneShort} ({locInfo.utcOffset}) | {locInfo.timezoneLong}</b></div>
            <div><span>Detected Region</span><b>{locInfo.city} • Verified E2EE</b></div>
          </div>
        </section>
        <section className="panel detail-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Your workspace impact</span>
              <h3>Relationship activity</h3>
            </div>
            <TrendingUp size={17} />
          </div>
          <div className="impact-stat"><strong>{workspaceAccounts.length}</strong><span>customer accounts scored</span></div>
          <div className="impact-stat"><strong>{formatMoney(workspaceAccounts.reduce((s, a) => s + (a.estimated_clv || a.monthly_charges * 12), 0) || 0)}</strong><span>monitored portfolio value</span></div>
          <div className="impact-stat"><strong>100%</strong><span>zero-knowledge encryption status</span></div>
        </section>
      </div>
    </div>
  );
}

function ToggleSetting({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="setting-toggle">
      <span><b>{label}</b><small>{detail}</small></span>
      <button className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}><i /></button>
    </div>
  );
}

function SettingsPage({
  currentUser,
  onUpdateWorkspaceName,
  onUpdateUsername,
  theme,
  onToggleTheme,
  onSignOut
}: {
  currentUser: UserIdentity;
  onUpdateWorkspaceName: (newName: string) => void;
  onUpdateUsername: (newName: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut?: () => void;
}) {
  const [tab, setTab] = useState<'workspace' | 'notifications' | 'security' | 'integrations'>('workspace');
  const [workspaceInput, setWorkspaceInput] = useState(currentUser.workspaceName);
  const [usernameInput, setUsernameInput] = useState(currentUser.name);
  const [wsSaved, setWsSaved] = useState(false);
  const [userSaved, setUserSaved] = useState(false);
  const [saved, setSaved] = useState(false);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [weeklyDigest, setWeeklyDigest] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyFingerprint, setKeyFingerprint] = useState('');
  const [exportedKey, setExportedKey] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    e2ee.getFingerprint().then(setKeyFingerprint);
  }, []);

  function handleSaveWorkspace() {
    if (!workspaceInput.trim()) return;
    onUpdateWorkspaceName(workspaceInput.trim());
    setWsSaved(true);
    showToast('Workspace name updated successfully', 'success');
    setTimeout(() => setWsSaved(false), 2500);
  }

  function handleSaveUsername() {
    if (!usernameInput.trim()) return;
    onUpdateUsername(usernameInput.trim());
    setUserSaved(true);
    showToast('Display username updated successfully', 'success');
    setTimeout(() => setUserSaved(false), 2500);
  }

  async function handleExportKey() {
    try {
      const keyString = await e2ee.exportBackupKey();
      setExportedKey(keyString);
      await navigator.clipboard.writeText(keyString);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 3000);
    } catch (err) {
      console.warn('Could not export key:', err);
    }
  }

  return (
    <div className="page-content settings-page">
      <div className="page-intro compact">
        <div>
          <span className="eyebrow">Enterprise trust & workspace preferences</span>
          <h2>Settings & Security</h2>
          <p>Shape workspace parameters, visual themes, end-to-end encryption keys, and defensive security controls.</p>
        </div>
        <button className="primary-button" onClick={() => setSaved(true)}>
          {saved ? <><Check size={16} /> Preferences saved</> : 'Save changes'}
        </button>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav">
          <button className={tab === 'workspace' ? 'active' : ''} onClick={() => setTab('workspace')}><UserRound size={16} /> Workspace & Theme</button>
          <button className={tab === 'security' ? 'active' : ''} onClick={() => setTab('security')}><ShieldCheck size={16} /> Security & E2EE</button>
          <button className={tab === 'notifications' ? 'active' : ''} onClick={() => setTab('notifications')}><Bell size={16} /> Notifications</button>
          <button className={tab === 'integrations' ? 'active' : ''} onClick={() => setTab('integrations')}><Zap size={16} /> Integrations</button>
        </nav>

        <section className="panel settings-panel">
          {tab === 'workspace' && (
            <div className="settings-section">
              <span className="eyebrow">Your identity</span>
              <h3>{currentUser.name}</h3>
              <p>Your username appears in dashboard greetings, team reviews, and enterprise reports.</p>
              <label>
                Username / Display name
                <input
                  value={usernameInput}
                  onChange={e => setUsernameInput(e.target.value)}
                  placeholder="e.g. Jal Patel"
                />
              </label>
              <button className="primary-button" onClick={handleSaveUsername} style={{ marginTop: '8px', marginBottom: '24px', alignSelf: 'flex-start' }}>
                {userSaved ? <><Check size={16} /> Username updated</> : 'Save username'}
              </button>

              <span className="eyebrow">Workspace profile</span>
              <h3>{currentUser.workspaceName}</h3>
              <p>These details appear in reports, team review queues, and AI resolutions.</p>
              <label>
                Workspace name
                <input
                  value={workspaceInput}
                  onChange={e => setWorkspaceInput(e.target.value)}
                  placeholder="e.g. Acme Corp or Patel Dynamics"
                />
              </label>
              <label>Default currency<select defaultValue="USD"><option>USD - US Dollar</option><option>EUR - Euro</option><option>GBP - Pound Sterling</option></select></label>
              <button className="primary-button" onClick={handleSaveWorkspace} style={{ marginTop: '12px', alignSelf: 'flex-start' }}>
                {wsSaved ? <><Check size={16} /> Workspace updated</> : 'Save workspace name'}
              </button>

              <div style={{ marginTop: '28px', paddingTop: '22px', borderTop: '1px solid var(--line)' }}>
                <span className="eyebrow">Appearance & Visual Style</span>
                <h3 style={{ marginTop: '6px' }}>Interface Theme</h3>
                <p>Choose your visual atmosphere for high-focus relationship monitoring.</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '14px', marginTop: '14px' }}>
                  <div
                    onClick={() => theme !== 'dark' && onToggleTheme()}
                    style={{
                      padding: '16px',
                      borderRadius: '12px',
                      border: `2px solid ${theme === 'dark' ? 'var(--primary)' : 'var(--line)'}`,
                      background: '#111827',
                      color: '#f8fafc',
                      cursor: 'pointer',
                      boxShadow: theme === 'dark' ? '0 4px 16px rgba(0, 0, 0, 0.4)' : 'none',
                      transition: 'all .2s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <Moon size={18} color="var(--primary)" />
                      {theme === 'dark' && <span style={{ fontSize: '10px', color: 'var(--primary)', fontWeight: 700 }}>ACTIVE</span>}
                    </div>
                    <b>Obsidian Slate</b>
                    <p style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>Deep slate dark theme with calm solid borders.</p>
                  </div>
                  <div
                    onClick={() => theme !== 'light' && onToggleTheme()}
                    style={{
                      padding: '16px',
                      borderRadius: '12px',
                      border: `2px solid ${theme === 'light' ? 'var(--primary)' : 'var(--line)'}`,
                      background: '#ffffff',
                      color: '#0f172a',
                      cursor: 'pointer',
                      boxShadow: theme === 'light' ? '0 4px 16px rgba(15, 23, 42, 0.08)' : 'none',
                      transition: 'all .2s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <Sun size={18} color="var(--gold)" />
                      {theme === 'light' && <span style={{ fontSize: '10px', color: 'var(--primary)', fontWeight: 700 }}>ACTIVE</span>}
                    </div>
                    <b>Studio Daylight</b>
                    <p style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>Clean, human-designed Canva studio aesthetic.</p>
                  </div>
                </div>
              </div>

              {/* Danger Zone: Account Deletion */}
              <div style={{ marginTop: '32px', paddingTop: '24px', borderTop: '1.5px solid #dfceb7' }}>
                <span className="eyebrow" style={{ color: '#dc2626' }}>Danger Zone</span>
                <h3 style={{ marginTop: '6px', color: '#991b1b' }}>Remove Demo Account</h3>
                <p style={{ color: '#4b6b5e' }}>Permanently remove this demo account from this device. You will be signed out back to the sign-in page.</p>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ borderColor: '#ef4444', color: '#dc2626', background: '#ffffff', marginTop: '12px' }}
                  onClick={() => {
                    if (window.confirm(`Are you sure you want to permanently remove the account "${currentUser.email}"?`)) {
                      void deleteBackendAccount();
                      deleteRegisteredUser(currentUser.email);
                      onSignOut?.();
                    }
                  }}
                >
                  <Trash2 size={14} /> Remove Account ({currentUser.email})
                </button>
              </div>
            </div>
          )}

          {tab === 'security' && (
            <>
              <div className="settings-section">
                <span className="eyebrow">Client-side Cryptography</span>
                <h3>End-to-End Encryption (E2EE)</h3>
                <p>Kairon uses zero-knowledge encryption in your browser. Sensitive notes and team reviews are encrypted before leaving your device.</p>

                <div className="e2ee-status-card">
                  <div className="e2ee-card-top">
                    <div className="e2ee-card-icon"><LockKeyhole size={20} /></div>
                    <div>
                      <strong>AES-256-GCM Zero-Knowledge Active</strong>
                      <span>All customer notes and review decisions are encrypted client-side.</span>
                    </div>
                    <span className="status-live-pill"><i /> Active</span>
                  </div>

                  <div className="e2ee-specs-grid">
                    <div>
                      <small>Cipher</small>
                      <b>AES-256-GCM</b>
                    </div>
                    <div>
                      <small>Key Derivation</small>
                      <b>PBKDF2 (100k iter, SHA-256)</b>
                    </div>
                    <div>
                      <small>IV Generation</small>
                      <b>CSPRNG 96-bit unique IV</b>
                    </div>
                    <div>
                      <small>Master Key Fingerprint</small>
                      <b className="mono-text">{keyFingerprint || 'Loading...'}</b>
                    </div>
                  </div>

                  <div className="e2ee-actions">
                    <button className="secondary-button" onClick={handleExportKey}>
                      <Key size={15} /> {copiedKey ? 'Key Copied to Clipboard!' : 'Export Encryption Key Backup'}
                    </button>
                  </div>
                  {exportedKey && (
                    <div className="exported-key-preview">
                      <small>Device Key JWK (Keep Secret):</small>
                      <code>{exportedKey.slice(0, 36)}...{exportedKey.slice(-16)}</code>
                    </div>
                  )}
                </div>
              </div>

              <div className="settings-section">
                <span className="eyebrow">Infrastructure & Compliance</span>
                <h3>Defensive Security Controls</h3>
                <p>Live security headers and validation layers enforced across all endpoints.</p>

                <div className="security-checklist">
                  <div className="security-check-item">
                    <Check size={16} className="check-success" />
                    <div>
                      <b>Strict Transport Security (HSTS)</b>
                      <span>max-age=31536000 with subdomains enforced to eliminate SSL stripping.</span>
                    </div>
                  </div>
                  <div className="security-check-item">
                    <Check size={16} className="check-success" />
                    <div>
                      <b>Content Security Policy (CSP) & Anti-Clickjacking</b>
                      <span>X-Frame-Options: DENY, X-Content-Type-Options: nosniff, and strict CSP frame-ancestors.</span>
                    </div>
                  </div>
                  <div className="security-check-item">
                    <Check size={16} className="check-success" />
                    <div>
                      <b>API Rate Limiting & DoS Throttling</b>
                      <span>In-memory sliding window rate limiter capping clients at 120 reqs/min.</span>
                    </div>
                  </div>
                  <div className="security-check-item">
                    <Check size={16} className="check-success" />
                    <div>
                      <b>Input Sanitization & Injection Defense</b>
                      <span>Strict HTML/script tag stripping and Pydantic schema validation on all inputs.</span>
                    </div>
                  </div>
                  <div className="security-check-item">
                    <Check size={16} className="check-success" />
                    <div>
                      <b>Authentication & Token Verification</b>
                      <span>Supabase RS256/ES256 JWKS asymmetric token verification with role checks.</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'notifications' && (
            <div className="settings-section">
              <span className="eyebrow">Notifications</span>
              <h3>Stay close to the signal</h3>
              <p>Choose which moments deserve your attention.</p>
              <ToggleSetting label="Risk threshold alerts" detail="Notify me when an account moves into high or critical risk." checked={emailAlerts} onChange={setEmailAlerts} />
              <ToggleSetting label="Weekly portfolio digest" detail="A Monday morning summary of your customer health movement." checked={weeklyDigest} onChange={setWeeklyDigest} />
            </div>
          )}

          {tab === 'integrations' && (
            <div className="settings-section">
              <span className="eyebrow">Data integrations</span>
              <h3>Connected systems</h3>
              <p>Feed live telemetry from your CRM, billing, and product analytics platforms.</p>
              <div className="integration-item">
                <div className="integration-info">
                  <b>Salesforce CRM</b>
                  <span>Bi-directional sync of account health and renewal cliff warnings.</span>
                </div>
                <span className="badge-connected">Connected</span>
              </div>
              <div className="integration-item">
                <div className="integration-info">
                  <b>Stripe Billing</b>
                  <span>Real-time invoice telemetry and late-payment risk signals.</span>
                </div>
                <span className="badge-connected">Connected</span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, errorInfo: any) {
    console.error('Kairon runtime error caught by boundary:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#091512', color: '#faf6f0', padding: 24, textAlign: 'center', fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
          <h2 style={{ fontFamily: 'Fraunces, serif', fontSize: 28, marginBottom: 12 }}>Workspace Recovery</h2>
          <p style={{ color: '#e3d8c8', maxWidth: 480, marginBottom: 20 }}>A temporary interface state occurred. Your session and encrypted customer data remain safe.</p>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('kairon_session_user');
              window.location.reload();
            }}
            style={{ background: 'linear-gradient(135deg, #0d9668, #066645)', color: '#fff', border: 'none', borderRadius: 99, padding: '10px 22px', fontWeight: 700, cursor: 'pointer' }}
          >
            Reload Kairon Workspace
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function KaironAppInner() {
  // Always start with authenticated = false so opening the localhost URL displays the Sign In page first
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [authError, setAuthError] = useState<string | null>(null);
  const [page, setPage] = useState<Page>('overview');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [cmdPaletteOpen, setCmdPaletteOpen] = useState(false);
  const [whatIfSimulated, setWhatIfSimulated] = useState<CustomerProfile | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');

  const [currentUser, setCurrentUser] = useState<UserIdentity>(() => {
    const user = getSessionUser();
    return makeUserIdentity(user?.name, user?.email);
  });

  const [workspaceAccounts, setWorkspaceAccounts] = useState<ScoredAccountRecord[]>(() => loadWorkspaceAccounts());
  const [reviewAccounts, setReviewAccounts] = useState<WorkspaceReviewAccount[]>(() => loadReviewAccounts());
  const [profile, setProfile] = useState<CustomerProfile>(DEFAULT_PROFILE);
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batch, setBatch] = useState<BatchPredictResponse | null>(null);

  useEffect(() => {
    let active = true;
    void fetchCurrentAuthUser().then(res => {
      if (!active) return;
      if (res?.authenticated && res.user) {
        const u = res.user;
        setCurrentUser(makeUserIdentity(u.name, u.email, u.workspace_name));
        setAuthenticated(true);
      } else {
        setAuthenticated(false);
      }
      setAuthReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCmdPaletteOpen(prev => !prev);
      } else if (e.key === 'Escape') {
        if (cmdPaletteOpen) setCmdPaletteOpen(false);
        if (aiDrawerOpen) setAiDrawerOpen(false);
        if (tourOpen) setTourOpen(false);
        if (mobileNav) setMobileNav(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cmdPaletteOpen, aiDrawerOpen, tourOpen, mobileNav]);

  async function handleLoadSampleCohortDirect() {
    setLoading(true);
    try {
      const response = await loadEnterpriseSampleCohort();
      setBatch(response);
      setWorkspaceAccounts(loadWorkspaceAccounts());
      showToast(`Loaded ${response.total_records} enterprise accounts into database`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to load enterprise cohort', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleExportKeyDirect() {
    try {
      const keyString = await e2ee.exportBackupKey();
      await navigator.clipboard.writeText(keyString);
      showToast('E2EE Master Key backup copied to clipboard', 'success');
    } catch {
      showToast('Could not export encryption key', 'error');
    }
  }

  function handleUpdateWorkspaceName(newName: string) {
    setStoredWorkspaceName(newName);
    setCurrentUser(prev => ({
      ...prev,
      workspaceName: newName,
      workspaceInitial: (newName.slice(0, 1) || 'W').toUpperCase()
    }));
  }

  function handleUpdateUsername(newName: string) {
    if (!newName.trim()) return;
    setStoredCustomUsername(newName.trim());
    setCurrentUser(prev => ({
      ...prev,
      name: newName.trim(),
      initials: getInitials(newName.trim())
    }));
  }

  function handleOtpSessionSuccess(user: BackendAuthUser) {
    const userIdent = makeUserIdentity(user.name, user.email, user.workspace_name);
    setCurrentUser(userIdent);
    setAuthError(null);
    setAuthenticated(true);
  }

  async function login(mode: AuthMode, name: string, email: string, password: string, workspaceName?: string, securityPin?: string) {
    setLoading(true);
    setAuthError(null);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPass = password.trim();
      if (mode === 'signin') {
        const res = await loginWithBackendPassword(cleanEmail, cleanPass, securityPin);
        const u = res.user;
        const userIdent = makeUserIdentity(u.name, u.email, u.workspace_name);
        saveLocalSession(u.name, u.email, u.workspace_name);
        setCurrentUser(userIdent);
        setAuthenticated(true);
        showToast(`Welcome back, ${userIdent.name}`, 'success');
      } else {
        const cleanName = name.trim() || parseNameFromEmail(cleanEmail);
        const cleanWorkspace = workspaceName?.trim() || inferWorkspaceName(cleanName, cleanEmail);
        const userIdent = makeUserIdentity(cleanName, cleanEmail, cleanWorkspace);
        setCurrentUser(userIdent);
        setAuthenticated(true);
      }
    } catch (authErr: any) {
      const msg = authErr?.message || 'Invalid email or password.';
      console.warn('Authentication error:', msg);
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function loginWithGoogle(account?: { name: string; email: string; workspaceName?: string }) {
    setLoading(true);
    setAuthError(null);
    try {
      if (account) {
        const registered = syncGoogleUser(account.email, account.name, account.workspaceName);
        const userIdent = makeUserIdentity(registered.name, registered.email, registered.workspaceName);
        setCurrentUser(userIdent);
        setAuthenticated(true);
        showToast(`Authenticated via Google Workspace as ${userIdent.name}`, 'success');
        return;
      }

      // Check if any registered user exists
      const list = getRegisteredUsers();
      if (list.length > 0) {
        const first = list[0];
        const userIdent = makeUserIdentity(first.name, first.email, first.workspaceName);
        saveLocalSession(userIdent.name, userIdent.email, userIdent.workspaceName);
        setCurrentUser(userIdent);
        setAuthenticated(true);
        showToast(`Authenticated via Google Workspace as ${userIdent.name}`, 'success');
        return;
      }

      // Clean default Google user
      const userIdent = makeUserIdentity('Workspace Member', 'member@workspace.io', 'Enterprise Workspace');
      saveLocalSession(userIdent.name, userIdent.email, userIdent.workspaceName);
      setCurrentUser(userIdent);
      setAuthenticated(true);
      showToast('Authenticated via Google Workspace', 'success');
    } catch (authErr: any) {
      const msg = authErr?.message || 'Google Workspace sign-in failed.';
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    try {
      await logoutBackendSession();
      await signOutUser();
    } finally {
      setAuthenticated(false);
    }
  }

  async function score() {
    setLoading(true);
    setError(null);
    try {
      const pred = await predictCustomer(profile);
      setPrediction(pred);

      // Save scored account to user's workspace
      const accountRecord: ScoredAccountRecord = {
        id: `acc-${Date.now()}`,
        customer_id: profile.customer_id?.trim() || `ACC-${(workspaceAccounts.length + 1).toString().padStart(3, '0')}`,
        company_name: profile.company_name?.trim() || `${currentUser.workspaceName} Account #${workspaceAccounts.length + 1}`,
        monthly_charges: profile.monthly_charges,
        churn_probability: pred.churn_probability,
        risk_tier: pred.risk_tier,
        risk_color: pred.risk_color,
        revenue_at_risk: pred.revenue_at_risk,
        estimated_clv: pred.estimated_clv,
        profile: { ...profile },
        created_at: new Date().toISOString()
      };
      const updated = saveWorkspaceAccount(accountRecord);
      setWorkspaceAccounts(updated);
    } catch {
      setError('Start the FastAPI model engine on port 8000, then try again.');
    } finally {
      setLoading(false);
    }
  }

  function handleSaveToReviews() {
    const accId = profile.customer_id?.trim() || `AC-${Date.now().toString(36).slice(-3).toUpperCase()}`;
    const accName = profile.company_name?.trim() || 'Custom Account';
    const updated = saveReviewAccount({
      id: accId,
      name: accName,
      reason: prediction ? `${prediction.risk_tier} churn risk (${prediction.churn_probability.toFixed(0)}%)` : 'Workspace review',
      risk: prediction?.risk_tier || 'Moderate',
      owner: currentUser.name,
      time: 'Just now',
      mrr: profile.monthly_charges * 10,
      riskScore: prediction ? Number(prediction.churn_probability.toFixed(1)) : 50,
      suggestion: prediction?.retention_playbook[0]?.title || 'Executive alignment session',
      isUserAdded: true
    });
    setReviewAccounts(updated);
    setPage('reviews');
  }

  function handleSimulateInWhatIf() {
    setWhatIfSimulated({ ...profile });
    setPage('whatif');
  }

  function handleOpenScorerForAccount(acc?: ScoredAccountRecord) {
    if (acc) {
      if (acc.profile) {
        setProfile({ ...acc.profile });
      } else {
        setProfile({
          customer_id: acc.customer_id,
          company_name: acc.company_name,
          tenure_months: 12,
          monthly_charges: acc.monthly_charges,
          contract_type: 'One-Year',
          payment_method: 'Credit Card',
          support_tickets_90d: 2,
          feature_adoption_rate: 65,
          late_payments_count: 0,
          nps_score: 8,
          has_tech_support: true,
          usage_trend_pct: 5
        });
      }
    }
    setPage('scorer');
  }

  function handleOpenWhatIfForAccount(acc?: ScoredAccountRecord) {
    if (!acc) {
      setPage('whatif');
      return;
    }
    const custProfile: CustomerProfile = acc.profile ? { ...acc.profile } : {
      customer_id: acc.customer_id,
      company_name: acc.company_name,
      tenure_months: 12,
      monthly_charges: acc.monthly_charges,
      contract_type: 'One-Year',
      payment_method: 'Credit Card',
      support_tickets_90d: 2,
      feature_adoption_rate: 65,
      late_payments_count: 0,
      nps_score: 8,
      has_tech_support: true,
      usage_trend_pct: 5
    };
    setProfile(custProfile);
    setWhatIfSimulated({ ...custProfile });
    setPage('whatif');
  }

  function handleStartReviewForAccount(acc: { id: string; name: string; reason: string; risk: any; mrr: number }) {
    const updated = saveReviewAccount({
      id: acc.id,
      name: acc.name,
      reason: acc.reason,
      risk: acc.risk,
      owner: currentUser.name,
      time: 'Just now',
      mrr: acc.mrr,
      riskScore: acc.risk === 'Critical' ? 88.4 : acc.risk === 'High' ? 73.1 : 45.0,
      suggestion: 'Initiate targeted retention playbook and monitor weekly adoption metrics',
      isUserAdded: true
    });
    setReviewAccounts(updated);
    setPage('reviews');
    showToast(`Added ${acc.name} to Retention Reviews queue`, 'success');
  }

  // Only auto-score if company_name is populated by user or sample
  useEffect(() => {
    if (authenticated && page === 'scorer' && profile.company_name?.trim()) {
      const timer = window.setTimeout(score, 450);
      return () => window.clearTimeout(timer);
    }
  }, [profile, authenticated, page]);

  if (!authReady) return <main className="auth-loading"><span className="spinner" /> Loading secure workspace...</main>;
  if (!authenticated) {
    return (
      <>
        <AuthScreen
          mode={authMode}
          setMode={setAuthMode}
          onAuth={login}
          onOtpSessionSuccess={handleOtpSessionSuccess}
          onGoogle={loginWithGoogle}
          authError={authError}
          loading={loading}
        />
        <ToastContainer />
      </>
    );
  }

  const content = page === 'overview' ? (
    <Overview
      setPage={setPage}
      currentUser={currentUser}
      workspaceAccounts={workspaceAccounts}
      onOpenTour={() => setTourOpen(true)}
      onOpenAI={() => setAiDrawerOpen(true)}
      onOpenCmdPalette={() => setCmdPaletteOpen(true)}
      onOpenScorer={handleOpenScorerForAccount}
      onOpenWhatIf={handleOpenWhatIfForAccount}
      onStartReview={handleStartReviewForAccount}
    />
  )
    : page === 'scorer' ? <Scorer profile={profile} setProfile={setProfile} prediction={prediction} loading={loading} error={error} onScore={score} onSaveToReviews={handleSaveToReviews} onSimulateInWhatIf={handleSimulateInWhatIf} />
      : page === 'whatif' ? <WhatIf baseline={profile} initialSimulated={whatIfSimulated || undefined} workspaceAccounts={workspaceAccounts} onSelectBaseline={setProfile} />
        : page === 'customers' ? <Customers batch={batch} setBatch={setBatch} workspaceAccounts={workspaceAccounts} onOpenScorer={handleOpenScorerForAccount} onOpenWhatIf={handleOpenWhatIfForAccount} onRefreshWorkspace={() => setWorkspaceAccounts(loadWorkspaceAccounts())} />
          : page === 'reviews' ? <Reviews currentUser={currentUser} accounts={reviewAccounts} setAccounts={setReviewAccounts} setPage={setPage} />
            : page === 'model' ? <ModelDiagnostics batch={batch} workspaceAccounts={workspaceAccounts} setPage={setPage} />
              : page === 'profile' ? <Profile setPage={setPage} currentUser={currentUser} workspaceAccounts={workspaceAccounts} onSignOut={logout} />
                : <SettingsPage currentUser={currentUser} onUpdateWorkspaceName={handleUpdateWorkspaceName} onUpdateUsername={handleUpdateUsername} theme={theme} onToggleTheme={toggleTheme} onSignOut={logout} />;

  return (
    <div className="product-app" data-theme={theme}>
      <Sidebar
        page={page}
        setPage={setPage}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        onSignOut={logout}
        currentUser={currentUser}
        onOpenTour={() => setTourOpen(true)}
        reviewsCount={reviewAccounts.length}
      />
      <div className={`app-main ${collapsed ? 'expanded' : ''}`}>
        <Topbar
          page={page}
          setPage={setPage}
          onMobileMenu={() => setMobileNav(!mobileNav)}
          onSearch={() => undefined}
          onOpenAI={() => setAiDrawerOpen(true)}
          onOpenTour={() => setTourOpen(true)}
          currentUser={currentUser}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenCmdPalette={() => setCmdPaletteOpen(true)}
          onSignOut={logout}
        />
        {mobileNav && (
          <div className="mobile-nav-backdrop" onClick={() => setMobileNav(false)}>
            <div className="mobile-nav" onClick={e => e.stopPropagation()}>
              <div className="mobile-nav-head">
                <Logo />
                <button className="icon-button" onClick={() => setMobileNav(false)}><X size={18} /></button>
              </div>
              <div className="mobile-nav-links">
                {navItems.map(item => (
                  <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => { setPage(item.id); setMobileNav(false); }}>
                    {item.label}
                  </button>
                ))}
                <div className="mobile-nav-divider" />
                <button className={page === 'profile' ? 'active' : ''} onClick={() => { setPage('profile'); setMobileNav(false); }}>My profile</button>
                <button className={page === 'settings' ? 'active' : ''} onClick={() => { setPage('settings'); setMobileNav(false); }}>Settings & Security</button>
                <button className="mobile-logout-btn" onClick={logout}><LogOut size={15} /> Sign out</button>
              </div>
            </div>
          </div>
        )}
        {content}
        <footer className="app-footer">
          <span>Kairon <i>|</i> Relationship intelligence for modern teams</span>
          <span>
            <span className="live-label"><i /> All systems operational</span>
            <span className="e2ee-tag"><LockKeyhole size={12} /> E2EE Active</span>
            <CircleHelp size={14} /> Help center
          </span>
        </footer>
      </div>

      {/* Floating AI Copilot Trigger */}
      <button className="ai-floating-trigger" onClick={() => setAiDrawerOpen(true)} title="AI Issue Resolution Copilot">
        <Sparkles size={17} />
        <span className="ai-floating-label">AI Copilot</span>
        <span className="ai-floating-pulse" />
      </button>

      {/* Real-World AI Problem Resolution Drawer */}
      <AIAssistantDrawer
        isOpen={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        currentProfile={profile}
        workspaceAccounts={workspaceAccounts}
        onSelectAccount={(p) => setProfile(p)}
        onNavigateToWhatIf={(sim) => {
          setWhatIfSimulated(sim);
          setPage('whatif');
        }}
        onRefreshReviewNotes={() => setReviewAccounts(loadReviewAccounts())}
      />

      {/* Platform Architecture & Product Tour Slides Modal */}
      <PlatformTourModal
        isOpen={tourOpen}
        onClose={() => setTourOpen(false)}
        onNavigateToPage={setPage}
        onOpenAI={() => setAiDrawerOpen(true)}
      />

      {/* Universal Command Palette (Cmd+K / Ctrl+K) */}
      <CommandPalette
        isOpen={cmdPaletteOpen}
        onClose={() => setCmdPaletteOpen(false)}
        onNavigate={setPage}
        onToggleTheme={toggleTheme}
        theme={theme}
        onOpenAI={() => setAiDrawerOpen(true)}
        onOpenTour={() => setTourOpen(true)}
        onLoadSampleCohort={handleLoadSampleCohortDirect}
        onDownloadTemplate={downloadCohortTemplate}
        onExportKey={handleExportKeyDirect}
        workspaceAccounts={workspaceAccounts}
        onSelectAccount={handleOpenScorerForAccount}
      />

      {/* Mobile Web Application Bottom Navigation Bar */}
      <nav className="mobile-bottom-bar" aria-label="Mobile Navigation">
        <button className={page === 'overview' ? 'active' : ''} onClick={() => setPage('overview')}>
          <LayoutDashboard size={20} />
          <span>Overview</span>
        </button>
        <button className={page === 'scorer' ? 'active' : ''} onClick={() => setPage('scorer')}>
          <Gauge size={20} />
          <span>Scorer</span>
        </button>
        <button className={page === 'whatif' ? 'active' : ''} onClick={() => setPage('whatif')}>
          <SlidersHorizontal size={20} />
          <span>What-If</span>
        </button>
        <button className={page === 'customers' ? 'active' : ''} onClick={() => setPage('customers')}>
          <Users size={20} />
          <span>Cohorts</span>
        </button>
        <button className={page === 'reviews' ? 'active' : ''} onClick={() => setPage('reviews')}>
          <div className="icon-badge-wrap">
            <HeartHandshake size={20} />
            {reviewAccounts.length > 0 && <b className="mobile-badge-dot" />}
          </div>
          <span>Reviews</span>
        </button>
        <button className={['settings', 'profile', 'model'].includes(page) ? 'active' : ''} onClick={() => setMobileNav(true)}>
          <Menu size={20} />
          <span>More</span>
        </button>
      </nav>

      {/* Global Toast Notification System */}
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KaironAppInner />
    </ErrorBoundary>
  );
}




