import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BellRing,
  Building2,
  Command,
  Cpu,
  Download,
  FileSpreadsheet,
  FilterX,
  LayoutDashboard,
  Menu,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { KaironMark } from '../components/KaironLogo';
import { AccountDetailDrawer } from '../components/dashboard/AccountDetailDrawer';
import { BatchUploadView } from '../components/dashboard/BatchUploadView';
import {
  ChurnTrendChart,
  CohortHeatmapCard,
  FutureOutlookCard,
  RiskDistributionChart,
} from '../components/dashboard/Charts';
import { CohortlyStudio } from '../components/dashboard/CohortlyStudio';
import { CustomerSegmentationSection } from '../components/dashboard/CustomerSegmentationSection';
import { KairosRightConsole } from '../components/dashboard/KairosRightConsole';
import { ModelDiagnosticsView } from '../components/dashboard/ModelDiagnosticsView';
import { OnboardingTourModal } from '../components/dashboard/OnboardingTourModal';
import { OverviewVisualBlueprint } from '../components/dashboard/OverviewVisualBlueprint';
import {
  PinnedPeekSidebar,
  type SidebarNavItem,
} from '../components/dashboard/PinnedPeekSidebar';
import { RetentionCopilotDrawer } from '../components/dashboard/RetentionCopilotDrawer';
import { RetentionWorkflowsView } from '../components/dashboard/RetentionWorkflowsView';
import { ScorerSandboxView } from '../components/dashboard/ScorerSandboxView';
import { SettingsProfileView } from '../components/dashboard/SettingsProfileView';
import {
  ShadcnPriorityAccountsCard,
  ShadcnSegmentRankWidget,
  ShadcnSegmentedKpiStrip,
  ShadcnStatisticsBento,
} from '../components/dashboard/ShadcnDashboardShellSections';
import { SurvivalCurvesSection } from '../components/dashboard/SurvivalCurvesSection';
import {
  Badge,
  Button,
  DataTable,
  DataTableColumn,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  RiskBadge,
  Select,
  SkeletonCard,
  SkeletonTable,
  showToast,
} from '../components/ui';
import {
  computePortfolioAnalytics,
  DashboardView,
  DateRangeFilter,
  deriveAccountKeyDrivers,
  filterAccounts,
  PlanFilter,
  RiskFilter,
  SegmentFilter,
  useAccountsQuery,
  useDashboardUrlState,
  useDatasetSummaryQuery,
  useDeleteAccountMutation,
  useHealthQuery,
  useModelMetricsQuery,
  useRetentionWorkflows,
  useWorkspaceNameQuery,
} from '../hooks/useKaironData';
import {
  completeUserOnboarding,
  downloadCohortTemplate,
  downloadPowerBiExportPack,
  fetchPortfolioAnomalies,
} from '../services/api';
import { ScoredAccountRecord } from '../services/userData';
import { CustomerProfile } from '../types';
import {
  escapeCsvCell,
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  getSegmentFromMrr,
} from '../utils/formatters';

const NAV_ITEMS: SidebarNavItem[] = [
  {
    id: 'overview',
    label: 'Overview Studio',
    shortLabel: 'Overview',
    tagline: 'Command & live NRR',
    group: 'intelligence',
    icon: <LayoutDashboard className="h-4 w-4" />,
  },
  {
    id: 'accounts',
    label: 'Portfolio Ledger',
    shortLabel: 'Accounts',
    tagline: 'Scoped SQLite risk',
    group: 'intelligence',
    icon: <Building2 className="h-4 w-4" />,
  },
  {
    id: 'workflows',
    label: 'Playbook Queue',
    shortLabel: 'Playbooks',
    tagline: 'Intervention SLA',
    group: 'intelligence',
    icon: <UserCheck className="h-4 w-4" />,
  },
  {
    id: 'scorer',
    label: 'Scorer & What-If',
    shortLabel: 'Scorer',
    tagline: 'TreeSHAP simulator',
    group: 'ml',
    icon: <Activity className="h-4 w-4" />,
  },
  {
    id: 'batch',
    label: 'Batch & Drift',
    shortLabel: 'Batch CSV',
    tagline: 'PSI/KS audit & score',
    group: 'ml',
    icon: <FileSpreadsheet className="h-4 w-4" />,
  },
  {
    id: 'model',
    label: 'Model ML & ROI',
    shortLabel: 'Model ML',
    tagline: 'Threshold & fairness',
    group: 'ml',
    icon: <Cpu className="h-4 w-4" />,
  },
  {
    id: 'settings',
    label: 'Workspace Settings',
    shortLabel: 'Settings',
    tagline: 'Profile & E2EE vault',
    group: 'governance',
    icon: <Settings className="h-4 w-4" />,
  },
];

type OverviewLens = 'trajectory' | 'survival' | 'cohorts' | 'ledger';

export interface DashboardWorkspaceProps {
  user: {
    name: string;
    email: string;
    workspaceName: string;
    initials: string;
    role?: string;
    onboardingCompleted?: boolean;
  };
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onUpdateWorkspaceName: (name: string) => void;
  onUpdateUserName: (name: string) => void;
  onCompleteOnboarding?: () => void;
  onLogout: () => Promise<void>;
}

export function DashboardWorkspace({
  user,
  theme,
  onToggleTheme,
  onUpdateWorkspaceName,
  onUpdateUserName,
  onCompleteOnboarding,
  onLogout,
}: DashboardWorkspaceProps) {
  const { view, filters, setView, setFilters, resetFilters } = useDashboardUrlState();
  const [overviewLens, setOverviewLens] = useState<OverviewLens>('trajectory');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [scorerSeedProfile, setScorerSeedProfile] = useState<CustomerProfile | null>(null);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [tourDismissed, setTourDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`kairon_tour_done:${user.email.toLowerCase()}`) === '1';
    } catch {
      return false;
    }
  });
  const [autoTourOpen, setAutoTourOpen] = useState<boolean>(
    () => user.onboardingCompleted === false && !tourDismissed
  );
  const autoTourMarkedRef = useRef(false);
  const [replayTourOpen, setReplayTourOpen] = useState(false);

  // Immediately persist onboarding completion the moment a new user sees the tour once,
  // so refreshing or closing mid-tour never re-triggers it on subsequent logins.
  useEffect(() => {
    if (user.onboardingCompleted !== false || tourDismissed) {
      setAutoTourOpen(false);
      return;
    }
    if (!autoTourMarkedRef.current) {
      autoTourMarkedRef.current = true;
      setAutoTourOpen(true);
      try {
        localStorage.setItem(`kairon_tour_done:${user.email.toLowerCase()}`, '1');
      } catch {
        // Ignore storage errors
      }
      void completeUserOnboarding().catch(() => null);
    }
  }, [user.onboardingCompleted, user.email, tourDismissed]);

  const handleEnsureOverview = useCallback(() => {
    setView('overview');
  }, [setView]);
  const [earlyWarningCount, setEarlyWarningCount] = useState(0);
  const [exportingPack, setExportingPack] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kairon_sidebar_pinned') === 'true';
    } catch {
      return false;
    }
  });
  const [pinnedViews, setPinnedViews] = useState<DashboardView[]>(() => {
    try {
      const saved = localStorage.getItem('kairon_pinned_views');
      if (saved) return JSON.parse(saved) as DashboardView[];
    } catch {
      // Fallback to sensible defaults
    }
    return ['overview', 'batch'];
  });
  const [recentViews, setRecentViews] = useState<DashboardView[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem('kairon_sidebar_pinned', String(sidebarPinned));
    } catch {
      // Ignore storage quota errors
    }
  }, [sidebarPinned]);

  useEffect(() => {
    try {
      localStorage.setItem('kairon_pinned_views', JSON.stringify(pinnedViews));
    } catch {
      // Ignore storage quota errors
    }
  }, [pinnedViews]);

  useEffect(() => {
    setRecentViews((prev) => [view, ...prev.filter((v) => v !== view)].slice(0, 4));
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // Safe fallback in test runners
    }
  }, [view]);

  useEffect(() => {
    function handleShortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setCopilotOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  function togglePinView(target: DashboardView) {
    setPinnedViews((prev) =>
      prev.includes(target) ? prev.filter((v) => v !== target) : [...prev, target],
    );
  }

  function reorderPinnedView(target: DashboardView, dir: 'up' | 'down') {
    setPinnedViews((prev) => {
      const idx = prev.indexOf(target);
      if (idx === -1) return prev;
      const nextIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  }

  const accountsQuery = useAccountsQuery(true);
  const datasetQuery = useDatasetSummaryQuery(true);
  const healthQuery = useHealthQuery();
  const modelMetricsQuery = useModelMetricsQuery(true);
  const wsNameQuery = useWorkspaceNameQuery(true);
  const clearAllMutation = useDeleteAccountMutation();

  const rawAccounts = accountsQuery.data || [];

  useEffect(() => {
    let cancelled = false;
    if (rawAccounts.length === 0) {
      setEarlyWarningCount(0);
      return;
    }
    void fetchPortfolioAnomalies()
      .then((res) => {
        if (!cancelled) setEarlyWarningCount(res.early_warning_count || 0);
      })
      .catch(() => {
        if (!cancelled) setEarlyWarningCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [rawAccounts.length]);

  const filteredAccounts = useMemo(
    () => filterAccounts(rawAccounts, filters),
    [rawAccounts, filters],
  );
  const analytics = useMemo(
    () => computePortfolioAnalytics(filteredAccounts),
    [filteredAccounts],
  );

  const prioritySortedAccounts = useMemo(
    () =>
      [...filteredAccounts].sort(
        (a, b) => Number(b.revenue_at_risk || 0) - Number(a.revenue_at_risk || 0),
      ),
    [filteredAccounts],
  );

  const workflows = useRetentionWorkflows(rawAccounts, user.name);
  const filteredWorkflows = useMemo(() => {
    const allowedIds = new Set(filteredAccounts.map((a) => a.id));
    return workflows.items.filter((w) => allowedIds.has(w.account.id));
  }, [workflows.items, filteredAccounts]);

  const selectedAccount = useMemo(
    () => rawAccounts.find((a) => a.id === selectedAccountId) || null,
    [rawAccounts, selectedAccountId],
  );

  const selectedWorkflow = useMemo(
    () => workflows.items.find((w) => w.account.id === selectedAccountId),
    [workflows.items, selectedAccountId],
  );

  const activeWorkspaceTitle = wsNameQuery.data || user.workspaceName;
  const hasActiveFilters =
    filters.dateRange !== 'all' ||
    filters.segment !== 'all' ||
    filters.plan !== 'all' ||
    filters.risk !== 'all' ||
    filters.q.trim().length > 0;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const num = Number(e.key);
      if (num >= 1 && num <= NAV_ITEMS.length) {
        setView(NAV_ITEMS[num - 1].id);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setView]);

  const baselineChurnRate = datasetQuery.data?.overall_churn_rate;
  const riskDeltaPts =
    typeof baselineChurnRate === 'number' && analytics.totalAccounts > 0
      ? analytics.weightedChurnPct - baselineChurnRate
      : null;

  function handleExportFilteredCsv() {
    if (filteredAccounts.length === 0) return;
    const headers = [
      'customer_id',
      'company_name',
      'segment',
      'contract_type',
      'risk_tier',
      'churn_probability',
      'monthly_charges',
      'revenue_at_risk',
      'key_drivers',
    ];
    const lines = [
      headers.join(','),
      ...filteredAccounts.map((acc) =>
        [
          acc.customer_id,
          acc.company_name,
          getSegmentFromMrr(acc.monthly_charges),
          acc.profile?.contract_type || 'One-Year',
          acc.risk_tier,
          acc.churn_probability,
          acc.monthly_charges,
          acc.revenue_at_risk,
          deriveAccountKeyDrivers(acc).join(' | '),
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kairon_filtered_accounts.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleConfirmClearAccounts() {
    await clearAllMutation.mutateAsync('all');
    setClearModalOpen(false);
    showToast('Cleared portfolio accounts', 'info');
  }

  const accountColumns: DataTableColumn<ScoredAccountRecord>[] = [
    {
      key: 'company_name',
      header: 'Account',
      sortValue: (a) => a.company_name,
      render: (a) => (
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink truncate max-w-[220px]">
            {a.company_name}
          </div>
          <div className="font-metric text-xs text-muted mt-0.5">
            {a.customer_id} • {getSegmentFromMrr(a.monthly_charges)}
          </div>
        </div>
      ),
    },
    {
      key: 'churn_probability',
      header: 'Risk Tier',
      sortValue: (a) => a.churn_probability,
      render: (a) => <RiskBadge tier={a.risk_tier} probability={a.churn_probability} />,
    },
    {
      key: 'contract_type',
      header: 'Plan',
      sortValue: (a) => a.profile?.contract_type || '',
      render: (a) => (
        <span className="text-[13.5px] font-medium text-secondary whitespace-nowrap">
          {a.profile?.contract_type || 'One-Year'}
        </span>
      ),
    },
    {
      key: 'drivers',
      header: 'Key Drivers',
      render: (a) => (
        <div className="flex flex-wrap gap-1.5 max-w-[280px]">
          {deriveAccountKeyDrivers(a).map((chip) => (
            <Badge key={chip} tone="neutral">
              {chip}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'monthly_charges',
      header: 'MRR',
      align: 'right',
      sortValue: (a) => a.monthly_charges,
      render: (a) => (
        <span className="font-metric text-[13.5px] font-medium text-ink">
          {formatCurrency(a.monthly_charges)}
        </span>
      ),
    },
    {
      key: 'revenue_at_risk',
      header: 'ARR at Risk',
      align: 'right',
      sortValue: (a) => a.revenue_at_risk,
      render: (a) => (
        <span className="font-metric text-[13.5px] font-semibold text-risk-critical">
          {formatCompactCurrency(a.revenue_at_risk)}
        </span>
      ),
    },
  ];

  const showFilterBar =
    view === 'overview' || view === 'accounts' || view === 'workflows';

  const cmdMatches = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const navHits = NAV_ITEMS.filter((n) => n.label.toLowerCase().includes(q)).map((n) => ({
      type: 'view' as const,
      id: n.id,
      title: `Go to ${n.label}`,
      subtitle: n.tagline,
      onPick: () => {
        setView(n.id);
        setCmdOpen(false);
      },
    }));
    const acctHits = rawAccounts
      .filter(
        (a) =>
          !q ||
          a.company_name.toLowerCase().includes(q) ||
          a.customer_id.toLowerCase().includes(q),
      )
      .slice(0, 6)
      .map((a) => ({
        type: 'account' as const,
        id: a.id,
        title: a.company_name,
        subtitle: `${a.customer_id} • ${a.risk_tier} (${formatPercent(a.churn_probability, 0)})`,
        onPick: () => {
          setSelectedAccountId(a.id);
          setCmdOpen(false);
        },
      }));
    return [...navHits, ...acctHits];
  }, [cmdQuery, rawAccounts, setView]);

  const activeFilterCount = [
    filters.q.trim().length > 0,
    filters.dateRange !== 'all',
    filters.segment !== 'all',
    filters.plan !== 'all',
    filters.risk !== 'all',
  ].filter(Boolean).length;

  function renderEmptyPortfolio() {
    return (
      <EmptyState
        artworkSrc="/images/kairon-cohorts.jpg"
        artworkAlt="Kairon cohort segmentation & survival horizon artwork"
        title="Upload your business CSV to generate predictions"
        description="No default or placeholder records are loaded. Upload any customer/business CSV export to run Kairon's ML pipeline and view risk tiers, revenue exposure, and 3M/6M/12M future retention forecasts."
        primaryAction={
          <Button
            variant="primary"
            size="md"
            onClick={() => setView('batch')}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Upload Business CSV
          </Button>
        }
        secondaryAction={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button
              variant="secondary"
              size="md"
              onClick={() => void downloadCohortTemplate()}
              leftIcon={<Download className="h-4 w-4" />}
            >
              Download blank header template
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => setView('scorer')}
              leftIcon={<Activity className="h-4 w-4" />}
            >
              Score single business record
            </Button>
          </div>
        }
      >
        <div className="rounded-xl border border-border bg-subtle/40 p-3.5 text-xs text-secondary space-y-1">
          <div className="font-semibold text-ink">CSV data requirements</div>
          <p>
            Required columns: <code className="font-metric text-accent">monthly_charges</code>,{' '}
            <code className="font-metric text-accent">contract_type</code>. Recommended:{' '}
            <code className="font-metric">customer_id</code>,{' '}
            <code className="font-metric">company_name</code>,{' '}
            <code className="font-metric">tenure_months</code>,{' '}
            <code className="font-metric">support_tickets_90d</code>,{' '}
            <code className="font-metric">feature_adoption_rate</code>,{' '}
            <code className="font-metric">nps_score</code>.
          </p>
        </div>
      </EmptyState>
    );
  }

  return (
    <div className="min-h-screen flex flex-col kairon-canvas-grid text-ink relative overflow-x-clip">
      {/* 3-Color Ambient Backdrop: Deep Obsidian Pine + Cream Sand + Electric Purple */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="absolute inset-0 kairon-mineral-texture" />
        <div className="absolute -top-32 right-[12%] h-[420px] w-[420px] rounded-full bg-[#8a3ffc]/10 blur-[120px] kairon-bloom-purple" />
        <div className="absolute bottom-[-120px] left-[18%] h-[400px] w-[400px] rounded-full bg-[#1f5a43]/14 blur-[120px] kairon-bloom-forest" />
        <svg
          viewBox="0 0 1440 900"
          fill="none"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full opacity-35"
        >
          <defs>
            <linearGradient id="kairon-page2-spline" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1f5a43" stopOpacity="0.28" />
              <stop offset="55%" stopColor="#8a3ffc" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#2fd6a1" stopOpacity="0.28" />
            </linearGradient>
          </defs>
          <path
            d="M -60 820 C 260 760, 490 640, 740 530 C 980 420, 1180 280, 1500 90"
            stroke="url(#kairon-page2-spline)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M -20 865 C 310 800, 560 690, 820 570 C 1060 460, 1260 320, 1540 130"
            stroke="#1f5a43"
            strokeOpacity="0.2"
            strokeWidth="1.4"
            strokeDasharray="7 12"
          />
        </svg>
      </div>

      {/* ShadcnSpace Sidebar 11 — Floating Pinned Peek Sidebar (Velvet Slate-Plum + Sand + Amethyst) */}
      <PinnedPeekSidebar
        items={NAV_ITEMS}
        activeView={view}
        onSelectView={setView}
        pinnedViews={pinnedViews}
        onTogglePinView={togglePinView}
        onReorderPinnedView={reorderPinnedView}
        recentViews={recentViews}
        pinnedOpen={sidebarPinned}
        onTogglePinnedOpen={() => setSidebarPinned((p) => !p)}
        workspaceName={activeWorkspaceTitle}
        user={user}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onOpenCopilot={() => setCopilotOpen(true)}
        onLogout={onLogout}
        accountCount={rawAccounts.length}
        workflowCount={workflows.items.length}
        earlyWarningCount={earlyWarningCount}
        rocAuc={healthQuery.data?.roc_auc}
      />

      {/* SidebarInset Container: smoothly shifts aside when Sidebar 11 is pinned open */}
      <div
        className={`relative z-10 flex-1 flex flex-col min-w-0 transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarPinned ? 'lg:pl-[288px]' : 'lg:pl-[72px]'
        }`}
      >
        {/* ShadcnSpace-Aligned Telemetry Site Header inside SidebarInset */}
        <header className="sticky top-0 z-30 kairon-glass-topbar border-b-[1.5px] border-[#1f5a43]/25 text-ink">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-15 py-2.5 flex items-center justify-between gap-3">
            {/* Left SidebarTrigger + Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                className="lg:hidden rounded-xl border border-border bg-subtle/70 p-2 text-secondary hover:text-ink"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open workspace navigation"
              >
                <Menu className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setSidebarPinned((p) => !p)}
                title={sidebarPinned ? 'Unpin sidebar (peek on hover)' : 'Pin sidebar open'}
                aria-label="Toggle pinned sidebar"
                className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#1f5a43]/30 bg-surface text-secondary hover:border-[#8a3ffc] hover:text-[#8a3ffc] transition-colors"
              >
                <PanelLeft className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2.5 min-w-0">
                <span className="lg:hidden inline-flex items-center gap-2">
                  <KaironMark size={26} />
                </span>
                <span className="font-metric text-xs text-muted hidden sm:inline truncate">
                  {activeWorkspaceTitle}
                </span>
                <span className="text-muted hidden sm:inline">/</span>
                <span className="font-editorial text-sm sm:text-base font-black text-ink truncate">
                  {NAV_ITEMS.find((n) => n.id === view)?.label || 'Overview Studio'}
                </span>

                {/* ShadcnSpace SiteHeader InputGroup Search Bar */}
                <button
                  type="button"
                  onClick={() => {
                    setCmdQuery('');
                    setCmdOpen(true);
                  }}
                  title="Search workspace or jump (⌘K)"
                  className="hidden md:flex items-center justify-between gap-3 h-8 w-56 lg:w-64 ml-2 rounded-xl border border-[#1f5a43]/25 bg-surface/90 px-3 text-xs text-muted hover:border-[#8a3ffc]/60 hover:text-ink transition-colors"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Search className="h-3.5 w-3.5 text-[#8a3ffc] shrink-0" />
                    <span className="truncate">Search accounts, views...</span>
                  </span>
                  <kbd className="rounded border border-border bg-subtle px-1.5 py-0.5 font-metric text-[9.5px] font-semibold text-secondary shrink-0">
                    ⌘K
                  </kbd>
                </button>
              </div>
            </div>

            {/* Right ShadcnSpace Action Controls + Notifications + User Avatar */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden xl:flex items-center gap-2 rounded-full border border-[#1f5a43] bg-[#0f2a20] px-3 py-1 text-[#faf6f0] shadow-subtle">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2fd6a1] animate-pulse" />
                <span className="font-metric text-[9.5px] tracking-[0.1em] text-[#efe3d4]">
                  MODEL AUC
                </span>
                <span className="font-editorial text-xs font-black text-[#b57cff] tabular-nums">
                  {healthQuery.data?.roc_auc
                    ? `${(healthQuery.data.roc_auc * 100).toFixed(1)}%`
                    : '84.0%'}
                </span>
              </div>

              {/* ShadcnSpace Notification Bell with Early Warning Dot */}
              <button
                type="button"
                onClick={() => {
                  if (earlyWarningCount > 0) {
                    setOverviewLens('survival');
                    setView('overview');
                  } else {
                    setView('accounts');
                  }
                }}
                title={
                  earlyWarningCount > 0
                    ? `${earlyWarningCount} anomaly early-warning alerts`
                    : 'No active anomaly alerts'
                }
                aria-label="Anomaly & priority alerts"
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#1f5a43]/25 bg-surface text-secondary hover:border-[#8a3ffc] hover:text-[#8a3ffc] transition-colors"
              >
                <BellRing className="h-4 w-4" />
                {(earlyWarningCount > 0 || analytics.highCriticalCount > 0) && (
                  <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#8a3ffc] ring-2 ring-surface" />
                )}
              </button>

              {/* ShadcnSpace User Avatar & Detailed Settings Studio Pill */}
              <button
                data-tour="settings-trigger"
                type="button"
                onClick={() => setView('settings')}
                title={`${user.name} · Workspace Settings`}
                className="hidden sm:inline-flex items-center gap-2 h-8 pl-1 pr-2.5 rounded-full border border-[#1f5a43]/25 bg-surface hover:border-[#8a3ffc]/60 transition-colors"
              >
                <span className="h-6 w-6 rounded-full bg-[#0f2a20] text-[#efe3d4] font-metric text-[10px] font-bold flex items-center justify-center">
                  {user.initials}
                </span>
                <span className="hidden lg:inline font-display text-xs font-semibold text-ink max-w-[90px] truncate">
                  {user.name.split(' ')[0]}
                </span>
              </button>

              <button
                type="button"
                disabled={rawAccounts.length === 0 || exportingPack}
                onClick={async () => {
                  setExportingPack(true);
                  try {
                    await downloadPowerBiExportPack();
                    showToast('Exported Power BI CSV pack (star schema)', 'success');
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : 'Export pack failed',
                      'error',
                    );
                  } finally {
                    setExportingPack(false);
                  }
                }}
                className="hidden md:inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-border bg-surface text-xs font-display font-semibold text-ink hover:border-accent disabled:opacity-45 transition-all"
              >
                <Download className="h-3.5 w-3.5 text-accent" />
                <span>BI Pack</span>
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Toggle color theme"
                title="Toggle Sand / Velvet Dark Mode"
                className="lg:hidden inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-border bg-surface text-xs font-display font-semibold text-ink hover:border-amethyst transition-all"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 text-ink" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-amethyst" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setView('scorer')}
                className="inline-flex items-center gap-1.5 h-8 rounded-full bg-gradient-to-r from-[#0f2a20] via-[#0f2a20] to-[#1f5a43] hover:brightness-110 px-3.5 font-display text-xs font-bold text-[#faf6f0] border border-[#564585]/50 shadow-subtle transition-all"
              >
                <Plus className="h-3.5 w-3.5 text-[#b57cff]" />
                <span className="hidden sm:inline">Score Account</span>
                <span className="sm:hidden">Score</span>
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Slide-Over Drawer (< 1024px) */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-[#10241b]/65 backdrop-blur-sm"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-72 h-full kairon-floating-glass-dock text-[#faf6f0] p-5 flex flex-col justify-between overflow-y-auto">
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <span className="font-editorial italic text-lg font-bold text-[#faf6f0]">Kairon.</span>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    className="rounded-lg p-1.5 text-[#9ebfb2] hover:text-[#faf6f0]"
                    aria-label="Close menu"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="space-y-2">
                  {NAV_ITEMS.map((item) => {
                    const active = view === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setView(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`w-full flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-left transition-all border ${
                          active
                            ? 'bg-gradient-to-r from-[#efe3d4] to-[#e6d3cb] text-[#10241b] border-[#efe3d4]'
                            : 'text-[#efe3d4] border-transparent hover:bg-[#1f5a43]/30'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <span className={active ? 'text-[#8a3ffc]' : 'text-[#2fd6a1]'}>
                            {item.icon}
                          </span>
                          <div>
                            <div className="font-display text-xs font-bold">{item.label}</div>
                            <div className="text-[10.5px] opacity-80">{item.tagline}</div>
                          </div>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="pt-4 border-t border-[#faf6f0]/15 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{user.name}</div>
                  <div className="text-[10.5px] text-[#c4b8db] truncate">{user.email}</div>
                </div>
                <Button variant="danger" size="sm" onClick={() => void onLogout()}>
                  Sign out
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Compact Status & Collapsible Cross-Module Filter Ribbon */}
        <div className="relative z-10 max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4 space-y-3">
          {showFilterBar && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs font-metric text-secondary">
                  <span className="inline-flex items-center gap-1.5 rounded-full kairon-glass-card px-3 py-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    <span>
                      {rawAccounts.length > 0
                        ? `Scope: ${filteredAccounts.length} / ${rawAccounts.length} accounts`
                        : 'Workspace Ready (0 accounts loaded)'}
                    </span>
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1 rounded-full border border-risk-critical-border bg-risk-critical-bg px-2.5 py-1 font-metric text-[11px] font-semibold text-risk-critical hover:opacity-90"
                    >
                      <FilterX className="h-3 w-3" />
                      Reset ({activeFilterCount})
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setFiltersExpanded((v) => !v)}
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-display text-xs font-semibold border transition-all ${
                    filtersExpanded || hasActiveFilters
                      ? 'bg-[#0f2a20] text-[#faf6f0] border-transparent shadow-subtle'
                      : 'kairon-glass-card text-ink hover:border-amethyst/50'
                  }`}
                >
                  <SlidersHorizontal
                    className={`h-3.5 w-3.5 ${
                      filtersExpanded || hasActiveFilters ? 'text-[#b57cff]' : 'text-amethyst'
                    }`}
                  />
                  <span>
                    {filtersExpanded || hasActiveFilters
                      ? `Filters${activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}`
                      : 'Filter Portfolio'}
                  </span>
                </button>
              </div>

            {(filtersExpanded || hasActiveFilters) && (
              <div className="kairon-view-enter rounded-2xl kairon-glass-card px-4 py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            <div className="sm:col-span-2 lg:col-span-4">
              <Input
                value={filters.q}
                onChange={(e) => setFilters({ q: e.target.value })}
                placeholder="Filter company or ID across workspace..."
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                aria-label="Date range filter"
                value={filters.dateRange}
                onChange={(e) =>
                  setFilters({ dateRange: e.target.value as DateRangeFilter })
                }
                options={[
                  { value: 'all', label: 'All dates' },
                  { value: '7d', label: 'Last 7 days' },
                  { value: '30d', label: 'Last 30 days' },
                  { value: '90d', label: 'Last 90 days' },
                ]}
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                aria-label="Customer segment filter"
                value={filters.segment}
                onChange={(e) =>
                  setFilters({ segment: e.target.value as SegmentFilter })
                }
                options={[
                  { value: 'all', label: 'All segments' },
                  { value: 'Enterprise', label: 'Enterprise ($2k+)' },
                  { value: 'Mid-Market', label: 'Mid-Market ($500+)' },
                  { value: 'SMB', label: 'SMB (<$500)' },
                ]}
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                aria-label="Plan type filter"
                value={filters.plan}
                onChange={(e) => setFilters({ plan: e.target.value as PlanFilter })}
                options={[
                  { value: 'all', label: 'All plans' },
                  { value: 'Month-to-Month', label: 'Month-to-Month' },
                  { value: 'One-Year', label: 'One-Year' },
                  { value: 'Two-Year', label: 'Two-Year' },
                ]}
              />
            </div>

            <div className="flex items-center gap-2 lg:col-span-2">
              <div className="flex-1 min-w-0">
                <Select
                  aria-label="Risk tier filter"
                  value={filters.risk}
                  onChange={(e) => setFilters({ risk: e.target.value as RiskFilter })}
                  options={[
                    { value: 'all', label: 'All risk tiers' },
                    { value: 'Critical', label: 'Critical' },
                    { value: 'High', label: 'High' },
                    { value: 'Moderate', label: 'Moderate' },
                    { value: 'Low', label: 'Low' },
                  ]}
                />
              </div>
              {hasActiveFilters && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={resetFilters}
                  title="Reset all filters"
                  leftIcon={<FilterX className="h-3.5 w-3.5" />}
                  className="h-10 shrink-0"
                >
                  Reset
                </Button>
              )}
            </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Split Atelier Body */}
      <main className="relative z-10 flex-1 px-4 sm:px-6 pt-5 pb-24 lg:pb-12 max-w-[1520px] w-full mx-auto">
        <div key={view} className="kairon-view-enter space-y-6">
          {view === 'overview' && (
            <div className="space-y-6">
              {accountsQuery.isLoading ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                  </div>
                  <SkeletonTable rows={5} />
                </div>
              ) : accountsQuery.isError ? (
                <ErrorState
                  message="Could not fetch scored portfolio from /api/accounts."
                  onRetry={() => void accountsQuery.refetch()}
                />
              ) : (
                <>
                  {/* 1. ShadcnSpace Statistics-01 Bento (6 + 3 + 3 Hero & Secondary Stat Cards) */}
                  <ShadcnStatisticsBento
                    userName={user.name}
                    workspaceName={activeWorkspaceTitle}
                    analytics={analytics}
                    earlyWarningCount={earlyWarningCount}
                    rocAuc={healthQuery.data?.roc_auc}
                    orbitAccounts={prioritySortedAccounts.map((a) => ({
                      customer_id: a.customer_id,
                      company_name: a.company_name,
                      churn_probability: a.churn_probability,
                      risk_tier: a.risk_tier,
                      monthly_charges: a.monthly_charges,
                      top_driver: a.risk_tier,
                    }))}
                    onSelectAccount={(id) => setSelectedAccountId(id)}
                    onNavigate={setView}
                    onOpenCopilot={() => setCopilotOpen(true)}
                    onJumpToCohortly={() => {
                      document
                        .getElementById('kairon-cohortly-studio')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    onJumpToSurvival={() => {
                      setOverviewLens('survival');
                      setTimeout(() => {
                        document
                          .getElementById('kairon-overview-lenses')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 40);
                    }}
                  />

                  {/* 2. ShadcnSpace Statistics-02 Unified 4-Bay Horizontal KPI Strip */}
                  <ShadcnSegmentedKpiStrip
                    analytics={analytics}
                    riskDeltaPts={riskDeltaPts}
                    rocAuc={healthQuery.data?.roc_auc}
                  />

                  {/* 3. ShadcnSpace Dashboard-Shell 8 + 4 Grid: Priority Table / Empty State + Fieldnote Console */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                    <div className="xl:col-span-8 flex">
                      <div className="w-full flex [&>*]:w-full">
                        <ShadcnPriorityAccountsCard
                          accounts={prioritySortedAccounts}
                          onSelectAccount={(id) => setSelectedAccountId(id)}
                          onSimulateAccount={(prof) => {
                            setScorerSeedProfile(prof);
                            setView('scorer');
                          }}
                          onUploadCsv={() => setView('batch')}
                          onDownloadTemplate={() => void downloadCohortTemplate()}
                          onScoreSingle={() => setView('scorer')}
                          onOpenFullLedger={() => setView('accounts')}
                        />
                      </div>
                    </div>

                    <div className="xl:col-span-4 flex xl:sticky xl:top-20 self-start">
                      <div className="w-full flex [&>aside]:w-full">
                        <KairosRightConsole
                          analytics={analytics}
                          priorityAccounts={prioritySortedAccounts}
                          earlyWarningCount={earlyWarningCount}
                          rocAuc={healthQuery.data?.roc_auc}
                          onSelectAccount={(id) => setSelectedAccountId(id)}
                          onSimulateAccount={(prof) => {
                            setScorerSeedProfile(prof);
                            setView('scorer');
                          }}
                          onOpenFullCopilot={() => setCopilotOpen(true)}
                          onOpenBatchUpload={() => setView('batch')}
                        />
                      </div>
                    </div>
                  </div>

                  {/* 4. ShadcnSpace Dashboard-Shell 8 + 4 Grid: Trajectory Chart + Ranked Segment Widget (or Blueprint when empty) */}
                  {rawAccounts.length > 0 ? (
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                      <div className="xl:col-span-8">
                        <ChurnTrendChart analytics={analytics} />
                      </div>
                      <div className="xl:col-span-4">
                        <ShadcnSegmentRankWidget
                          analytics={analytics}
                          activeSegment={filters.segment}
                          activePlan={filters.plan}
                          onSelectSegment={(seg) =>
                            setFilters({ segment: filters.segment === seg ? 'all' : seg })
                          }
                          onSelectPlan={(plan) =>
                            setFilters({ plan: filters.plan === plan ? 'all' : plan })
                          }
                        />
                      </div>
                    </div>
                  ) : (
                    <OverviewVisualBlueprint
                      metrics={modelMetricsQuery.data}
                      hideLaunchpad
                      onUploadCsv={() => setView('batch')}
                      onDownloadTemplate={() => void downloadCohortTemplate()}
                      onScoreSingle={() => setView('scorer')}
                    />
                  )}

                  {/* 5. Rethought COHORTLY Intelligence Studio */}
                  <CohortlyStudio
                    analytics={analytics}
                    accounts={filteredAccounts}
                    activePlan={filters.plan}
                    onSelectPlan={(plan) =>
                      setFilters({ plan: filters.plan === plan ? 'all' : plan })
                    }
                    onUploadCsv={() => setView('batch')}
                    onDownloadTemplate={() => void downloadCohortTemplate()}
                    onScoreSingle={(prof) => {
                      if (prof) setScorerSeedProfile(prof);
                      setView('scorer');
                    }}
                    onOpenSurvivalLens={() => {
                      if (rawAccounts.length === 0) {
                        setView('model');
                        return;
                      }
                      setOverviewLens('survival');
                      setTimeout(() => {
                        document
                          .getElementById('kairon-overview-lenses')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 40);
                    }}
                    onOpenLedgerLens={() => {
                      setOverviewLens('ledger');
                      setTimeout(() => {
                        document
                          .getElementById('kairon-overview-lenses')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 40);
                    }}
                  />

                  {/* 6. Deep Studio Analytical Lenses (when accounts are loaded) */}
                  {rawAccounts.length > 0 && (
                    <div className="space-y-5">
                      {/* Studio Analytical Lens Switcher */}
                      <div id="kairon-overview-lenses" className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div
                            className="inline-flex flex-wrap items-center gap-1 rounded-full kairon-glass-card p-1"
                            role="tablist"
                            aria-label="Overview Analytical Lenses"
                          >
                            {(
                              [
                                { id: 'trajectory', label: 'Trajectory & Risk' },
                                { id: 'survival', label: 'Survival & Anomalies' },
                                { id: 'cohorts', label: 'Heatmap & Personas' },
                                { id: 'ledger', label: 'Priority Ledger' },
                              ] as Array<{ id: OverviewLens; label: string }>
                            ).map((tab) => {
                              const isSel = overviewLens === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  role="tab"
                                  aria-selected={isSel}
                                  onClick={() => setOverviewLens(tab.id)}
                                  className={`rounded-full px-3.5 py-1.5 font-display text-xs font-semibold transition-all ${
                                    isSel
                                      ? 'bg-[#0f2a20] text-[#faf6f0] shadow-subtle'
                                      : 'text-secondary hover:text-ink hover:bg-subtle/60'
                                  }`}
                                >
                                  {tab.label}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={filteredAccounts.length === 0}
                              onClick={handleExportFilteredCsv}
                              leftIcon={<Download className="h-3.5 w-3.5" />}
                            >
                              Export CSV
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setView('accounts')}
                            >
                              Full Ledger →
                            </Button>
                          </div>
                        </div>

                        <div key={overviewLens} className="kairon-view-enter space-y-5">
                          {overviewLens === 'trajectory' && (
                            <>
                              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                                <div className="lg:col-span-7">
                                  <ChurnTrendChart analytics={analytics} />
                                </div>
                                <div className="lg:col-span-5">
                                  <RiskDistributionChart
                                    analytics={analytics}
                                    activeTier={filters.risk}
                                    onSelectTier={(tier) =>
                                      setFilters({
                                        risk: filters.risk === tier ? 'all' : tier,
                                      })
                                    }
                                  />
                                </div>
                              </div>
                              <FutureOutlookCard analytics={analytics} />
                            </>
                          )}

                          {overviewLens === 'survival' && (
                            <SurvivalCurvesSection
                              accountCount={analytics.totalAccounts}
                              analytics={analytics}
                            />
                          )}

                          {overviewLens === 'cohorts' && (
                            <>
                              <CohortHeatmapCard
                                analytics={analytics}
                                activePlan={filters.plan}
                                onSelectPlan={(plan) =>
                                  setFilters({
                                    plan: filters.plan === plan ? 'all' : plan,
                                  })
                                }
                              />
                              <CustomerSegmentationSection
                                accountCount={analytics.totalAccounts}
                              />
                            </>
                          )}

                          {overviewLens === 'ledger' && (
                            <DataTable
                              rows={filteredAccounts}
                              columns={accountColumns}
                              getRowKey={(a) => a.id}
                              initialSortKey="revenue_at_risk"
                              initialSortDir="desc"
                              pageSize={8}
                              onRowClick={(acc) => setSelectedAccountId(acc.id)}
                              emptyState={
                                <EmptyState
                                  title="No accounts match the active filters"
                                  description="Try broadening your segment, plan, risk tier, or search query."
                                  primaryAction={
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      onClick={resetFilters}
                                    >
                                      Clear all filters
                                    </Button>
                                  }
                                />
                              }
                              footerSummary={
                                <span className="font-metric">
                                  Total filtered exposure:{' '}
                                  <strong className="text-ink">
                                    {formatCompactCurrency(analytics.totalRevenueAtRisk)}
                                  </strong>
                                </span>
                              }
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {view === 'accounts' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-ink">
                    All Portfolio Accounts
                  </h2>
                  <p className="text-[13.5px] text-secondary mt-0.5">
                    Synchronized directly with scoped SQLite /api/accounts ({filteredAccounts.length}{' '}
                    matching filters)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={filteredAccounts.length === 0}
                    onClick={handleExportFilteredCsv}
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                  >
                    Export CSV
                  </Button>
                  {rawAccounts.length > 0 && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => setClearModalOpen(true)}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    >
                      Clear portfolio
                    </Button>
                  )}
                </div>
              </div>

              {accountsQuery.isLoading ? (
                <SkeletonTable rows={8} />
              ) : rawAccounts.length === 0 ? (
                renderEmptyPortfolio()
              ) : (
                <DataTable
                  rows={filteredAccounts}
                  columns={accountColumns}
                  getRowKey={(a) => a.id}
                  initialSortKey="churn_probability"
                  initialSortDir="desc"
                  pageSize={15}
                  onRowClick={(acc) => setSelectedAccountId(acc.id)}
                  emptyState={
                    <EmptyState
                      title="No accounts match the active filters"
                      description="Adjust your global filter bar above to view matching accounts."
                      primaryAction={
                        <Button variant="secondary" size="sm" onClick={resetFilters}>
                          Reset filters
                        </Button>
                      }
                    />
                  }
                  footerSummary={
                    <span className="font-metric">
                      MRR:{' '}
                      <strong className="text-ink">
                        {formatCompactCurrency(analytics.totalMRR)}
                      </strong>{' '}
                      • ARR at Risk:{' '}
                      <strong className="text-risk-critical">
                        {formatCompactCurrency(analytics.totalRevenueAtRisk)}
                      </strong>
                    </span>
                  }
                />
              )}
            </div>
          )}

          {view === 'scorer' && <ScorerSandboxView initialProfile={scorerSeedProfile} />}

          {view === 'batch' && <BatchUploadView />}

          {view === 'workflows' && (
            <RetentionWorkflowsView
              items={filteredWorkflows}
              onUpdateWorkflow={workflows.updateWorkflow}
              onSelectAccount={(acc) => setSelectedAccountId(acc.id)}
              onNavigateBatch={() => setView('batch')}
            />
          )}

          {view === 'model' && <ModelDiagnosticsView />}

          {view === 'settings' && (
            <SettingsProfileView
              user={{ ...user, workspaceName: activeWorkspaceTitle }}
              theme={theme}
              sidebarPinned={sidebarPinned}
              totalAccounts={rawAccounts.length}
              totalArr={analytics.totalARR}
              urgentCount={analytics.highCriticalCount}
              onToggleTheme={onToggleTheme}
              onToggleSidebarPinned={(next) =>
                setSidebarPinned((prev) => (typeof next === 'boolean' ? next : !prev))
              }
              onUpdateWorkspaceName={onUpdateWorkspaceName}
              onUpdateUserName={onUpdateUserName}
              onReplayTour={() => {
                setView('overview');
                setReplayTourOpen(true);
              }}
              onOpenClearPortfolio={() => setClearModalOpen(true)}
              onExportFilteredCsv={handleExportFilteredCsv}
              onLogout={onLogout}
            />
          )}
        </div>
        </main>
      </div>

      {/* Mobile Floating Frosted Thumb Dock (< 1024px) */}
      <nav
        className="lg:hidden fixed bottom-3 inset-x-3 z-30 kairon-floating-glass-dock rounded-2xl px-2 py-1.5 flex items-center justify-around gap-1 shadow-popover"
        aria-label="Mobile quick workspace navigation"
      >
        {(['overview', 'accounts', 'scorer', 'batch'] as DashboardView[]).map((tabId) => {
          const item = NAV_ITEMS.find((n) => n.id === tabId)!;
          const active = view === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setView(tabId)}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-xl transition-all ${
                active
                  ? 'bg-[#faf6f0] text-[#282041] shadow-subtle'
                  : 'text-[#dfd6e8] hover:text-[#faf6f0]'
              }`}
            >
              <span className={active ? 'text-[#8a3ffc]' : 'text-[#c4b8db]'}>{item.icon}</span>
              <span className="font-display text-[10px] font-bold leading-none truncate">
                {item.shortLabel.split(' ')[0]}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setCopilotOpen(true)}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-xl text-[#e9d5ff] hover:bg-[#faf6f0]/10 transition-all"
        >
          <img
            src="/images/kairon-copilot-orb.jpg"
            alt=""
            className="h-4 w-4 rounded-full object-cover border border-[#b57cff]/60"
          />
          <span className="font-display text-[10px] font-bold leading-none">Copilot</span>
        </button>
      </nav>

      {/* Account Detail Slide-Over Drawer */}
      <AccountDetailDrawer
        account={selectedAccount}
        open={Boolean(selectedAccount)}
        onClose={() => setSelectedAccountId(null)}
        workflowStatus={selectedWorkflow?.status || 'Suggested'}
        workflowOwner={selectedWorkflow?.owner || user.name}
        workflowOutcome={selectedWorkflow?.outcome || ''}
        currentUserName={user.name}
        onUpdateWorkflow={(patch) => {
          if (selectedAccount) {
            workflows.updateWorkflow(selectedAccount.id, patch);
          }
        }}
        onSimulateAccount={(prof) => {
          setScorerSeedProfile(prof);
          setView('scorer');
        }}
      />

      {/* ShadcnSpace-style Command Palette Modal */}
      <Modal
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        title="Command Palette"
        description="Jump directly to any view, ML diagnostics module, or customer record."
        footer={
          <div className="w-full flex items-center justify-between text-[11px] font-metric text-muted">
            <span>
              {cmdMatches.length} {cmdMatches.length === 1 ? 'match' : 'matches'} available
            </span>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px]">
                  Click
                </kbd>
                to navigate
              </span>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <Input
            autoFocus
            value={cmdQuery}
            onChange={(e) => setCmdQuery(e.target.value)}
            placeholder="Type view name, company, or ID..."
            leftIcon={<Command className="h-4 w-4 text-amethyst" />}
          />
          <div className="max-h-72 overflow-y-auto divide-y divide-border rounded-2xl border border-border bg-surface/80">
            {cmdMatches.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">
                No matching views or accounts.
              </div>
            ) : (
              cmdMatches.map((m) => (
                <button
                  key={`${m.type}-${m.id}`}
                  type="button"
                  onClick={m.onPick}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-subtle/75 transition-colors group"
                >
                  <div>
                    <div className="text-sm font-semibold text-ink group-hover:text-amethyst transition-colors">
                      {m.title}
                    </div>
                    <div className="text-xs text-secondary mt-0.5">{m.subtitle}</div>
                  </div>
                  <Badge tone="amethyst">{m.type === 'view' ? 'View' : 'Account'}</Badge>
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Clear Portfolio Confirmation Modal */}
      <Modal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        title="Clear all scored accounts?"
        description="This removes every stored account record from SQLite in this workspace."
        footer={
          <>
            <Button variant="secondary" size="md" onClick={() => setClearModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              loading={clearAllMutation.isPending}
              onClick={handleConfirmClearAccounts}
            >
              Clear portfolio
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink leading-relaxed">
          You can re-import accounts anytime from Batch Upload or by scoring a single account.
        </p>
      </Modal>

      {/* AI Retention Copilot Drawer */}
      <RetentionCopilotDrawer
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        accountCount={rawAccounts.length}
      />

      {/* New-User-Only Anchored Spotlight Tour (auto-runs once for newly created accounts; replayable inside Settings) */}
      <OnboardingTourModal
        open={autoTourOpen || replayTourOpen}
        userName={user.name}
        userEmail={user.email}
        onEnsureOverview={handleEnsureOverview}
        onComplete={() => {
          setAutoTourOpen(false);
          setTourDismissed(true);
          setReplayTourOpen(false);
          onCompleteOnboarding?.();
        }}
      />
    </div>
  );
}
