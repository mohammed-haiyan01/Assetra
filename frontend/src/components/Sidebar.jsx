import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

export const NAV_ITEMS = [
  { id: 'dashboard', path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'plan', path: '/plan', label: 'Personalized Plan', icon: Target },
  { id: 'assets', path: '/assets', label: 'Explore Assets', icon: Compass },
  { id: 'simulator', path: '/simulator', label: 'Portfolio Simulator', icon: Sliders },
  { id: 'risk', path: '/risk', label: 'Risk Analysis', icon: ShieldCheck },
  { id: 'scenarios', path: '/scenarios', label: 'Scenario Comparison', icon: GitCompare },
  { id: 'time-roi', path: '/time-roi', label: 'Time ROI', icon: Clock },
  { id: 'productivity', path: '/productivity', label: 'Productivity', icon: CheckSquare },
  { id: 'ml-insights', path: '/ml-insights', label: 'ML Insights', icon: BrainCircuit, badge: 'ML', isAI: true },
  { id: 'assistant', path: '/assistant', label: 'AI Assistant', icon: Bot, badge: 'AI', isAI: true },
  { id: 'learning', path: '/learning', label: 'Financial Learning', icon: BookOpen },
  { id: 'settings', path: '/settings', label: 'Settings', icon: Settings },
];

export default function Sidebar({
  isPinned,
  setIsPinned,
  onExpandedChange,
  isTouchOnly = false,
  mobileOpen,
  setMobileOpen
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const leaveTimerRef = useRef(null);
  const desktopAsideRef = useRef(null);

  const isExpandedDesktop = Boolean(isPinned || isHovered || hasFocus);

  useLayoutEffect(() => {
    onExpandedChange?.(isExpandedDesktop);
  }, [isExpandedDesktop, onExpandedChange]);

  const cancelPendingCollapse = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const handleMouseEnterZone = () => {
    cancelPendingCollapse();
    setIsHovered(true);
  };

  const handleMouseLeaveZone = () => {
    cancelPendingCollapse();
    leaveTimerRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 300);
  };

  const handleSidebarFocus = () => {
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
      cancelPendingCollapse();
      setIsHovered(false);
      setHasFocus(false);
      if (desktopAsideRef.current && desktopAsideRef.current.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
  };

  useEffect(() => () => cancelPendingCollapse(), []);

  const renderSidebarContent = (mobileMode = false) => {
    const collapsed = !mobileMode && !isExpandedDesktop;

    return (
      <div className="flex flex-col justify-between h-full overflow-hidden">
        <div>
          {/* Brand Header */}
          <div className={`h-16 flex items-center border-b border-emerald-950 ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#10B981] flex items-center justify-center text-[#07110D] font-black shadow-lg shadow-[#10B981]/20 shrink-0">
                <TrendingUp className="w-5 h-5 text-[#07110D] stroke-[2.5]" />
              </div>
              {!collapsed && (
                <div className="truncate">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-base tracking-tight text-white">
                      ASSETRA
                    </span>
                    <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30 rounded">
                      v2.0
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium tracking-wide uppercase truncate">
                    Multi-Asset Analytics
                  </p>
                </div>
              )}
            </div>

            {mobileMode ? (
              <button
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-emerald-950 transition-colors"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            ) : (
              !collapsed && (
                <button
                  type="button"
                  data-testid="sidebar-pin-btn"
                  onClick={(e) => {
                    setIsPinned(!isPinned);
                    if (e.detail > 0) {
                      e.currentTarget.blur();
                    }
                  }}
                  aria-pressed={isPinned}
                  aria-label={isPinned ? 'Unpin sidebar' : 'Pin sidebar'}
                  title={isPinned ? 'Unpin sidebar (auto-collapse)' : 'Pin sidebar open'}
                  className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                    isPinned
                      ? 'bg-[#10B981]/20 text-[#10B981] border-[#10B981]/40'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-emerald-950/80 border-transparent'
                  }`}
                >
                  {isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                </button>
              )
            )}
          </div>

          {/* Client-Side Router Navigation Links */}
          <nav className={`p-2.5 space-y-1 ${collapsed ? 'mt-1' : 'mt-2'}`} aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.id} className="relative group">
                  <NavLink
                    to={item.path}
                    onClick={() => mobileMode && setMobileOpen(false)}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      `w-full flex items-center ${collapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2'} rounded-xl text-sm font-medium transition-colors relative ${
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
                            className={`absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full ${item.isAI ? 'bg-[#7C3AED]' : 'bg-[#10B981]'}`}
                          />
                        )}
                        <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3 min-w-0'}`}>
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 ${
                              isActive
                                ? item.isAI
                                  ? 'text-violet-400'
                                  : 'text-[#10B981]'
                                : 'text-slate-400 group-hover:text-slate-200'
                            }`}
                          />
                          {!collapsed && <span className="truncate text-[13px]">{item.label}</span>}
                        </div>
                        {!collapsed && item.badge && (
                          <span className="flex items-center gap-1 text-[10px] font-semibold bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/40 px-1.5 py-0.5 rounded-md font-mono shrink-0">
                            <Sparkles className="w-2.5 h-2.5 text-violet-400" />
                            {item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Footer Sandbox Card */}
        {collapsed ? (
          <div className="p-3 flex justify-center border-t border-emerald-950">
            <div
              className="w-9 h-9 rounded-xl bg-[#07110D] border border-emerald-950 flex items-center justify-center"
              title="Educational Sandbox Active"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse motion-reduce:animate-none" />
            </div>
          </div>
        ) : (
          <div className="p-3.5 m-3 rounded-2xl bg-[#07110D]/90 border border-emerald-950 text-xs">
            <div className="flex items-center justify-between text-slate-400 mb-1.5">
              <span className="font-semibold text-slate-300">Sandbox Mode</span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#10B981] font-medium">
                <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse motion-reduce:animate-none" />
                Active
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Educational simulator across 6 asset classes. No real funds or trades.
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* 12px left-edge hover hotzone on desktop (hover-capable >= 768px) */}
      {!isTouchOnly && (
        <div
          data-testid="sidebar-edge-zone"
          onMouseEnter={handleMouseEnterZone}
          onMouseLeave={handleMouseLeaveZone}
          className="hidden md:block fixed inset-y-0 left-0 w-3 z-50"
          aria-hidden="true"
        />
      )}

      {/* Desktop Cursor/Hover/Pin Sidebar (64px default -> 256px on hover/focus/pin, shifting main content alongside it) */}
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
          className={`hidden md:flex flex-col fixed inset-y-0 left-0 h-screen bg-[#0B1914]/95 backdrop-blur-md border-r border-emerald-950 shrink-0 select-none z-40 transition-[width] duration-200 ease-out motion-reduce:transition-none ${
            isExpandedDesktop ? 'w-64 shadow-2xl shadow-black/60' : 'w-16'
          }`}
        >
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Mobile & Touch-Only (<768px or hover:none) Slide-Out Drawer */}
      <div
        className={`fixed inset-0 z-50 ${isTouchOnly ? 'block' : 'md:hidden'} transition-opacity duration-200 motion-reduce:transition-none ${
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
          className={`fixed inset-y-0 left-0 w-64 bg-[#0B1914] border-r border-emerald-950 shadow-2xl transform transition-transform duration-200 motion-reduce:transition-none ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent(true)}
        </aside>
      </div>
    </>
  );
}
