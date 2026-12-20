import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Pin,
  PinOff,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';

export type DashboardView =
  | 'overview'
  | 'accounts'
  | 'workflows'
  | 'scorer'
  | 'batch'
  | 'model'
  | 'settings';

export type SidebarGroup = 'intelligence' | 'ml' | 'governance' | 'workspace';

export interface SidebarNavItem {
  id: DashboardView;
  label: string;
  shortLabel: string;
  sublabel?: string;
  tagline?: string;
  group: SidebarGroup;
  badge?: string | number;
  icon: React.ReactNode;
}

export interface PinnedPeekSidebarProps {
  items: SidebarNavItem[];
  activeView: DashboardView;
  onSelectView: (view: DashboardView) => void;
  pinnedViews: DashboardView[];
  onTogglePinView: (view: DashboardView) => void;
  onReorderPinnedView: (view: DashboardView, direction: 'up' | 'down') => void;
  recentViews: DashboardView[];
  pinnedOpen: boolean;
  onTogglePinnedOpen: () => void;
  onExpandedWidthChange?: (expanded: boolean) => void;
  workspaceName: string;
  user: {
    name: string;
    email: string;
    initials: string;
  };
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenCopilot: () => void;
  onLogout: () => Promise<void>;
  accountCount: number;
  workflowCount: number;
  earlyWarningCount: number;
  rocAuc?: number;
}

const SECTION_META: { id: SidebarGroup; label: string }[] = [
  { id: 'intelligence', label: 'INTELLIGENCE' },
  { id: 'ml', label: 'ML & DIAGNOSTICS' },
  { id: 'governance', label: 'GOVERNANCE' },
  { id: 'workspace', label: 'WORKSPACE' },
];

const SPRING_SIDEBAR = { type: 'spring' as const, stiffness: 260, damping: 28, mass: 0.9 };

function RailTooltip({
  label,
  sublabel,
  visible,
}: {
  label: string;
  sublabel?: string;
  visible: boolean;
}) {
  if (!visible) return null;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute left-[76px] top-1/2 z-[70] -translate-y-1/2 whitespace-nowrap rounded-xl border border-[#1f5a43]/70 bg-[#081711]/95 px-3 py-2 text-left shadow-xl backdrop-blur-md"
    >
      <div className="text-[12px] font-semibold text-[#faf6f0]">{label}</div>
      {sublabel ? (
        <div className="mt-0.5 font-mono text-[10px] tracking-wide text-[#b9c6be]">{sublabel}</div>
      ) : null}
    </div>
  );
}

export const PinnedPeekSidebar: React.FC<PinnedPeekSidebarProps> = ({
  items,
  activeView,
  onSelectView,
  pinnedViews,
  onTogglePinView,
  recentViews,
  pinnedOpen,
  onTogglePinnedOpen,
  onExpandedWidthChange,
  workspaceName,
  user,
  theme,
  onToggleTheme,
  onOpenCopilot,
  onLogout,
  accountCount,
  workflowCount,
  earlyWarningCount,
  rocAuc = 84.0,
}) => {
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredRailId, setHoveredRailId] = useState<string | null>(null);
  const [tooltipReadyId, setTooltipReadyId] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [aucDisplay, setAucDisplay] = useState<number>(rocAuc);
  const tooltipTimerRef = useRef<number | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);

  const isExpanded = pinnedOpen || hovered || focusWithin;
  const isOverlayAuto = !pinnedOpen && (hovered || focusWithin);

  useEffect(() => {
    onExpandedWidthChange?.(isExpanded);
  }, [isExpanded, onExpandedWidthChange]);

  // Count up AUC once on initial mount
  useEffect(() => {
    if (reducedMotion) {
      setAucDisplay(rocAuc);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 1100;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      setAucDisplay(Number((rocAuc * eased).toFixed(1)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rocAuc, reducedMotion]);

  // Keyboard shortcut `[` toggles pinned sidebar, arrow keys move between items
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (!isInput && e.key === '[' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        onTogglePinnedOpen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onTogglePinnedOpen]);

  const handleRailEnter = (id: string) => {
    setHoveredRailId(id);
    if (tooltipTimerRef.current) window.clearTimeout(tooltipTimerRef.current);
    tooltipTimerRef.current = window.setTimeout(() => {
      setTooltipReadyId(id);
    }, 120);
  };

  const handleRailLeave = () => {
    setHoveredRailId(null);
    setTooltipReadyId(null);
    if (tooltipTimerRef.current) {
      window.clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = null;
    }
  };

  const pinnedItems = useMemo(
    () =>
      pinnedViews
        .map((id) => items.find((it) => it.id === id))
        .filter((it): it is SidebarNavItem => Boolean(it)),
    [items, pinnedViews]
  );

  const pinnedSet = useMemo(() => new Set(pinnedViews), [pinnedViews]);

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getBadgeValue = (item: SidebarNavItem): string | number | undefined => {
    if (item.id === 'accounts' && accountCount > 0) return accountCount;
    if (item.id === 'workflows' && workflowCount > 0) return workflowCount;
    if (item.id === 'batch' && earlyWarningCount > 0) return earlyWarningCount;
    return item.badge;
  };

  const handleNavKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const container = e.currentTarget;
    const focusables = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[data-nav-item="true"]')
    );
    const idx = focusables.indexOf(document.activeElement as HTMLButtonElement);
    if (idx === -1) return;
    e.preventDefault();
    const nextIdx =
      e.key === 'ArrowDown'
        ? (idx + 1) % focusables.length
        : (idx - 1 + focusables.length) % focusables.length;
    focusables[nextIdx]?.focus();
  };

  const renderNavRow = (
    item: SidebarNavItem,
    index: number,
    options: { isPinnedBlock?: boolean; showPinDot?: boolean } = {}
  ) => {
    const isActive = activeView === item.id;
    const isPinned = pinnedSet.has(item.id);
    const badge = getBadgeValue(item);
    const subText = item.sublabel || item.tagline || '';
    const tooltipKey = `${options.isPinnedBlock ? 'pin' : 'sec'}-${item.id}`;
    const iconNode = item.icon;

    // In collapsed rail mode, deduplicate: do not show pinned destinations a second time in their section
    if (!isExpanded && !options.isPinnedBlock && isPinned) {
      return null;
    }

    return (
      <div
        key={tooltipKey}
        className="group relative"
        onMouseEnter={() => handleRailEnter(tooltipKey)}
        onMouseLeave={handleRailLeave}
      >
        <button
          type="button"
          data-nav-item="true"
          aria-label={`${item.label}${subText ? ` — ${subText}` : ''}`}
          aria-current={isActive ? 'page' : undefined}
          onClick={() => {
            onSelectView(item.id);
            setMobileOpen(false);
          }}
          className={`relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b57cff] ${
            isActive
              ? 'text-[#faf6f0]'
              : 'text-[#b9c6be] hover:bg-white/[0.06] hover:text-[#faf6f0]'
          }`}
        >
          {isActive ? (
            <motion.span
              layoutId={reducedMotion ? undefined : 'kairon-sidebar-active-pill'}
              transition={reducedMotion ? { duration: 0 } : SPRING_SIDEBAR}
              className="absolute inset-0 rounded-xl border border-[#b57cff]/30 bg-gradient-to-r from-[#8a3ffc]/25 via-[#8a3ffc]/10 to-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
            >
              <span className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r-full bg-[#b57cff]" />
            </motion.span>
          ) : null}

          <span
            className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-150 group-hover:translate-x-0.5 ${
              isActive
                ? 'bg-[#8a3ffc]/25 text-[#d7b8ff]'
                : 'bg-white/[0.04] text-[#9fb2a8] group-hover:text-[#faf6f0]'
            }`}
          >
            {iconNode}
            {options.showPinDot && isPinned && isExpanded ? (
              <span
                title="Pinned"
                className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-[#06130e] bg-[#b57cff]"
              />
            ) : null}
          </span>

          <AnimatePresence initial={false}>
            {isExpanded ? (
              <motion.div
                key="label"
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, x: -6 }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { duration: 0.16, delay: Math.min(index * 0.02, 0.12) }
                }
                className="relative z-10 min-w-0 flex-1 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold tracking-tight">
                    {item.label}
                  </span>
                  {badge !== undefined && badge !== '' ? (
                    <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#e9dfd2]">
                      {badge}
                    </span>
                  ) : null}
                </div>
                <div className="truncate font-mono text-[10px] tracking-wide text-[#8ea398]">
                  {subText}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </button>

        {isExpanded ? (
          <button
            type="button"
            aria-label={isPinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
            title={isPinned ? 'Unpin' : 'Pin to top'}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePinView(item.id);
            }}
            className="absolute right-2 top-1/2 z-20 -translate-y-1/2 rounded-md p-1 text-[#8ea398] opacity-0 transition-all hover:bg-white/10 hover:text-[#faf6f0] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b57cff] group-hover:opacity-100"
          >
            {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <RailTooltip
            label={item.label}
            sublabel={subText}
            visible={hoveredRailId === tooltipKey && tooltipReadyId === tooltipKey}
          />
        )}
      </div>
    );
  };

  const renderSidebarBody = (forMobile = false) => {
    const expanded = forMobile ? true : isExpanded;
    return (
      <div
        className="flex h-full flex-col overflow-hidden text-[#faf6f0]"
        onKeyDown={handleNavKeyDown}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1f5a43] bg-gradient-to-br from-[#163a2b] to-[#081711] font-serif text-lg font-black text-[#efe3d4] shadow-inner">
              K
            </div>
            {expanded ? (
              <div className="min-w-0 overflow-hidden">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-serif text-[15px] font-bold tracking-tight text-[#faf6f0]">
                    Kairon
                  </span>
                  <span className="text-[#b57cff]">•</span>
                </div>
                <div className="truncate font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#8ea398]">
                  {workspaceName || 'KAIRON'}
                </div>
              </div>
            ) : null}
          </div>

          {forMobile ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation drawer"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#e9dfd2] hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          ) : expanded ? (
            <button
              type="button"
              onClick={onTogglePinnedOpen}
              aria-label={pinnedOpen ? 'Switch sidebar to auto-collapse' : 'Pin sidebar open'}
              title={pinnedOpen ? 'Auto-collapse rail ([)' : 'Pin sidebar open ([)'}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#b9c6be] transition-colors hover:bg-white/10 hover:text-[#faf6f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b57cff]"
            >
              {pinnedOpen ? (
                <ChevronLeft className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          ) : null}
        </div>

        {/* Status Chip */}
        <div className="px-3 pt-3">
          <div
            className={`flex items-center gap-2 rounded-xl border border-[#1f5a43]/70 bg-[#0d241b]/80 px-2.5 py-1.5 ${
              expanded ? 'justify-between' : 'justify-center'
            }`}
            title={`XGBOOST ENGINE ${rocAuc.toFixed(1)}% AUC`}
          >
            <span className="relative flex h-2 w-2 shrink-0">
              {!reducedMotion ? (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2fd6a1] opacity-75" />
              ) : null}
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#2fd6a1]" />
            </span>
            {expanded ? (
              <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#d5e4dc] tabular-nums">
                XGBOOST ENGINE {aucDisplay.toFixed(1)}% AUC
              </span>
            ) : null}
          </div>
        </div>

        {/* Scrollable Nav */}
        <div className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
          {/* PINNED */}
          {pinnedItems.length > 0 ? (
            <div>
              {expanded ? (
                <button
                  type="button"
                  onClick={() => toggleSection('pinned')}
                  className="mb-1.5 flex w-full items-center justify-between px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8ea398] hover:text-[#e9dfd2]"
                >
                  <span>PINNED ({pinnedItems.length})</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${
                      collapsedSections['pinned'] ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              ) : null}
              {!collapsedSections['pinned'] ? (
                <div className="space-y-1">
                  {pinnedItems.map((item, idx) =>
                    renderNavRow(item, idx, { isPinnedBlock: true })
                  )}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* GROUPED SECTIONS */}
          {SECTION_META.map((sec) => {
            const groupItems = items.filter((it) => it.group === sec.id);
            if (groupItems.length === 0) return null;
            const isCollapsed = Boolean(collapsedSections[sec.id]);
            return (
              <div key={sec.id}>
                {expanded ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(sec.id)}
                    className="mb-1.5 flex w-full items-center justify-between px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8ea398] hover:text-[#e9dfd2]"
                  >
                    <span>{sec.label}</span>
                    <ChevronDown
                      className={`h-3 w-3 transition-transform ${
                        isCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                  </button>
                ) : (
                  <div className="mx-2 my-2 h-px bg-white/[0.08]" />
                )}

                <AnimatePresence initial={false}>
                  {!isCollapsed || !expanded ? (
                    <motion.div
                      initial={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                      transition={{ duration: reducedMotion ? 0 : 0.16 }}
                      className="space-y-1 overflow-visible"
                    >
                      {groupItems.map((item, idx) =>
                        renderNavRow(item, idx, { isPinnedBlock: false, showPinDot: true })
                      )}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            );
          })}

          {/* RECENT HISTORY / AI RETENTION COPILOT */}
          <div>
            {expanded ? (
              <div className="mb-1.5 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8ea398]">
                RECENT HISTORY
              </div>
            ) : (
              <div className="mx-2 my-2 h-px bg-white/[0.08]" />
            )}

            <div
              className="relative"
              onMouseEnter={() => handleRailEnter('copilot')}
              onMouseLeave={handleRailLeave}
            >
              <button
                type="button"
                data-nav-item="true"
                onClick={() => {
                  onOpenCopilot();
                  setMobileOpen(false);
                }}
                aria-label="AI Retention Copilot"
                className="group relative flex w-full items-center gap-3 rounded-xl border border-[#8a3ffc]/35 bg-gradient-to-r from-[#8a3ffc]/20 to-[#143728]/50 px-2.5 py-2 text-left text-[#faf6f0] transition-all hover:border-[#b57cff]/60 hover:from-[#8a3ffc]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b57cff]"
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8a3ffc]/30 text-[#d9bcff] ${
                    !reducedMotion ? 'animate-pulse' : ''
                  }`}
                >
                  <Sparkles className="h-4 w-4" />
                </span>
                {expanded ? (
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <div className="truncate text-[12.5px] font-semibold">AI Retention Copilot</div>
                    <div className="truncate font-mono text-[10px] text-[#c7b3e6]">
                      Scoped SQL · ⌘J
                    </div>
                  </div>
                ) : null}
              </button>
              {!expanded ? (
                <RailTooltip
                  label="AI Retention Copilot"
                  sublabel="Scoped SQL · ⌘J"
                  visible={hoveredRailId === 'copilot' && tooltipReadyId === 'copilot'}
                />
              ) : null}
            </div>

            {expanded && recentViews.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1 px-1">
                {recentViews.slice(0, 3).map((rv) => {
                  const found = items.find((it) => it.id === rv);
                  if (!found) return null;
                  return (
                    <button
                      key={rv}
                      type="button"
                      onClick={() => {
                        onSelectView(rv);
                        setMobileOpen(false);
                      }}
                      className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-[#b9c6be] hover:bg-white/10 hover:text-[#faf6f0]"
                    >
                      {found.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-white/[0.08] p-2.5">
          <div
            className={`flex items-center gap-2.5 rounded-xl bg-white/[0.04] p-2 ${
              expanded ? 'justify-between' : 'justify-center'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#b57cff]/40 bg-[#173b2c] font-mono text-[11px] font-bold text-[#efe3d4]">
                {user.initials || 'KP'}
              </div>
              {expanded ? (
                <div className="min-w-0 overflow-hidden">
                  <div className="truncate text-[12.5px] font-semibold text-[#faf6f0]">
                    {user.name}
                  </div>
                  <div className="truncate font-mono text-[10px] text-[#8ea398]">{user.email}</div>
                </div>
              ) : null}
            </div>

            {expanded ? (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#b9c6be] transition-colors hover:bg-white/10 hover:text-[#faf6f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b57cff]"
                >
                  <motion.span
                    key={theme}
                    initial={reducedMotion ? false : { rotate: -60, opacity: 0 }}
                    animate={{ rotate: 0, opacity: 1 }}
                    transition={{ duration: reducedMotion ? 0 : 0.2 }}
                  >
                    {theme === 'dark' ? (
                      <Sun className="h-3.5 w-3.5" />
                    ) : (
                      <Moon className="h-3.5 w-3.5" />
                    )}
                  </motion.span>
                </button>
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  aria-label="Sign out"
                  title="Sign out"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#b9c6be] transition-colors hover:bg-rose-500/20 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b57cff]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Overlay scrim when auto-expanded over content */}
      <AnimatePresence>
        {isOverlayAuto ? (
          <motion.div
            key="sidebar-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
            onClick={() => {
              setHovered(false);
              setFocusWithin(false);
            }}
            className="fixed inset-0 z-40 hidden bg-[#06130e]/35 backdrop-blur-[2px] lg:block"
            aria-hidden="true"
          />
        ) : null}
      </AnimatePresence>

      {/* Desktop Fixed Rail / Expanded Sidebar */}
      <motion.aside
        ref={sidebarRef}
        data-tour="sidebar-nav"
        aria-label="Primary workspace navigation"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocusWithin(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setFocusWithin(false);
          }
        }}
        animate={{ width: isExpanded ? 288 : 72 }}
        transition={reducedMotion ? { duration: 0 } : SPRING_SIDEBAR}
        className="fixed bottom-0 left-0 top-0 z-50 hidden border-r border-[#1f5a43]/70 bg-gradient-to-b from-[#0b2017] via-[#081711] to-[#06130e] shadow-[8px_0_32px_rgba(6,19,14,0.28)] lg:block"
      >
        {renderSidebarBody(false)}
      </motion.aside>

      {/* Mobile Floating Trigger + Bottom Sheet Drawer */}
      <div className="fixed bottom-4 left-4 z-40 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="flex h-11 items-center gap-2 rounded-full border border-[#1f5a43] bg-[#081711] px-4 text-xs font-semibold text-[#faf6f0] shadow-xl"
        >
          <Menu className="h-4 w-4 text-[#b57cff]" />
          <span>Menu</span>
        </button>
      </div>

      <AnimatePresence>
        {mobileOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-[#06130e]/60 backdrop-blur-sm"
            />
            <motion.div
              initial={reducedMotion ? { opacity: 0 } : { y: '100%' }}
              animate={reducedMotion ? { opacity: 1 } : { y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { y: '100%' }}
              transition={reducedMotion ? { duration: 0 } : SPRING_SIDEBAR}
              drag={reducedMotion ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 320 }}
              dragElastic={0.18}
              onDragEnd={(_, info) => {
                if (info.offset.y > 110 || info.velocity.y > 500) {
                  setMobileOpen(false);
                }
              }}
              className="absolute bottom-0 left-0 right-0 max-h-[84vh] overflow-hidden rounded-t-3xl border-t border-[#1f5a43] bg-[#081711] shadow-2xl"
            >
              <div className="mx-auto my-2 h-1 w-10 rounded-full bg-white/20" />
              <div className="h-[78vh]">{renderSidebarBody(true)}</div>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
};

export default PinnedPeekSidebar;
