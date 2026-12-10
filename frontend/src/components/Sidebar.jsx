import React, { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Target,
  Compass,
  Sliders,
  ShieldCheck,
  GitCompare,
  Clock,
  CheckSquare,
  Bot,
  BrainCircuit,
  BookOpen,
  Settings,
  TrendingUp,
  Sparkles,
  Pin,
  PinOff,
  X
} from 'lucide-react';

export const TOP_NAV_ITEMS = [
  { id: 'dashboard', path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'plan', path: '/plan', label: 'Personalized Plan', icon: Target },
  { id: 'assets', path: '/assets', label: 'Explore Assets', icon: Compass },
  { id: 'simulator', path: '/simulator', label: 'Portfolio Simulator', icon: Sliders },
  { id: 'scenarios', path: '/scenarios', label: 'Scenario Comparison', icon: GitCompare },
  { id: 'risk', path: '/risk', label: 'Risk Analysis', icon: ShieldCheck },
  { id: 'time-roi', path: '/time-roi', label: 'Time ROI', icon: Clock },
  { id: 'productivity', path: '/productivity', label: 'Productivity', icon: CheckSquare },
  { id: 'ml-insights', path: '/ml-insights', label: 'ML Insights', icon: BrainCircuit, badge: 'ML', isAI: true },
  { id: 'assistant', path: '/assistant', label: 'AI Assistant', icon: Bot, badge: 'AI', isAI: true },
  { id: 'learning', path: '/learning', label: 'Financial Learning', icon: BookOpen },
];

export const SETTINGS_ITEM = { id: 'settings', path: '/settings', label: 'Settings', icon: Settings };

export const NAV_ITEMS = [...TOP_NAV_ITEMS, SETTINGS_ITEM];

export default function Sidebar({
  isPinned,
  setIsPinned,
  isTouchOnly = false,
  mobileOpen,
  setMobileOpen,
  onExpandedChange
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const [hoveredTooltip, setHoveredTooltip] = useState(null);
  const enterTimerRef = useRef(null);
  const leaveTimerRef = useRef(null);
  const edgeZoneRef = useRef(null);
  const desktopAsideRef = useRef(null);

  const isExpandedDesktop = Boolean(isPinned || isHovered || hasFocus);

  useEffect(() => {
    onExpandedChange?.(isExpandedDesktop);
  }, [isExpandedDesktop, onExpandedChange]);

  useEffect(() => {
    if (isExpandedDesktop) {
      setHoveredTooltip(null);
    }
  }, [isExpandedDesktop]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onWindowKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [mobileOpen, setMobileOpen]);

  const isWithinSidebarTrigger = (target) =>
    Boolean(
      target &&
        typeof Node !== 'undefined' &&
        target instanceof Node &&
        ((desktopAsideRef.current && desktopAsideRef.current.contains(target)) ||
          (edgeZoneRef.current && edgeZoneRef.current.contains(target)))
    );

  const cancelPendingEnter = () => {
    if (enterTimerRef.current) {
      clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
  };

  const cancelPendingCollapse = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const handleMouseEnterZone = () => {
    cancelPendingCollapse();
    if (isExpandedDesktop || enterTimerRef.current) return;
    // Brief hysteresis (~90ms) prevents the page from breathing when grazing the edge strip
    enterTimerRef.current = setTimeout(() => {
      enterTimerRef.current = null;
      setIsHovered(true);
    }, 90);
  };

  const handleMouseLeaveZone = (e) => {
    if (e && isWithinSidebarTrigger(e.relatedTarget)) {
      return;
    }
    cancelPendingEnter();
    cancelPendingCollapse();
    setHoveredTooltip(null);
    leaveTimerRef.current = setTimeout(() => {
      leaveTimerRef.current = null;
      setIsHovered(false);
    }, 260);
  };

  const handleSidebarFocus = () => {
    cancelPendingEnter();
    cancelPendingCollapse();
    setHasFocus(true);
  };

  const handleSidebarBlur = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setHasFocus(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      cancelPendingEnter();
      cancelPendingCollapse();
      setIsHovered(false);
      setHasFocus(false);
      setHoveredTooltip(null);
      if (desktopAsideRef.current && desktopAsideRef.current.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
  };

  useEffect(
    () => () => {
      cancelPendingEnter();
      cancelPendingCollapse();
    },
    []
  );

  const showCollapsedTooltip = (e, item, collapsed) => {
    if (!collapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHoveredTooltip({
      id: item.id,
      label: item.label,
      badge: item.badge || null,
      top: rect.top + rect.height / 2,
    });
  };

  const hideTooltip = () => setHoveredTooltip(null);

  const renderNavItem = (item, collapsed, mobileMode) => {
    const Icon = item.icon;
    return (
      <div
        key={item.id}
        className="relative group"
        onMouseEnter={(e) => showCollapsedTooltip(e, item, collapsed)}
        onMouseLeave={hideTooltip}
      >
        <NavLink
          to={item.path}
          onClick={(e) => {
            hideTooltip();
            if (mobileMode) {
              setMobileOpen(false);
            } else if (!isPinned) {
              cancelPendingEnter();
              cancelPendingCollapse();
              setIsHovered(false);
              setHasFocus(false);
              e.currentTarget.blur();
            }
          }}
          aria-label={item.label}
          title={collapsed ? item.label : undefined}
          className={({ isActive }) =>
            `w-full py-2.5 pl-[11px] pr-3 flex items-center justify-between gap-2 rounded-xl text-sm font-medium leading-5 overflow-hidden assetra-sidebar-item relative ${
              isActive
                ? item.isAI
                  ? 'bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/45 shadow-sm'
                  : 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/35 shadow-sm'
                : 'text-slate-400 hover:text-slate-100 hover:bg-emerald-950/60 border border-transparent'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span
                  data-testid={`sidebar-active-indicator-${item.id}`}
                  className={`absolute left-0 top-2 bottom-2 w-1 rounded-r-full ${
                    item.isAI ? 'bg-[#7C3AED]' : 'bg-[#10B981]'
                  }`}
                />
              )}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 assetra-sidebar-item ${
                    isActive
                      ? item.isAI
                        ? 'text-violet-400'
                        : 'text-[#10B981]'
                      : 'text-slate-400 group-hover:text-slate-200'
                  }`}
                />
                <span
                  aria-hidden={collapsed}
                  className={`flex-1 min-w-0 text-[13px] font-medium leading-5 tracking-normal text-ellipsis assetra-sidebar-label ${
                    collapsed ? 'assetra-sidebar-label-closed' : 'assetra-sidebar-label-open'
                  }`}
                >
                  {item.label}
                </span>
              </div>
              {item.badge && (
                <span
                  aria-hidden={collapsed}
                  className={`flex items-center gap-1 text-[10px] font-semibold bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/40 px-1.5 py-0.5 rounded-md font-mono shrink-0 assetra-sidebar-label ${
                    collapsed ? 'assetra-sidebar-label-closed' : 'assetra-sidebar-label-open'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5 text-violet-400" />
                  {item.badge}
                </span>
              )}
            </>
          )}
        </NavLink>
      </div>
    );
  };

  const renderSidebarContent = (mobileMode = false) => {
    const collapsed = !mobileMode && !isExpandedDesktop;

    return (
      <div className="flex flex-col h-full overflow-hidden">
        {/* Brand Header + Pin Button near logo */}
        <div className="h-16 shrink-0 flex items-center justify-between gap-2 pl-3.5 pr-3 border-b border-emerald-950 overflow-hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#10B981] flex items-center justify-center text-[#07110D] font-black shadow-lg shadow-[#10B981]/20 shrink-0">
              <TrendingUp className="w-5 h-5 text-[#07110D] stroke-[2.5]" />
            </div>
            <div
              aria-hidden={collapsed}
              className={`min-w-0 assetra-sidebar-label ${
                collapsed ? 'assetra-sidebar-label-closed' : 'assetra-sidebar-label-open'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-base tracking-tight text-white">
                  ASSETRA
                </span>
                <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30 rounded">
                  v2.0
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-medium tracking-wide uppercase whitespace-nowrap">
                Multi-Asset Analytics
              </p>
            </div>
          </div>

          {mobileMode ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-emerald-950 assetra-sidebar-item"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="sidebar-pin-btn"
              tabIndex={collapsed ? -1 : 0}
              aria-hidden={collapsed}
              onClick={(e) => {
                setIsPinned(!isPinned);
                if (e.detail > 0) {
                  e.currentTarget.blur();
                }
              }}
              aria-pressed={isPinned}
              aria-label={isPinned ? 'Unpin sidebar' : 'Pin sidebar'}
              title={isPinned ? 'Unpin sidebar (auto-collapse)' : 'Pin sidebar open'}
              className={`p-1.5 rounded-lg border assetra-sidebar-item assetra-sidebar-label shrink-0 ${
                collapsed ? 'assetra-sidebar-label-closed' : 'assetra-sidebar-label-open'
              } ${
                isPinned
                  ? 'bg-[#10B981]/20 text-[#10B981] border-[#10B981]/40'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-emerald-950/80 border-transparent'
              }`}
            >
              {isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Scrollable Top Section (only this region scrolls on short screens; Settings stays pinned at bottom) */}
        <div
          data-testid="sidebar-nav-scroll"
          onScroll={hideTooltip}
          className="flex-1 min-h-0 overflow-y-auto px-2.5 py-1.5 flex flex-col justify-between gap-2"
        >
          <nav className="space-y-1.5" aria-label="Main navigation">
            {TOP_NAV_ITEMS.map((item) => renderNavItem(item, collapsed, mobileMode))}
          </nav>

          {/* Compact Sandbox Status Card */}
          <div className="shrink-0 pt-1">
            <div
              className="w-full h-9 pl-[11px] pr-3 rounded-xl bg-[#07110D]/90 border border-emerald-950 flex items-center justify-between gap-2 text-xs overflow-hidden"
              title="Educational simulator across 6 asset classes. No real funds or trades."
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-[18px] flex items-center justify-center shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse motion-reduce:animate-none" />
                </span>
                <span
                  aria-hidden={collapsed}
                  className={`font-semibold text-slate-300 text-[11px] assetra-sidebar-label ${
                    collapsed ? 'assetra-sidebar-label-closed' : 'assetra-sidebar-label-open'
                  }`}
                >
                  Sandbox Mode
                </span>
              </div>
              <span
                aria-hidden={collapsed}
                className={`text-[11px] text-[#10B981] font-medium shrink-0 assetra-sidebar-label ${
                  collapsed ? 'assetra-sidebar-label-closed' : 'assetra-sidebar-label-open'
                }`}
              >
                Active
              </span>
            </div>
          </div>
        </div>

        {/* Bottom-Pinned Settings (last item at bottom at every screen height) */}
        <div
          data-testid="sidebar-pinned-settings"
          className="shrink-0 mt-auto border-t border-emerald-950 px-2.5 py-2 bg-[#0B1914]/95"
        >
          {renderNavItem(SETTINGS_ITEM, collapsed, mobileMode)}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* 12px left-edge hover strip on desktop (hover-capable >= 768px) */}
      {!isTouchOnly && (
        <div
          ref={edgeZoneRef}
          data-testid="sidebar-edge-zone"
          onMouseEnter={handleMouseEnterZone}
          onMouseLeave={handleMouseLeaveZone}
          className="hidden md:block fixed inset-y-0 left-0 w-3 z-50"
          aria-hidden="true"
        />
      )}

      {/* Desktop Hover/Focus/Pin Sidebar: 64px default -> smoothly pushes content to 256px (250ms cubic-bezier) */}
      {!isTouchOnly && (
        <aside
          ref={desktopAsideRef}
          data-testid="desktop-sidebar"
          data-expanded={String(isExpandedDesktop)}
          data-pinned={String(isPinned)}
          onMouseEnter={handleMouseEnterZone}
          onMouseLeave={handleMouseLeaveZone}
          onFocus={handleSidebarFocus}
          onBlur={handleSidebarBlur}
          onKeyDown={handleKeyDown}
          className={`hidden md:flex flex-col fixed inset-y-0 left-0 h-screen max-h-screen overflow-hidden bg-[#0B1914]/95 backdrop-blur-md border-r border-emerald-950 shrink-0 select-none z-40 assetra-sidebar-shell ${
            isExpandedDesktop ? 'w-64 shadow-2xl shadow-black/60' : 'w-16'
          }`}
        >
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Floating Tooltip ONLY when sidebar is collapsed */}
      {!isTouchOnly && !isExpandedDesktop && hoveredTooltip && (
        <div
          role="tooltip"
          style={{ top: hoveredTooltip.top }}
          className="hidden md:flex pointer-events-none fixed left-[72px] -translate-y-1/2 z-50 px-3 py-1.5 rounded-lg bg-[#0B1914] text-slate-100 text-xs font-medium border border-emerald-900 shadow-xl whitespace-nowrap items-center gap-2"
        >
          <span>{hoveredTooltip.label}</span>
          {hoveredTooltip.badge && (
            <span className="text-[10px] font-mono text-violet-300 bg-[#7C3AED]/25 px-1.5 py-0.5 rounded">
              {hoveredTooltip.badge}
            </span>
          )}
        </div>
      )}

      {/* Mobile & Touch-Only (<768px or hover:none) Slide-Out Drawer */}
      <div
        className={`fixed inset-0 z-50 ${isTouchOnly ? 'block' : 'md:hidden'} assetra-sidebar-overlay ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          data-testid="mobile-drawer-overlay"
          className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        />
        <aside
          data-testid="mobile-sidebar"
          className={`fixed inset-y-0 left-0 w-64 bg-[#0B1914] border-r border-emerald-950 shadow-2xl transform assetra-sidebar-drawer ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent(true)}
        </aside>
      </div>
    </>
  );
}
