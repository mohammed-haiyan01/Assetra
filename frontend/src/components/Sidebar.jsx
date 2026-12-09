import React, { useEffect, useState } from 'react';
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
  PanelLeftClose,
  PanelLeftOpen,
  X
} from 'lucide-react';

export const TOP_NAV_ITEMS = [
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
];

export const SETTINGS_ITEM = { id: 'settings', path: '/settings', label: 'Settings', icon: Settings };

export const NAV_ITEMS = [...TOP_NAV_ITEMS, SETTINGS_ITEM];

export default function Sidebar({
  isCollapsed,
  setIsCollapsed,
  mobileOpen,
  setMobileOpen
}) {
  const [hoveredTooltip, setHoveredTooltip] = useState(null);

  useEffect(() => {
    if (!isCollapsed) {
      setHoveredTooltip(null);
    }
  }, [isCollapsed]);

  const showTooltip = (e, item, collapsed) => {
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

  const renderNavLink = (item, collapsed, mobileMode) => {
    const Icon = item.icon;
    return (
      <div
        key={item.id}
        className="relative group"
        onMouseEnter={(e) => showTooltip(e, item, collapsed)}
        onMouseLeave={hideTooltip}
      >
        <NavLink
          to={item.path}
          onClick={() => {
            hideTooltip();
            if (mobileMode) setMobileOpen(false);
          }}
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
                  className={`absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full ${
                    item.isAI ? 'bg-[#7C3AED]' : 'bg-[#10B981]'
                  }`}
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
  };

  const renderSidebarContent = (mobileMode = false) => {
    const collapsed = !mobileMode && isCollapsed;

    return (
      <div className="flex flex-col h-full overflow-hidden">
        {/* Brand Header */}
        <div
          className={`h-16 shrink-0 flex items-center border-b border-emerald-950 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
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
              type="button"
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
                onClick={() => setIsCollapsed(true)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-emerald-950/80 transition-colors"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed */}
        {collapsed && (
          <div className="flex justify-center pt-3 pb-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              className="p-2 rounded-xl text-slate-400 hover:text-[#10B981] hover:bg-emerald-950/80 border border-transparent hover:border-emerald-900 transition-all"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Scrollable Top Navigation List (only this top section scrolls if taller than viewport) */}
        <div
          data-testid="sidebar-nav-scroll"
          onScroll={hideTooltip}
          className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col justify-between gap-3"
        >
          <nav className="space-y-1" aria-label="Main navigation">
            {TOP_NAV_ITEMS.map((item) => renderNavLink(item, collapsed, mobileMode))}
          </nav>

          {/* Compact Sandbox Status Card */}
          {collapsed ? (
            <div className="pt-2 flex justify-center">
              <div
                className="w-9 h-9 rounded-xl bg-[#07110D] border border-emerald-950 flex items-center justify-center"
                title="Educational Sandbox Active"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse motion-reduce:animate-none" />
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-[#07110D]/90 border border-emerald-950 text-xs shrink-0">
              <div className="flex items-center justify-between text-slate-400 mb-1">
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

        {/* Bottom-Pinned Settings with Divider Above */}
        <div
          data-testid="sidebar-pinned-settings"
          className="shrink-0 mt-auto border-t border-emerald-950 p-3 bg-[#0B1914]/95"
        >
          {renderNavLink(SETTINGS_ITEM, collapsed, mobileMode)}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky Left Sidebar (>= 768px / md breakpoint) */}
      <aside
        data-testid="desktop-sidebar"
        data-collapsed={String(isCollapsed)}
        className={`hidden md:flex flex-col sticky top-0 h-screen max-h-screen overflow-hidden bg-[#0B1914]/95 backdrop-blur-md border-r border-emerald-950 shrink-0 select-none z-30 transition-all duration-200 motion-reduce:transition-none ${
          isCollapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Floating Tooltip in Collapsed Desktop Mode (positioned cleanly outside scroll overflow) */}
      {isCollapsed && hoveredTooltip && (
        <div
          role="tooltip"
          style={{ top: hoveredTooltip.top }}
          className="hidden md:flex pointer-events-none fixed left-[82px] -translate-y-1/2 z-50 px-3 py-1.5 rounded-lg bg-[#0B1914] text-slate-100 text-xs font-medium border border-emerald-900 shadow-xl whitespace-nowrap items-center gap-2"
        >
          <span>{hoveredTooltip.label}</span>
          {hoveredTooltip.badge && (
            <span className="text-[10px] font-mono text-violet-300 bg-[#7C3AED]/25 px-1.5 py-0.5 rounded">
              {hoveredTooltip.badge}
            </span>
          )}
        </div>
      )}

      {/* Mobile Slide-Out Drawer (< 768px) */}
      <div
        className={`fixed inset-0 z-50 md:hidden transition-opacity duration-200 motion-reduce:transition-none ${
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
