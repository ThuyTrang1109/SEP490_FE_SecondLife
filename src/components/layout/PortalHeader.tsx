import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  type LucideIcon,
} from 'lucide-react';
import logoImg from '../../assets/logo.png';
import { navigatePath } from '../../app/router/browser';
import { getRouteAccess, pathForTab, resolveAppRoute } from '../../app/router/paths';
import { getAccessToken } from '../../services/apiClient';
import type { Language, UserProfile, UserRole } from '../../types';
import { UserAvatar } from '../common/UserAvatar';
import { NotificationBell } from './NotificationBell';

export interface PortalSearchItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: string | number | null;
}

export interface PortalContextPill {
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'slate';
  pulse?: boolean;
  onClick?: () => void;
  title?: string;
}

export interface PortalDropdownAction {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  className?: string;
}

interface PortalHeaderProps {
  brandTitle?: string;
  brandSubtitle?: string;
  onLogoClick: () => void;
  isMobileSidebarOpen: boolean;
  onToggleMobileSidebar: () => void;
  searchItems: PortalSearchItem[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  searchPlaceholder?: string;
  contextPill?: PortalContextPill;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  lang: Language;
  currentUser: UserProfile | null | undefined;
  currentRole: UserRole;
  displayName: string;
  displayEmail: string;
  roleBadgeLabel: string;
  onLogout?: () => void;
  extraDropdownActions?: PortalDropdownAction[];
}

function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function formatClockLabel(now: Date, lang: Language): string {
  const time = now.toLocaleTimeString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const weekday = now.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    weekday: 'short',
  });
  const date = now.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
  });
  return `${time} • ${weekday}, ${date}`;
}

const PILL_TONE_CLASSES: Record<NonNullable<PortalContextPill['tone']>, { box: string; dot: string }> = {
  emerald: {
    box: 'text-emerald-300 bg-emerald-950/50 border-emerald-500/30',
    dot: 'bg-emerald-400',
  },
  amber: {
    box: 'text-amber-300 bg-amber-950/50 border-amber-500/30',
    dot: 'bg-amber-400',
  },
  rose: {
    box: 'text-rose-300 bg-rose-950/50 border-rose-500/30',
    dot: 'bg-rose-400',
  },
  slate: {
    box: 'text-slate-200 bg-white/10 border-white/20',
    dot: 'bg-slate-300',
  },
};

export const PortalHeader: React.FC<PortalHeaderProps> = ({
  brandTitle: _brandTitle,
  brandSubtitle: _brandSubtitle,
  onLogoClick,
  isMobileSidebarOpen,
  onToggleMobileSidebar,
  searchItems,
  activeTab,
  onTabChange,
  searchPlaceholder,
  contextPill,
  onRefresh,
  isRefreshing = false,
  lang,
  currentUser,
  currentRole,
  displayName,
  displayEmail,
  roleBadgeLabel,
  onLogout,
  extraDropdownActions = [],
}) => {
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [clockLabel, setClockLabel] = useState(() => formatClockLabel(new Date(), lang));

  const userDropdownRef = useRef<HTMLDivElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setClockLabel(formatClockLabel(new Date(), lang));
    const timer = setInterval(() => {
      setClockLabel(formatClockLabel(new Date(), lang));
    }, 30_000);
    return () => clearInterval(timer);
  }, [lang]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (userDropdownRef.current && !userDropdownRef.current.contains(target)) {
        setShowUserDropdown(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const filteredItems = useMemo(() => {
    const normalizedQuery = normalizeVietnamese(searchQuery);
    if (!normalizedQuery) return searchItems;
    return searchItems.filter((item) =>
      normalizeVietnamese(item.label).includes(normalizedQuery)
      || normalizeVietnamese(item.id).includes(normalizedQuery)
    );
  }, [searchItems, searchQuery]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchQuery, isSearchOpen]);

  const handleSelectItem = (tabId: string) => {
    onTabChange(tabId);
    setSearchQuery('');
    setIsSearchOpen(false);
    searchInputRef.current?.blur();
  };

  const handleNotificationClick = (actionUrl: string | null) => {
    const fallbackPath = pathForTab('notifications', currentRole);
    if (actionUrl && actionUrl.startsWith('/')) {
      const resolved = resolveAppRoute(actionUrl, currentRole);
      if (
        resolved.tab !== 'not-found'
        && getRouteAccess(resolved, currentUser ?? { role: currentRole }) === 'allowed'
      ) {
        navigatePath(resolved.url);
        return;
      }
    }
    navigatePath(fallbackPath);
  };

  const pillStyle = PILL_TONE_CLASSES[contextPill?.tone ?? 'emerald'];

  return (
    <header className="bg-[#24263e] text-white h-13 sm:h-14 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-4 border-b border-white/10 shrink-0 sticky top-0 z-40 shadow-sm w-full">
      {/* Left: Brand + Mobile Menu Trigger */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
        <div
          onClick={onLogoClick}
          className="flex items-center gap-2.5 font-black tracking-tight text-white cursor-pointer select-none pr-2.5 sm:pr-3.5 border-r border-white/15 group"
        >
          <div className="logo-badge bg-white p-1 rounded-lg shadow-xs border border-white/80 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <img
              src={logoImg}
              alt="SecondLife Logo"
              className="h-7 sm:h-8 w-auto object-contain"
            />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-black text-base sm:text-lg tracking-tight text-white group-hover:text-[#fce5da] transition leading-tight">
                Second<span className="text-[#c34c36]">Life</span>
              </span>
              <span className="bg-[#c34c36] text-white text-[9px] font-black px-1.5 py-0.2 rounded shadow-xs tracking-wider">
                VERIFIED
              </span>
            </div>
            <span className="hidden sm:block text-[10px] text-white/70 font-medium tracking-tight leading-tight truncate">
              {lang === 'vi' ? 'Sàn đồ cũ kiểm định & AI' : 'Certified Recommerce & AI'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMobileSidebar}
          className="p-1.5 rounded-lg text-white hover:bg-white/10 transition cursor-pointer md:hidden"
          aria-expanded={isMobileSidebarOpen}
          aria-label={lang === 'vi' ? 'Đóng / Mở menu' : 'Toggle menu'}
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Center: Command Quick Jump Search (non-duplicating utility) */}
      {searchItems.length > 0 && (
        <div className="hidden md:flex flex-1 justify-center px-2 min-w-0" ref={searchContainerRef}>
          <div className="relative w-full max-w-md lg:max-w-lg">
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all ${isSearchOpen
                ? 'bg-white/15 border-[#c34c36]/80 shadow-md ring-2 ring-[#c34c36]/30'
                : 'bg-white/8 border-white/12 hover:bg-white/12 hover:border-white/25'
                }`}
            >
              <Search className="w-3.5 h-3.5 text-white/60 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setIsSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightedIndex((prev) =>
                      filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightedIndex((prev) =>
                      filteredItems.length === 0 ? 0 : (prev - 1 + filteredItems.length) % filteredItems.length
                    );
                  } else if (e.key === 'Enter' && filteredItems[highlightedIndex]) {
                    e.preventDefault();
                    handleSelectItem(filteredItems[highlightedIndex].id);
                  } else if (e.key === 'Escape') {
                    setIsSearchOpen(false);
                    searchInputRef.current?.blur();
                  }
                }}
                placeholder={
                  searchPlaceholder ||
                  (lang === 'vi' ? 'Tìm nhanh chức năng / nhảy màn hình...' : 'Quick jump to section...')
                }
                className="w-full bg-transparent text-xs text-white placeholder-white/55 focus:outline-none font-medium"
                aria-label={lang === 'vi' ? 'Tìm nhanh chức năng' : 'Quick jump search'}
              />
              <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[10px] font-bold text-white/70 bg-white/10 rounded border border-white/15 shrink-0">
                Ctrl K
              </kbd>
            </div>

            {isSearchOpen && (
              <div className="absolute left-0 right-0 mt-2 bg-[#1c1e33]/98 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl overflow-hidden z-50 animate-in fade-in">
                <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between text-[10px] font-bold text-white/55 uppercase tracking-wider">
                  <span>{lang === 'vi' ? 'Đi nhanh tới màn hình' : 'Jump to view'}</span>
                  <span>{filteredItems.length} {lang === 'vi' ? 'mục' : 'items'}</span>
                </div>
                <div className="max-h-72 overflow-y-auto subtle-scrollbar py-1">
                  {filteredItems.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-white/55">
                      {lang === 'vi' ? 'Không tìm thấy mục phù hợp' : 'No matching section found'}
                    </div>
                  ) : (
                    filteredItems.map((item, idx) => {
                      const Icon = item.icon;
                      const isCurrent = item.id === activeTab;
                      const isHighlighted = idx === highlightedIndex;
                      const showBadge =
                        typeof item.badge === 'number' ? item.badge > 0 : Boolean(item.badge);

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => handleSelectItem(item.id)}
                          className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer ${isHighlighted ? 'bg-[#c34c36] text-white' : 'text-white/85 hover:bg-white/10'
                            }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0 font-bold truncate">
                            <Icon className="w-3.5 h-3.5 shrink-0 opacity-85" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {showBadge && (
                              <span
                                className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${isHighlighted ? 'bg-white/25 text-white' : 'bg-white/15 text-white'
                                  }`}
                              >
                                {item.badge}
                              </span>
                            )}
                            {isCurrent && (
                              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-white/15 text-white">
                                {lang === 'vi' ? 'Đang mở' : 'Active'}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Right: Operational Telemetry + Live Clock + Refresh + Notifications + Account */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {contextPill && (
          contextPill.onClick ? (
            <button
              type="button"
              onClick={contextPill.onClick}
              title={contextPill.title}
              className={`hidden lg:flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap transition hover:brightness-110 cursor-pointer ${pillStyle.box}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${pillStyle.dot} ${contextPill.pulse ? 'animate-pulse' : ''
                  }`}
              />
              <span>{contextPill.label}</span>
            </button>
          ) : (
            <div
              title={contextPill.title}
              className={`hidden lg:flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap ${pillStyle.box}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${pillStyle.dot} ${contextPill.pulse ? 'animate-pulse' : ''
                  }`}
              />
              <span>{contextPill.label}</span>
            </div>
          )
        )}

        <div
          className="hidden xl:flex items-center gap-1.5 text-[11px] font-semibold text-white/75 bg-white/5 px-2.5 py-1 rounded-full border border-white/10 whitespace-nowrap"
          title={lang === 'vi' ? 'Thời gian vận hành hệ thống' : 'System time'}
        >
          <Clock className="w-3 h-3 text-[#fce5da]" />
          <span className="tabular-nums">{clockLabel}</span>
        </div>

        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
            title={lang === 'vi' ? 'Làm mới dữ liệu' : 'Refresh data'}
            aria-label={lang === 'vi' ? 'Làm mới dữ liệu' : 'Refresh data'}
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        )}

        {currentUser && (
          <NotificationBell
            lang={lang}
            token={getAccessToken()}
            currentUser={currentUser}
            currentRole={currentRole}
            onNavigateToUrl={(actionUrl) => handleNotificationClick(actionUrl)}
            onViewAllNotifications={() => navigatePath(pathForTab('notifications', currentRole))}
          />
        )}

        <div className="relative pl-1 sm:pl-2 border-l border-white/15" ref={userDropdownRef}>
          <button
            type="button"
            onClick={() => setShowUserDropdown((prev) => !prev)}
            className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-white/10 transition cursor-pointer"
            title={lang === 'vi' ? 'Menu tài khoản' : 'Account menu'}
          >
            <UserAvatar
              src={currentUser?.avatar}
              name={displayName}
              className="w-7 h-7 rounded-full border border-white/25 shadow-xs"
            />
            <span className="text-xs font-black text-white hidden sm:inline max-w-[130px] truncate">
              {displayName}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-white/80 hidden sm:inline shrink-0" />
          </button>

          {showUserDropdown && (
            <div className="absolute right-0 mt-2 w-64 bg-white text-[#24263e] rounded-2xl shadow-2xl border border-gray-200 py-1.5 z-50 text-xs animate-in fade-in">
              <div className="px-3.5 py-2.5 border-b border-gray-100">
                <p className="font-black text-[#24263e] text-xs truncate">{displayName}</p>
                <p className="text-[11px] text-gray-500 font-medium truncate">{displayEmail}</p>
                <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-[#c34c36]/10 text-[#c34c36] font-extrabold text-[10px]">
                  {roleBadgeLabel}
                </span>
              </div>
              <div className="p-1 space-y-0.5">
                {extraDropdownActions.map((action) => {
                  const ActionIcon = action.icon;
                  return (
                    <button
                      key={action.label}
                      type="button"
                      onClick={() => {
                        setShowUserDropdown(false);
                        action.onClick();
                      }}
                      className={`w-full text-left px-3 py-2 hover:bg-slate-100 rounded-xl flex items-center gap-2 text-[#24263e] font-bold cursor-pointer transition ${action.className || ''
                        }`}
                    >
                      <ActionIcon className="w-3.5 h-3.5 text-[#c34c36] shrink-0" />
                      <span>{action.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setShowUserDropdown(false);
                    onLogout?.();
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-rose-50 rounded-xl text-rose-600 flex items-center gap-2 cursor-pointer font-bold transition"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'vi' ? 'Đăng xuất' : 'Log Out'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
