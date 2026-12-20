import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileSpreadsheet,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { completeUserOnboarding } from '../../services/api';
import { Badge, Button } from '../ui';

interface TourStepSpec {
  step: number;
  selector: string;
  roleTag: string;
  motto: string;
  title: string;
  summary: string;
  highlights: string[];
  accentBadge: string;
  icon: React.ReactNode;
}

const TOUR_STEPS: TourStepSpec[] = [
  {
    step: 1,
    selector: '[data-tour="hero-studio"]',
    roleTag: 'Command Studio · Overview',
    motto: 'Clean slate. Calibrated foresight.',
    title: 'Calibrated Churn Intelligence With Zero Placeholder Noise',
    summary:
      'Your workspace begins completely clean — no fake demo accounts or training data leaks. Review live model health (XGBoost 84.0% ROC-AUC) and tracked portfolio NRR directly here.',
    highlights: [
      'Real-time retained ARR projection and Bayes cost-optimal risk cutoff (9.0%)',
      'Auto-displays once for new accounts and stays hidden on daily returning logins',
    ],
    accentBadge: 'Stage 01 · Overview',
    icon: <Compass className="h-4 w-4 text-[#b57cff]" />,
  },
  {
    step: 2,
    selector: '[data-tour="upload-cta"]',
    roleTag: 'RevOps · CSV Ingestion & Drift Gate',
    motto: 'Forty column aliases. One canonical schema.',
    title: 'Upload Business CSVs With Automatic Schema & Drift Audits',
    summary:
      'Click Upload Business CSV to import any customer export. Kairon normalizes 40+ column aliases, strips currency formatting, scores accounts with TreeSHAP drivers, and computes PSI/KS drift.',
    highlights: [
      'Required columns: monthly_charges & contract_type (cleanly defaults missing metrics)',
      'Flags "Review first" when incoming MRR or tenure shifts away from training bounds',
    ],
    accentBadge: 'Stage 02 · Data Gate',
    icon: <FileSpreadsheet className="h-4 w-4 text-[#2fd6a1]" />,
  },
  {
    step: 3,
    selector: '[data-tour="kairos-console"]',
    roleTag: 'AI Retention Copilot & Priority Queue',
    motto: 'Every answer grounded in your own SQLite vault.',
    title: 'Ranked Save Targets & Per-Tenant Grounded AI Copilot',
    summary:
      'The Kairos Live Console ranks urgent ARR-at-risk accounts and hosts your injection-safe Retention Copilot, strictly scoped to your authenticated SQLite portfolio.',
    highlights: [
      'Ask natural-language portfolio questions backed by read-only SQL + TreeSHAP evidence',
      'Draft executive outreach emails grounded in actual customer metrics',
    ],
    accentBadge: 'Stage 03 · Copilot',
    icon: <Bot className="h-4 w-4 text-[#b57cff]" />,
  },
  {
    step: 4,
    selector: '[data-tour="sidebar-nav"]',
    roleTag: 'Navigation Rail · What-If & Survival',
    motto: 'From TreeSHAP drivers to Kaplan-Meier survival curves.',
    title: 'Explore Scorer, TreeSHAP Waterfalls, Survival & Model ML',
    summary:
      'Hover or pin the left Obsidian Pine rail to jump between Portfolio Ledger, Playbook Queues, What-If Threshold ROI Simulator, and Subgroup Fairness Diagnostics.',
    highlights: [
      'Inspect probability-space TreeSHAP drivers & Isolation Forest early warnings',
      'Customize false-negative vs. outreach costs to compute dollar-optimal cutoffs',
    ],
    accentBadge: 'Stage 04 · Analytics',
    icon: <Activity className="h-4 w-4 text-[#2fd6a1]" />,
  },
  {
    step: 5,
    selector: '[data-tour="settings-trigger"]',
    roleTag: 'Workspace Settings Studio',
    motto: 'Your security, cost matrix, and exports in one studio.',
    title: 'Manage Sessions, Cost Matrix, Alerts & Power BI Exports',
    summary:
      'Open Settings from your profile pill anytime to manage active sessions, tune alert thresholds, customize retention cost parameters, export Power BI CSV packs, or replay this tour.',
    highlights: [
      'Every setting persists cleanly per authenticated user in SQLite',
      'You are ready to upload your first business CSV and score accounts',
    ],
    accentBadge: 'Stage 05 · Controls',
    icon: <Settings2 className="h-4 w-4 text-[#b57cff]" />,
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function OnboardingTourModal({
  open,
  userName,
  userEmail,
  onEnsureOverview,
  onComplete,
}: {
  open: boolean;
  userName: string;
  userEmail: string;
  onEnsureOverview?: () => void;
  onComplete: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [cardDims, setCardDims] = useState<{ width: number; height: number }>({
    width: 420,
    height: 340,
  });
  const cardRef = useRef<HTMLDivElement | null>(null);

  const current = TOUR_STEPS[stepIdx];
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  const finishTour = useCallback(async () => {
    setSaving(true);
    try {
      try {
        localStorage.setItem(`kairon_tour_done:${userEmail.toLowerCase()}`, '1');
      } catch {
        // Ignore storage errors
      }
      await completeUserOnboarding();
    } catch {
      // Non-blocking fallback so user can always continue
    } finally {
      setSaving(false);
      onComplete();
    }
  }, [userEmail, onComplete]);

  useEffect(() => {
    if (open) {
      setStepIdx(0);
      onEnsureOverview?.();
    }
  }, [open, onEnsureOverview]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void finishTour();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, finishTour]);

  useLayoutEffect(() => {
    if (!open) {
      setTargetRect(null);
      return;
    }

    const measureCard = () => {
      if (!cardRef.current) return;
      const w = cardRef.current.offsetWidth;
      const h = cardRef.current.offsetHeight;
      if (w > 0 && h > 0) {
        setCardDims((prev) =>
          Math.abs(prev.width - w) > 1 || Math.abs(prev.height - h) > 1
            ? { width: w, height: h }
            : prev
        );
      }
    };

    const measureTarget = () => {
      const el = document.querySelector(current.selector) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setTargetRect(null);
        return;
      }
      setTargetRect((prev) => {
        if (
          prev &&
          Math.abs(prev.top - r.top) < 0.5 &&
          Math.abs(prev.left - r.left) < 0.5 &&
          Math.abs(prev.width - r.width) < 0.5 &&
          Math.abs(prev.height - r.height) < 0.5
        ) {
          return prev;
        }
        return {
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        };
      });
    };

    const el = document.querySelector(current.selector) as HTMLElement | null;
    if (el) {
      const rect = el.getBoundingClientRect();
      const outOfView = rect.top < 64 || rect.bottom > window.innerHeight - 64;
      if (outOfView) {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        } catch {
          // Ignore smooth scroll fallback on jsdom
        }
      }
    }

    measureCard();
    measureTarget();

    // Track bounding rects cleanly via rAF while smooth scrolling settles (~550ms)
    const start = performance.now();
    let rafId = 0;
    const trackFrame = (now: number) => {
      measureTarget();
      measureCard();
      if (now - start < 560) {
        rafId = requestAnimationFrame(trackFrame);
      }
    };
    rafId = requestAnimationFrame(trackFrame);

    window.addEventListener('resize', measureTarget);
    window.addEventListener('resize', measureCard);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('resize', measureCard);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, stepIdx, current.selector]);

  if (!open) return null;

  // Compute clean non-clipping popover coordinates using actual measured card size
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const cardWidth = Math.min(440, vw - 28);
  const maxCardHeight = Math.max(260, vh - 32);
  const cardHeight = Math.min(cardDims.height || 380, maxCardHeight);
  const gap = 18;
  const useAnchored = Boolean(targetRect && vw >= 768);

  let candidateTop = Math.max(16, (vh - cardHeight) / 2);
  let candidateLeft = Math.max(16, (vw - cardWidth) / 2);

  if (useAnchored && targetRect) {
    const spaceBelow = vh - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;
    const spaceRight = vw - (targetRect.left + targetRect.width);
    const spaceLeft = targetRect.left;

    const centeredLeft = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    const clampedMidTop = targetRect.top + targetRect.height / 2 - cardHeight / 2;

    // For tall hero panels (like Step 1), prefer side placement first when room exists
    if (targetRect.height > vh * 0.38 && spaceRight >= cardWidth + gap + 16) {
      candidateLeft = targetRect.left + targetRect.width + gap;
      candidateTop = clampedMidTop;
    } else if (spaceBelow >= cardHeight + gap + 16) {
      candidateTop = targetRect.top + targetRect.height + gap;
      candidateLeft = centeredLeft;
    } else if (spaceRight >= cardWidth + gap + 16) {
      candidateLeft = targetRect.left + targetRect.width + gap;
      candidateTop = clampedMidTop;
    } else if (spaceLeft >= cardWidth + gap + 16) {
      candidateLeft = targetRect.left - cardWidth - gap;
      candidateTop = clampedMidTop;
    } else if (spaceAbove >= cardHeight + gap + 16) {
      candidateTop = targetRect.top - cardHeight - gap;
      candidateLeft = centeredLeft;
    } else {
      // Fallback: keep cleanly inside viewport without ever clipping top/bottom
      candidateTop = Math.max(16, (vh - cardHeight) / 2);
      candidateLeft = Math.max(16, (vw - cardWidth) / 2);
    }
  }

  const anchoredTop = Math.max(16, Math.min(vh - cardHeight - 16, candidateTop));
  const anchoredLeft = Math.max(16, Math.min(vw - cardWidth - 16, candidateLeft));

  const firstName = (userName || 'there').split(' ')[0];

  return (
    <div
      className={`fixed inset-0 z-[60] ${!useAnchored ? 'flex items-center justify-center p-4' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Kairon New User Guided Tour"
    >
      {/* Dimmed Backdrop (or smooth spotlight cutout when target is visible) */}
      {useAnchored && targetRect ? (
        <>
          <div
            className="fixed inset-0 bg-[#06130e]/45 backdrop-blur-[2px] transition-opacity duration-300"
            onClick={() => void finishTour()}
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed rounded-[24px] border-2 border-[#b57cff]"
            style={{
              top: Math.max(6, targetRect.top - 6),
              left: Math.max(6, targetRect.left - 6),
              width: targetRect.width + 12,
              height: targetRect.height + 12,
              transition:
                'top 380ms cubic-bezier(0.22, 1, 0.36, 1), left 380ms cubic-bezier(0.22, 1, 0.36, 1), width 380ms cubic-bezier(0.22, 1, 0.36, 1), height 380ms cubic-bezier(0.22, 1, 0.36, 1)',
              boxShadow:
                '0 0 0 9999px rgba(6, 19, 14, 0.62), 0 0 32px rgba(138, 63, 252, 0.45)',
            }}
          />
        </>
      ) : (
        <div
          className="fixed inset-0 bg-[#06130e]/72 backdrop-blur-md transition-opacity duration-300"
          onClick={() => void finishTour()}
          aria-hidden="true"
        />
      )}

      {/* Page-1-Synced Cream & Obsidian Pine Tour Popover */}
      <div
        ref={cardRef}
        className={`${useAnchored ? 'fixed' : 'relative'} z-10 rounded-[28px] border-[1.5px] border-[#1f5a43]/45 bg-gradient-to-br from-[#efe3d4] to-[#e6d3cb] dark:from-[#0f2a20] dark:to-[#06130e] text-[#10241b] dark:text-[#faf6f0] shadow-[0_32px_72px_-12px_rgba(6,19,14,0.62),0_0_36px_rgba(138,63,252,0.18)] overflow-y-auto`}
        style={{
          width: `${cardWidth}px`,
          maxHeight: `${maxCardHeight}px`,
          ...(useAnchored
            ? {
                top: `${anchoredTop}px`,
                left: `${anchoredLeft}px`,
                transition:
                  'top 380ms cubic-bezier(0.22, 1, 0.36, 1), left 380ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
            : {}),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#1a1236] via-[#132920] to-[#0f2a20] px-5 py-3.5 text-[#faf6f0] flex items-center justify-between gap-3 border-b border-[#b57cff]/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#8a3ffc]/25 border border-[#b57cff]/45 flex items-center justify-center shrink-0">
              {current.icon}
            </div>
            <div className="min-w-0">
              <div className="font-metric text-[10px] font-bold uppercase tracking-[0.1em] text-[#b57cff] flex items-center gap-1.5 truncate">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2fd6a1] shrink-0" />
                <span>
                  Welcome, {firstName} · Step 0{current.step} / 0{TOUR_STEPS.length}
                </span>
              </div>
              <div className="text-xs font-display font-semibold text-[#efe3d4] truncate">
                {current.roleTag}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void finishTour()}
            className="h-9 w-9 rounded-[11px] border border-[#faf6f0]/15 bg-[#faf6f0]/10 text-[#efe3d4] hover:text-white hover:bg-[#8a3ffc]/30 hover:border-[#b57cff]/60 hover:rotate-90 transition-all duration-300 flex items-center justify-center shrink-0"
            aria-label="Skip guided tour"
            title="Close tour"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          {/* Interactive Progress Dots */}
          <div className="grid grid-cols-5 gap-1.5">
            {TOUR_STEPS.map((s, idx) => (
              <button
                key={s.step}
                type="button"
                onClick={() => setStepIdx(idx)}
                aria-label={`Jump to step ${s.step}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx <= stepIdx
                    ? 'bg-gradient-to-r from-[#0f2a20] via-[#8a3ffc] to-[#2fd6a1]'
                    : 'bg-[#1f5a43]/20 dark:bg-[#1f5a43]/60'
                }`}
              />
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Badge tone="amethyst">
                <Sparkles className="h-3 w-3 mr-1 inline" />
                {current.accentBadge}
              </Badge>
              <span className="font-editorial text-sm font-black text-[#8a3ffc] dark:text-[#b57cff] tabular-nums">
                0{current.step}
              </span>
            </div>
            <h3 className="font-editorial text-[19px] font-black leading-snug tracking-[-0.02em] text-[#0f2a20] dark:text-[#faf6f0]">
              {current.title}
            </h3>
            <p className="font-editorial italic text-[13.5px] font-medium text-[#7e22ce] dark:text-[#b57cff] border-l-2 border-[#8a3ffc] pl-3 leading-snug">
              {current.motto}
            </p>
            <p className="font-sans text-[13.5px] font-medium text-[#264236] dark:text-[#efe3d4]/90 leading-relaxed">
              {current.summary}
            </p>
          </div>

          <ul className="space-y-1.5 rounded-[18px] border border-[#1f5a43]/20 bg-[#faf6f0]/80 dark:bg-[#06130e]/55 p-3.5">
            {current.highlights.map((h, i) => (
              <li
                key={i}
                className="font-sans text-xs font-medium text-[#10241b] dark:text-[#efe3d4] flex items-start gap-2 leading-relaxed"
              >
                <span className="text-[#8a3ffc] dark:text-[#2fd6a1] font-bold mt-0.5">•</span>
                <span>{h}</span>
              </li>
            ))}
          </ul>

          <div className="pt-1 flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void finishTour()}
              disabled={saving}
            >
              Skip tour
            </Button>
            <div className="flex items-center gap-2">
              {stepIdx > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                >
                  Back
                </Button>
              )}
              {isLast ? (
                <Button
                  variant="primary"
                  size="sm"
                  loading={saving}
                  onClick={() => void finishTour()}
                  leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                >
                  Finish Tour
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                  rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                >
                  Next
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
