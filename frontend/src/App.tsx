import { Component, type CSSProperties, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  X
} from 'lucide-react';
import {
  fetchCurrentAuthUser,
  fetchModelMetrics,
  fetchSecurityAudit,
  logoutBackendSession
} from './services/api';
import {
  getSessionUser,
  parseNameFromEmail,
  getInitials,
  getStoredCustomUsername,
  setStoredCustomUsername,
  signOutUser,
  authConfigured,
  signInWithGoogle,
  signInWithGithub
} from './services/auth';
import {
  inferWorkspaceName,
  setStoredWorkspaceName
} from './services/userData';
import { DashboardWorkspace } from './pages/DashboardWorkspace';
import { DesignShowcasePage } from './pages/DesignShowcasePage';
import { ToastContainer, showToast } from './components/Toast';
import { KaironLogo } from './components/KaironLogo';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export interface UserIdentity {
  name: string;
  email: string;
  workspaceName: string;
  role: string;
  initials: string;
  workspaceInitial: string;
  onboardingCompleted?: boolean;
}

function makeUserIdentity(
  name?: string,
  email?: string,
  workspaceName?: string,
  onboardingCompleted?: boolean,
): UserIdentity {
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
    workspaceInitial: (cleanWs.slice(0, 1) || 'W').toUpperCase(),
    onboardingCompleted: onboardingCompleted ?? true,
  };
}

type AuthMode = 'signin' | 'signup';
type OAuthProvider = 'google' | 'github';

function GoogleMarkSvg({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

function GithubMarkSvg({ size = 18, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
      <path d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.21-1.6-1.21-1.6-.99-.68.07-.67.07-.67 1.1.08 1.68 1.13 1.68 1.13.97 1.66 2.55 1.18 3.17.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.38 0-1.19.42-2.16 1.12-2.92-.11-.28-.49-1.39.11-2.89 0 0 .92-.29 3 1.12a10.4 10.4 0 0 1 5.46 0c2.08-1.41 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.73 1.12 2.92 0 4.18-2.54 5.1-4.97 5.37.39.34.74 1.01.74 2.04v3.02c0 .29.18.64.74.53A11 11 0 0 0 12 1.27Z" />
    </svg>
  );
}

function AuthScreen({
  mode,
  setMode,
  authError,
  onClearAuthError,
}: {
  mode: AuthMode;
  setMode: (mode: AuthMode) => void;
  authError: string | null;
  onClearAuthError: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [redirectingProvider, setRedirectingProvider] = useState<OAuthProvider | null>(null);
  const [activeNav, setActiveNav] = useState<string>('Platform');
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);

  // Platform & Security Brief Modal + Compliance Vault Modal
  const [showBriefModal, setShowBriefModal] = useState(false);
  const [showComplianceModal, setShowComplianceModal] = useState(false);
  const [briefInfo, setBriefInfo] = useState<{
    modelName: string;
    rocAuc: number;
    hsts: boolean;
    e2eeStatus: string;
  }>({
    modelName: 'XGBoost Classifier (Native Logloss)',
    rocAuc: 0.8404,
    hsts: true,
    e2eeStatus: 'active'
  });

  const latencyStatRef = useRef<HTMLElement | null>(null);
  const aucStatRef = useRef<HTMLElement | null>(null);
  const arrStatRef = useRef<HTMLElement | null>(null);
  const slaStatRef = useRef<HTMLSpanElement | null>(null);
  const navContainerRef = useRef<HTMLElement | null>(null);
  const navSliderRef = useRef<HTMLSpanElement | null>(null);
  const navButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const briefBackdropRef = useRef<HTMLDivElement | null>(null);
  const briefSheetRef = useRef<HTMLDivElement | null>(null);
  const briefCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const complianceBackdropRef = useRef<HTMLDivElement | null>(null);
  const complianceSheetRef = useRef<HTMLDivElement | null>(null);
  const complianceCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const briefCloseTimerRef = useRef<number | null>(null);
  const complianceCloseTimerRef = useRef<number | null>(null);

  const sliderTargetNav = hoveredNav ?? activeNav;

  const syncNavSlider = useCallback((label: string) => {
    const slider = navSliderRef.current;
    const container = navContainerRef.current;
    const btn = navButtonRefs.current[label];
    if (!slider || !container || !btn) return;
    const left = btn.offsetLeft;
    const width = btn.offsetWidth;
    slider.style.width = `${width}px`;
    slider.style.transform = `translate3d(${left}px, 0, 0)`;
    slider.style.opacity = '1';
  }, []);

  useEffect(() => {
    syncNavSlider(sliderTargetNav);
  }, [sliderTargetNav, mounted, syncNavSlider]);

  useEffect(() => {
    const handleResize = () => syncNavSlider(sliderTargetNav);
    window.addEventListener('resize', handleResize);
    void document.fonts?.ready.then(() => syncNavSlider(sliderTargetNav));
    return () => window.removeEventListener('resize', handleResize);
  }, [sliderTargetNav, syncNavSlider]);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 40);

    // Read any OAuth callback redirect error and clear query string cleanly
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get('oauth_error');
    if (errParam) {
      setOauthError(errParam);
      showToast(errParam, 'error');
      window.history.replaceState({}, '', window.location.pathname);
    }

    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const durationMs = 1400;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 4);

      if (latencyStatRef.current) {
        latencyStatRef.current.textContent = `${Math.round(12 * eased)}ms`;
      }
      if (aucStatRef.current) {
        aucStatRef.current.textContent = `${(84.0 * eased).toFixed(1)}%`;
      }
      if (arrStatRef.current) {
        arrStatRef.current.textContent = `$${(1.84 * eased).toFixed(2)}M`;
      }
      if (slaStatRef.current) {
        slaStatRef.current.textContent = (99.98 * eased).toFixed(2);
      }

      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const closeSecurityBriefModal = useCallback(() => {
    if (!showBriefModal || briefCloseTimerRef.current !== null) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || !briefBackdropRef.current) {
      setShowBriefModal(false);
      lastFocusedRef.current?.focus();
      return;
    }

    briefBackdropRef.current.classList.add('is-closing');
    briefCloseTimerRef.current = window.setTimeout(() => {
      briefCloseTimerRef.current = null;
      setShowBriefModal(false);
      lastFocusedRef.current?.focus();
    }, 250);
  }, [showBriefModal]);

  const closeComplianceModal = useCallback(() => {
    if (!showComplianceModal || complianceCloseTimerRef.current !== null) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || !complianceBackdropRef.current) {
      setShowComplianceModal(false);
      lastFocusedRef.current?.focus();
      return;
    }

    complianceBackdropRef.current.classList.add('is-closing');
    complianceCloseTimerRef.current = window.setTimeout(() => {
      complianceCloseTimerRef.current = null;
      setShowComplianceModal(false);
      lastFocusedRef.current?.focus();
    }, 250);
  }, [showComplianceModal]);

  useEffect(() => {
    return () => {
      if (briefCloseTimerRef.current !== null) {
        clearTimeout(briefCloseTimerRef.current);
      }
      if (complianceCloseTimerRef.current !== null) {
        clearTimeout(complianceCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showComplianceModal) return;

    const focusTimer = window.setTimeout(() => {
      complianceCloseBtnRef.current?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeComplianceModal();
        return;
      }

      if (e.key === 'Tab' && complianceSheetRef.current) {
        const focusable = Array.from(
          complianceSheetRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showComplianceModal, closeComplianceModal]);

  function openComplianceModal() {
    if (complianceCloseTimerRef.current !== null) {
      clearTimeout(complianceCloseTimerRef.current);
      complianceCloseTimerRef.current = null;
    }
    lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setShowComplianceModal(true);
  }

  useEffect(() => {
    if (!showBriefModal) return;

    const focusTimer = window.setTimeout(() => {
      briefCloseBtnRef.current?.focus();
    }, 10);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSecurityBriefModal();
        return;
      }

      if (e.key === 'Tab' && briefSheetRef.current) {
        const focusable = Array.from(
          briefSheetRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showBriefModal, closeSecurityBriefModal]);

  function openSecurityBriefModal() {
    if (briefCloseTimerRef.current !== null) {
      clearTimeout(briefCloseTimerRef.current);
      briefCloseTimerRef.current = null;
    }
    lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setShowBriefModal(true);
    void Promise.all([
      fetchModelMetrics().catch(() => null),
      fetchSecurityAudit().catch(() => null)
    ]).then(([metrics, audit]) => {
      setBriefInfo(prev => ({
        modelName: metrics?.model_name || prev.modelName,
        rocAuc: metrics?.roc_auc ?? prev.rocAuc,
        hsts: audit?.transport_security?.hsts_enabled ?? prev.hsts,
        e2eeStatus: audit?.e2ee_protocol?.status || prev.e2eeStatus
      }));
    });
  }

  function handleModeChange(targetMode: AuthMode) {
    if (targetMode === mode) return;
    onClearAuthError();
    setOauthError(null);
    setMode(targetMode);
  }

  function handleProviderAction(provider: OAuthProvider) {
    onClearAuthError();
    setOauthError(null);
    setRedirectingProvider(provider);

    if (authConfigured) {
      if (provider === 'google') {
        void signInWithGoogle();
      } else {
        void signInWithGithub();
      }
      return;
    }

    window.location.assign(`/api/auth/${provider}/start?mode=${mode}`);
  }

  const editorialNavs = [
    { label: 'Platform', desc: 'Predictive retention intelligence engine active' },
    { label: 'Telemetry', desc: 'Ingesting 2.4M product event signals per day' },
    { label: 'Cohorts', desc: 'Enterprise account segmentation and churn tracking' },
    { label: 'Playbooks', desc: 'Automated executive intervention workflows' },
    { label: 'Security', desc: 'SOC-2 Type II, OAuth 2.0 CSRF protection & client-side AES-256' },
    { label: 'Compliance', desc: 'GDPR ready data vault with verifiable audit trails' }
  ];

  const liveTelemetryNodes = [
    { key: 'latency', value: '12ms', label: 'Stream Latency', desc: 'Real-time product telemetry latency <14ms', theme: 'sand' },
    { key: 'accuracy', value: '84.0%', label: 'ROC-AUC Score', desc: 'Calibrated XGBoost held-out performance (IBM Telco)', theme: 'purple' },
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

        <nav
          ref={navContainerRef}
          className="editorial-nav-links"
          aria-label="Primary sections"
          onMouseLeave={() => setHoveredNav(null)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setHoveredNav(null);
            }
          }}
        >
          <span ref={navSliderRef} className="editorial-nav-slider" aria-hidden="true" />
          {editorialNavs.map(nav => {
            const isSliderTarget = sliderTargetNav === nav.label;
            return (
              <button
                key={nav.label}
                ref={(el) => { navButtonRefs.current[nav.label] = el; }}
                type="button"
                className={`nav-item ${activeNav === nav.label ? 'active' : ''} ${isSliderTarget ? 'is-slider-target' : ''}`}
                onMouseEnter={() => setHoveredNav(nav.label)}
                onFocus={() => setHoveredNav(nav.label)}
                onClick={() => {
                  setActiveNav(nav.label);
                  if (nav.label === 'Security') {
                    openSecurityBriefModal();
                  } else if (nav.label === 'Compliance') {
                    openComplianceModal();
                  } else {
                    showToast(`${nav.label}: ${nav.desc}`, 'info');
                  }
                }}
                title={nav.desc}
              >
                {nav.label}
              </button>
            );
          })}
        </nav>

        <div className="editorial-top-actions">
          <button
            type="button"
            className="editorial-action-pill"
            onClick={openSecurityBriefModal}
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
                  <strong
                    ref={
                      node.key === 'latency'
                        ? latencyStatRef
                        : node.key === 'accuracy'
                          ? aucStatRef
                          : node.key === 'coverage'
                            ? arrStatRef
                            : undefined
                    }
                    className={`tele-pill-value ${node.theme === 'purple' ? 'val-purple' : 'val-sand'}`}
                  >
                    {node.value}
                  </strong>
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
        <main
          className="editorial-cockpit-hero"
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
            e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
          }}
        >
          <div className="pointer-events-none absolute inset-0 kairon-mineral-texture z-[2]" aria-hidden="true" />
          <div className="cockpit-wave-art" aria-hidden="true">
            <svg viewBox="0 0 1440 900" fill="none" preserveAspectRatio="none" className="ambient-wave-svg">
              <defs>
                <linearGradient id="grad-wave-sand-purple" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#7e22ce" stopOpacity="0.45" />
                  <stop offset="50%" stopColor="#9333ea" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#a855f7" stopOpacity="0.45" />
                </linearGradient>

                <linearGradient id="grad-wave-sand-soft" x1="10%" y1="90%" x2="90%" y2="10%">
                  <stop offset="0%" stopColor="#c084fc" stopOpacity="0.28" />
                  <stop offset="60%" stopColor="#a855f7" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#7e22ce" stopOpacity="0.24" />
                </linearGradient>

                <radialGradient id="ambient-radial-glow" cx="72%" cy="52%" r="48%">
                  <stop offset="0%" stopColor="#c084fc" stopOpacity="0.14" />
                  <stop offset="45%" stopColor="#e9d5ff" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="transparent" stopOpacity="0" />
                </radialGradient>
              </defs>

              <circle cx="960" cy="460" r="400" fill="url(#ambient-radial-glow)" className="ambient-glow-circle" />

              <path
                d="M -60 885 C 240 865, 420 790, 620 715 C 830 635, 1020 560, 1240 350 C 1380 215, 1480 120, 1620 55"
                stroke="url(#grad-wave-sand-purple)"
                strokeWidth="2.8"
                strokeLinecap="round"
                className="live-flowing-spline-1"
              />

              <path
                d="M -40 905 C 270 885, 450 815, 650 740 C 860 660, 1050 585, 1270 375 C 1410 240, 1510 145, 1650 80"
                stroke="url(#grad-wave-sand-soft)"
                strokeWidth="1.6"
                strokeDasharray="8 12"
                className="live-flowing-spline-dashed"
              />

              <g className="live-node-group">
                <circle cx="1240" cy="350" r="14" stroke="rgba(192, 132, 252, 0.4)" strokeWidth="1" className="radar-ping-ring" />
                <circle cx="1240" cy="350" r="5" fill="#9333ea" className="node-center-dot" />
              </g>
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
                <span className="lead-sub-accent">True to Kairos —</span> Kairon identifies the precise window where customer intervention guarantees renewal.
              </p>

              <p className="editorial-lead-body">
                Customer attrition signals appear weeks before formal notices. Kairon decodes subtle usage inflection points 90 days ahead, empowering customer success leaders to intervene with precision when relationships matter most.
              </p>

              {/* Action Links */}
              <div className="cockpit-cta-group">
                <button
                  type="button"
                  className="cockpit-primary-pill"
                  onClick={openSecurityBriefModal}
                  title="Inspect model validation metrics, TreeSHAP explainability, and OAuth 2.0 security"
                >
                  <ShieldCheck size={15} />
                  <span>Model &amp; Security Architecture</span>
                  <ArrowRight size={14} className="btn-down-arrow" />
                </button>
              </div>

              {/* Mixed-Typography Kairos Studio Block + Animated Orbital Design (Zero Numbers) */}
              <div className="kairos-motif-block">
                <div className="kairos-motif-header">
                  <span className="kairos-motif-kicker">THE KAIROS PRINCIPLE</span>
                  <span className="kairos-motif-signature">Timing is retention</span>
                </div>
                <button
                  type="button"
                  className="kairos-studio-canvas"
                  onClick={openSecurityBriefModal}
                  style={{ width: '100%', textAlign: 'left' }}
                >
                  <div className="kairos-radar-wrap" aria-hidden="true">
                    <svg viewBox="0 0 54 54" width="54" height="54" fill="none">
                      <circle cx="27" cy="27" r="24" stroke="rgba(192, 132, 252, 0.28)" strokeWidth="1" strokeDasharray="4 4" className="kairos-orbit-spin" />
                      <circle cx="27" cy="27" r="17" stroke="rgba(52, 211, 153, 0.42)" strokeWidth="1.2" strokeDasharray="10 6" className="kairos-orbit-spin-rev" />
                      <circle cx="27" cy="27" r="10" stroke="rgba(250, 246, 240, 0.22)" strokeWidth="1" />
                      <circle cx="27" cy="27" r="4.2" fill="#c084fc" className="schematic-active-pip" />
                    </svg>
                  </div>
                  <div className="kairos-typo-stack">
                    <div className="kairos-typo-display">
                      <span>SIGNAL</span>
                      <span className="kairos-typo-sep">•</span>
                      <span>HORIZON</span>
                      <span className="kairos-typo-sep">•</span>
                      <span>RETAIN</span>
                    </div>
                    <div className="kairos-typo-serif">
                      Quiet clarity across every customer inflection.
                    </div>
                    <div className="kairos-typo-mono">
                      CONTINUOUS RELATIONSHIP INTELLIGENCE
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Right Column: Google & GitHub Only Access Card */}
            <div className="cockpit-terminal-wrapper">
              <div
                className="fieldnote-terminal-card"
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty('--cmx', `${e.clientX - rect.left}px`);
                  e.currentTarget.style.setProperty('--cmy', `${e.clientY - rect.top}px`);
                }}
              >
                {/* Ambient Shadcn Space Circuit Line Artwork */}
                <svg className="fieldnote-card-circuit-bg" viewBox="0 0 420 520" fill="none" aria-hidden="true">
                  <path d="M 310 0 L 310 62 L 358 110 L 420 110" stroke="rgba(168, 85, 247, 0.25)" strokeWidth="1" className="oauth-circuit-flow" />
                  <path d="M 0 410 L 68 410 L 108 450 L 108 520" stroke="rgba(22, 78, 63, 0.45)" strokeWidth="1" className="oauth-circuit-flow" />
                  <circle cx="358" cy="110" r="3.5" fill="#a855f7" />
                  <circle cx="68" cy="410" r="3" fill="#34d399" />
                </svg>

                <div className="fieldnote-card-inner">
                  <div>
                    {/* Card Top Label Row */}
                    <div className="fieldnote-top-header">
                      <span className="fieldnote-tag">KAIRON WORKSPACE</span>
                      <span className="fieldnote-status">
                        <span className="pulse-tiny-dot" /> OAUTH 2.0 SSO
                      </span>
                    </div>

                    {/* Card Editorial Statement */}
                    <div key={mode} className="fieldnote-quote">
                      {mode === 'signin' ? 'Welcome back.' : 'Create your workspace.'}
                      <span className="quote-italic">
                        {mode === 'signin'
                          ? 'Sign in seamlessly with your verified Google or GitHub identity.'
                          : 'Provision your retention workspace with Google or GitHub.'}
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

                    {(authError || oauthError) && (
                      <div className="fieldnote-error-callout" role="alert">
                        <AlertTriangle size={13} />
                        <span>{authError || oauthError}</span>
                      </div>
                    )}

                    {/* Google & GitHub Provider Stack */}
                    <div className="fieldnote-oauth-stack">
                      <button
                        type="button"
                        className="fieldnote-oauth-btn is-google"
                        onClick={() => void handleProviderAction('google')}
                        disabled={redirectingProvider !== null}
                      >
                        <span className="fieldnote-oauth-btn-left">
                          <span className="fieldnote-oauth-icon-wrap">
                            <GoogleMarkSvg size={20} />
                          </span>
                          <span className="fieldnote-oauth-copy">
                            <span className="fieldnote-oauth-title">
                              {redirectingProvider === 'google'
                                ? 'Opening Google accounts...'
                                : mode === 'signup'
                                  ? 'Sign up with Google'
                                  : 'Continue with Google'}
                            </span>
                            <span className="fieldnote-oauth-sub">
                              Direct Browser Account Chooser • Gmail &amp; Workspace
                            </span>
                          </span>
                        </span>
                        <ArrowRight size={16} className="fieldnote-oauth-arrow" />
                      </button>

                      <div className="fieldnote-oauth-divider" aria-hidden="true">
                        <span>OR</span>
                      </div>

                      <button
                        type="button"
                        className="fieldnote-oauth-btn is-github"
                        onClick={() => void handleProviderAction('github')}
                        disabled={redirectingProvider !== null}
                      >
                        <span className="fieldnote-oauth-btn-left">
                          <span className="fieldnote-oauth-icon-wrap">
                            <GithubMarkSvg size={20} color="#faf6f0" />
                          </span>
                          <span className="fieldnote-oauth-copy">
                            <span className="fieldnote-oauth-title">
                              {redirectingProvider === 'github'
                                ? 'Opening GitHub authorize...'
                                : mode === 'signup'
                                  ? 'Sign up with GitHub'
                                  : 'Continue with GitHub'}
                            </span>
                            <span className="fieldnote-oauth-sub">
                              Direct Browser Account Authorize • GitHub OAuth 2.0
                            </span>
                          </span>
                        </span>
                        <ArrowRight size={16} className="fieldnote-oauth-arrow" />
                      </button>
                    </div>

                    {/* Live OAuth Provider Readiness Indicator */}
                    <div className="fieldnote-oauth-meta">
                      <span className="fieldnote-oauth-chip">
                        <span className="oauth-chip-dot is-live" />
                        <span>Google: Direct OAuth 2.0</span>
                      </span>
                      <span className="fieldnote-oauth-chip">
                        <span className="oauth-chip-dot is-live" />
                        <span>GitHub: Direct OAuth 2.0</span>
                      </span>
                    </div>
                  </div>

                  <div>
                    {/* Bespoke Dual-Wave Cryptographic Enclave Horizon (Zero Numbers) */}
                    <div className="fieldnote-schematic-box">
                      <div className="schematic-labels">
                        <span className="schematic-axis">
                          <span className="enclave-label-dot" aria-hidden="true" />
                          IDENTITY ENCLAVE
                        </span>
                        <span className="schematic-type">ENCRYPTED GATE</span>
                      </div>
                      <div className="schematic-canvas" aria-hidden="true">
                        <svg viewBox="0 0 320 44" fill="none" className="schematic-chart-svg">
                          <defs>
                            <linearGradient id="schematic-line-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                              <stop offset="0%" stopColor="#efe3d4" />
                              <stop offset="48%" stopColor="#b57cff" />
                              <stop offset="100%" stopColor="#2fd6a1" />
                            </linearGradient>
                            <linearGradient id="schematic-echo-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                              <stop offset="0%" stopColor="#2fd6a1" stopOpacity="0.45" />
                              <stop offset="50%" stopColor="#8a3ffc" stopOpacity="0.65" />
                              <stop offset="100%" stopColor="#efe3d4" stopOpacity="0.45" />
                            </linearGradient>
                          </defs>

                          {/* Calibrated Horizon Baseline + Micro Graduations */}
                          <line x1="10" y1="22" x2="310" y2="22" stroke="rgba(239,227,212,0.12)" strokeWidth="1" strokeDasharray="3 5" />
                          <line x1="50" y1="18" x2="50" y2="26" stroke="rgba(239,227,212,0.16)" strokeWidth="1" />
                          <line x1="105" y1="19" x2="105" y2="25" stroke="rgba(181,124,255,0.28)" strokeWidth="1" />
                          <line x1="215" y1="19" x2="215" y2="25" stroke="rgba(47,214,161,0.28)" strokeWidth="1" />
                          <line x1="270" y1="18" x2="270" y2="26" stroke="rgba(239,227,212,0.16)" strokeWidth="1" />

                          {/* Phase-Shifted Echo Wave */}
                          <path
                            d="M 10 18 C 72 34, 118 10, 160 22 C 202 34, 248 10, 310 26"
                            stroke="url(#schematic-echo-grad)"
                            strokeWidth="1.2"
                            fill="none"
                            className="enclave-echo-wave"
                          />

                          {/* Primary Drawn Telemetry Braid */}
                          <path
                            d="M 10 26 C 72 8, 118 36, 160 22 C 202 8, 248 36, 310 18"
                            stroke="url(#schematic-line-grad)"
                            strokeWidth="1.9"
                            fill="none"
                            pathLength={100}
                            className="schematic-curve-anim"
                          />

                          {/* Anchor Terminal Nodes */}
                          <circle cx="50" cy="19" r="2.3" fill="#efe3d4" />
                          <circle cx="270" cy="25" r="2.3" fill="#2fd6a1" />

                          {/* Concentric Rotating Enclave Lock Core */}
                          <circle cx="160" cy="22" r="14" stroke="rgba(181,124,255,0.4)" strokeWidth="1" className="enclave-core-pulse" />
                          <circle cx="160" cy="22" r="13" stroke="#8a3ffc" strokeWidth="1.2" strokeDasharray="5 4" className="enclave-core-spin" />
                          <circle cx="160" cy="22" r="8.5" stroke="#2fd6a1" strokeWidth="1.2" strokeDasharray="8 5" className="enclave-core-spin-rev" />
                          <circle cx="160" cy="22" r="3.8" stroke="#faf6f0" strokeWidth="1.4" fill="#8a3ffc" className="schematic-active-pip" />
                        </svg>
                      </div>
                    </div>

                    {/* Inline Security Badge inside card footer */}
                    <div className="fieldnote-corner-badge">
                      <span className="badge-shield-emblem" aria-hidden="true">
                        <ShieldCheck size={14} className="badge-shield-icon" />
                      </span>
                      <span className="badge-text">OAuth 2.0 Verified • Client Vault Active</span>
                      <span className="badge-live-dot" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>

        {/* Right Rail: System SLA */}
        <aside className="editorial-rail-right" aria-hidden="true">
          <div className="rail-section-label">SYSTEM AVAILABILITY</div>
          <div className="rail-section-counter">
            <span ref={slaStatRef} className="counter-curr">99.98</span>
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

      {/* ── Platform & Security Brief Modal (Documentation / Audit Snapshot) ── */}
      {showBriefModal && (
        <div
          ref={briefBackdropRef}
          className="kairon-brief-backdrop"
          onClick={closeSecurityBriefModal}
        >
          <div
            ref={briefSheetRef}
            className="kairon-brief-sheet kairon-brief-panoramic"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kairon-brief-title"
            onClick={e => e.stopPropagation()}
          >
            <div className="kairon-brief-split">
              {/* Left Obsidian Pine Architectural Pillar */}
              <aside className="kairon-brief-pillar">
                <div className="kairon-pillar-eyebrow">
                  <span className="kairon-vault-active-dot" aria-hidden="true" />
                  <span>ACTIVE ENGINE</span>
                </div>

                <div className="kairon-pillar-gauge">
                  <svg className="kairon-auc-ring-svg is-hero" viewBox="0 0 116 116" aria-hidden="true">
                    <defs>
                      <linearGradient id="kairon-brief-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#b57cff" />
                        <stop offset="55%" stopColor="#8a3ffc" />
                        <stop offset="100%" stopColor="#2fd6a1" />
                      </linearGradient>
                    </defs>
                    <circle cx="58" cy="58" r="46" className="kairon-auc-ring-track" />
                    <circle
                      cx="58"
                      cy="58"
                      r="46"
                      pathLength={100}
                      stroke="url(#kairon-brief-ring-grad)"
                      className="kairon-auc-ring-fill"
                      style={{
                        '--auc-target-offset': `${Math.max(0, 100 - briefInfo.rocAuc * 100).toFixed(2)}`
                      } as CSSProperties}
                    />
                  </svg>
                  <div className="kairon-pillar-gauge-center">
                    <strong>{(briefInfo.rocAuc * 100).toFixed(1)}%</strong>
                    <span>ROC-AUC</span>
                  </div>
                </div>

                <div className="kairon-pillar-model">
                  <span className="kairon-pillar-micro">PRIMARY CLASSIFIER</span>
                  <strong>{briefInfo.modelName}</strong>
                </div>

                <div className="kairon-pillar-chips">
                  <div className="kairon-pillar-chip">
                    <span className="kairon-pillar-micro">TRANSPORT</span>
                    <span>{briefInfo.hsts ? 'HSTS + CSP' : 'Standard TLS'}</span>
                  </div>
                  <div className="kairon-pillar-chip">
                    <span className="kairon-pillar-micro">VAULT</span>
                    <span className="kairon-chip-live">
                      <span className="kairon-vault-active-dot" aria-hidden="true" />
                      AES-256 ({briefInfo.e2eeStatus.toUpperCase()})
                    </span>
                  </div>
                </div>
              </aside>

              {/* Right Cream Editorial Stage */}
              <div className="kairon-brief-stage">
                <svg className="kairon-brief-bg-art" viewBox="0 0 540 420" fill="none" aria-hidden="true">
                  <path
                    d="M -20 350 C 120 310, 220 220, 340 165 C 430 125, 495 75, 565 20"
                    stroke="rgba(138, 63, 252, 0.16)"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M -10 385 C 145 345, 255 255, 370 200 C 455 160, 515 110, 575 55"
                    stroke="rgba(31, 90, 67, 0.14)"
                    strokeWidth="1.2"
                    strokeDasharray="6 8"
                  />
                </svg>

                <div className="kairon-stage-top">
                  <div className="kairon-brief-title-stack">
                    <span className="kairon-brief-eyebrow is-on-cream">ARCHITECTURE &amp; ZERO-TRUST BRIEF</span>
                    <h2 id="kairon-brief-title" className="kairon-stage-heading">
                      Platform Architecture &amp; Security Brief
                    </h2>
                    <p className="kairon-stage-italic">
                      Zero-trust isolation meets calibrated churn foresight.
                    </p>
                  </div>
                  <button
                    ref={briefCloseBtnRef}
                    type="button"
                    className="kairon-brief-close-btn is-on-cream"
                    onClick={closeSecurityBriefModal}
                    aria-label="Close brief"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="kairon-brief-ribbons">
                  <div className="kairon-brief-item kairon-brief-item-1">
                    <span className="kairon-brief-tick-tile" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <path d="M5 12.5L9.8 17L19 7.5" className="kairon-brief-check-path" />
                      </svg>
                    </span>
                    <div className="kairon-brief-item-copy">
                      <strong>Google &amp; GitHub OAuth 2.0 Authorization</strong>
                      <p>
                        Kairon signs OAuth state tokens with HMAC-SHA256 for CSRF protection, exchanges authorization codes server-side for Google or GitHub identities, and mints HttpOnly signed JWT cookies backed by server-side JTI revocation.
                      </p>
                    </div>
                  </div>
                  <div className="kairon-brief-item kairon-brief-item-2">
                    <span className="kairon-brief-tick-tile" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <path d="M5 12.5L9.8 17L19 7.5" className="kairon-brief-check-path" />
                      </svg>
                    </span>
                    <div className="kairon-brief-item-copy">
                      <strong>Session &amp; Identity Isolation</strong>
                      <p>
                        Every signed-in browser receives a revocable session cookie scoped strictly to your tenant portfolio, with full encryption at rest and zero shared demo accounts.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="kairon-brief-footer-row">
                  <span className="kairon-brief-footer-stamp">
                    <span className="kairon-vault-active-dot" aria-hidden="true" />
                    VERIFIED RUNTIME TELEMETRY
                  </span>
                  <button type="button" className="forgot-primary-btn" onClick={closeSecurityBriefModal}>
                    Close Brief
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Compliance & Data Governance Panoramic Vault Dialog (Reversed Dark Glass Style) ── */}
      {showComplianceModal && (
        <div
          ref={complianceBackdropRef}
          className="kairon-brief-backdrop"
          onClick={closeComplianceModal}
        >
          <div
            ref={complianceSheetRef}
            className="kairon-compliance-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kairon-compliance-title"
            onClick={e => e.stopPropagation()}
          >
            <div className="kairon-compliance-top">
              <div className="kairon-compliance-head-copy">
                <span className="kairon-compliance-pill">
                  <span className="kairon-vault-active-dot" aria-hidden="true" />
                  COMPLIANCE &amp; DATA GOVERNANCE
                </span>
                <h2 id="kairon-compliance-title" className="kairon-compliance-title">
                  Verifiable Tenant Isolation
                </h2>
                <p className="kairon-compliance-tagline">
                  Every customer record stays encrypted, scoped, and auditable — zero shared demos, zero silent telemetry.
                </p>
              </div>
              <button
                ref={complianceCloseBtnRef}
                type="button"
                className="kairon-brief-close-btn"
                onClick={closeComplianceModal}
                aria-label="Close compliance vault"
              >
                <X size={16} />
              </button>
            </div>

            <div className="kairon-compliance-pillars">
              <div className="kairon-compliance-card is-soc2">
                <span className="kairon-compliance-tag">CONTROL PLANE</span>
                <h3>SOC-2 Type II Posture</h3>
                <p>
                  HttpOnly SameSite cookies, HMAC-SHA256 OAuth CSRF state tokens, per-session JTI revocation, and OWASP CSP/HSTS headers.
                </p>
              </div>
              <div className="kairon-compliance-card is-gdpr">
                <span className="kairon-compliance-tag">DATA RESIDENCY</span>
                <h3>GDPR &amp; Tenant Vault</h3>
                <p>
                  Strict per-user SQLite tenant scoping with AES-256 vault encryption and instant full-portfolio purge controls.
                </p>
              </div>
              <div className="kairon-compliance-card is-ml">
                <span className="kairon-compliance-tag">MODEL GOVERNANCE</span>
                <h3>Calibrated ML Audit</h3>
                <p>
                  Leak-free held-out IBM Telco validation (84.0% ROC-AUC) with local TreeSHAP attribution and PSI/KS drift checks.
                </p>
              </div>
            </div>

            <div className="kairon-compliance-seal-bar">
              <div className="kairon-compliance-seal-copy">
                <ShieldCheck size={17} className="kairon-compliance-seal-icon" />
                <span>Zero-Demo-Account Guarantee · 100% Tenant-Scoped</span>
              </div>
              <button type="button" className="kairon-compliance-close-cta" onClick={closeComplianceModal}>
                Close Compliance
              </button>
            </div>
          </div>
        </div>
      )}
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
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [authError, setAuthError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('kairon_theme_v2');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const syncRoutePath = (isAuth: boolean) => {
    const path = window.location.pathname;
    if (isAuth && path !== '/dashboard') {
      window.history.pushState({}, '', '/dashboard');
    } else if (!isAuth && path === '/dashboard') {
      window.history.pushState({}, '', '/');
    }
  };

  const toggleTheme = () => {
    setTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('kairon_theme_v2', next);
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', authenticated ? theme : 'dark');
  }, [theme, authenticated]);

  const [currentUser, setCurrentUser] = useState<UserIdentity>(() => {
    const user = getSessionUser();
    return makeUserIdentity(user?.name, user?.email);
  });

  useEffect(() => {
    let active = true;
    void fetchCurrentAuthUser().then(res => {
      if (!active) return;
      if (res?.authenticated && res.user) {
        const u = res.user;
        setCurrentUser(makeUserIdentity(u.name, u.email, u.workspace_name, u.onboarding_completed));
        setAuthenticated(true);
        syncRoutePath(true);
      } else {
        setAuthenticated(false);
        if (window.location.pathname === '/dashboard') {
          setAuthError('Sign in with Google or GitHub to open the Kairon workspace (/dashboard).');
        }
      }
      setAuthReady(true);
    });
    return () => { active = false; };
  }, []);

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

  function handleCompleteOnboarding() {
    setCurrentUser((prev) => ({ ...prev, onboardingCompleted: true }));
  }

  async function logout() {
    try {
      await logoutBackendSession();
      await signOutUser();
      queryClient.clear();
    } finally {
      setAuthenticated(false);
      syncRoutePath(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-muted text-xs">
        Restoring Kairon workspace session...
      </div>
    );
  }

  if (typeof window !== 'undefined' && window.location.pathname === '/design') {
    return (
      <div data-theme={theme}>
        <DesignShowcasePage
          onBack={() => {
            window.history.pushState({}, '', '/dashboard');
            window.location.reload();
          }}
        />
        <ToastContainer />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <>
        <AuthScreen
          mode={authMode}
          setMode={setAuthMode}
          authError={authError}
          onClearAuthError={() => setAuthError(null)}
        />
        <ToastContainer />
      </>
    );
  }

  return (
    <div data-theme={theme}>
      <DashboardWorkspace
        user={currentUser}
        theme={theme}
        onToggleTheme={toggleTheme}
        onUpdateWorkspaceName={handleUpdateWorkspaceName}
        onUpdateUserName={handleUpdateUsername}
        onCompleteOnboarding={handleCompleteOnboarding}
        onLogout={logout}
      />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <KaironAppInner />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
