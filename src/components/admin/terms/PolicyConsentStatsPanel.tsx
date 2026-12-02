import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import {
  PolicyConsentStatsDto,
  PolicyUserAcceptanceItemDto,
  PolicyUserAcceptanceStatus,
  PolicyVersionSummaryDto,
  policyService,
} from '../../../services/policyService';
import {
  formatAdminDateTime,
  getPolicyAudienceLabel,
  getPolicyStatusLabel,
  getPolicyTypeLabel,
} from './policyAdminHelpers';
import { formatRoleLabel } from '../../../utils/enumLabels';

interface PolicyConsentStatsPanelProps {
  versions: PolicyVersionSummaryDto[];
  initialVersionId?: string;
}

const ROLE_OPTIONS = [
  { value: 'ALL', label: 'Tất cả vai trò' },
  { value: 'BUYER', label: 'Người mua (BUYER)' },
  { value: 'SELLER', label: 'Người bán (SELLER)' },
  { value: 'INSPECTOR', label: 'Kiểm định viên (INSPECTOR)' },
  { value: 'INSPECTION_CENTER', label: 'Trung tâm kiểm định' },
  { value: 'STAFF', label: 'Nhân viên (STAFF)' },
];

export const PolicyConsentStatsPanel: React.FC<PolicyConsentStatsPanelProps> = ({
  versions,
  initialVersionId,
}) => {
  const publishedVersions = useMemo(
    () => versions.filter((v) => v.status !== 'DRAFT' && v.status !== 'SCHEDULED'),
    [versions]
  );

  const [selectedVersionId, setSelectedVersionId] = useState<string>(initialVersionId || '');
  const [stats, setStats] = useState<PolicyConsentStatsDto | null>(null);
  const [loadingStats, setLoadingStats] = useState<boolean>(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  // User acceptances table
  const [statusFilter, setStatusFilter] = useState<'ALL' | PolicyUserAcceptanceStatus>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(0);
  const [items, setItems] = useState<PolicyUserAcceptanceItemDto[]>([]);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalElements, setTotalElements] = useState<number>(0);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (initialVersionId) {
      setSelectedVersionId(initialVersionId);
      setPage(0);
    }
  }, [initialVersionId]);

  useEffect(() => {
    if (!selectedVersionId && publishedVersions.length > 0) {
      const activeFirst = publishedVersions.find((v) => v.status === 'ACTIVE') || publishedVersions[0];
      setSelectedVersionId(activeFirst.id);
    }
  }, [publishedVersions, selectedVersionId]);

  const loadStats = useCallback(async (versionId: string) => {
    if (!versionId) return;
    setLoadingStats(true);
    setStatsError(null);
    try {
      const data = await policyService.getConsentStats(versionId);
      setStats(data);
    } catch (err: any) {
      setStatsError(err?.message || 'Không thể tải thống kê chấp thuận điều khoản.');
      setStats(null);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadAcceptances = useCallback(
    async (versionId: string, targetPage: number) => {
      if (!versionId) return;
      setLoadingList(true);
      try {
        const res = await policyService.getUserAcceptances(versionId, {
          status: statusFilter,
          role: roleFilter,
          search: appliedSearch,
          page: targetPage,
          size: 15,
        });
        setItems(res.items || []);
        setTotalPages(Math.max(res.totalPages || 1, 1));
        setTotalElements(res.totalElements || 0);
      } catch {
        setItems([]);
      } finally {
        setLoadingList(false);
      }
    },
    [statusFilter, roleFilter, appliedSearch]
  );

  useEffect(() => {
    if (selectedVersionId) {
      void loadStats(selectedVersionId);
    }
  }, [selectedVersionId, loadStats]);

  useEffect(() => {
    if (selectedVersionId) {
      void loadAcceptances(selectedVersionId, page);
    }
  }, [selectedVersionId, page, loadAcceptances]);

  const handleCopyUserId = async (userId: string) => {
    try {
      await navigator.clipboard.writeText(userId);
      setCopiedId(userId);
      setTimeout(() => setCopiedId((prev) => (prev === userId ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const roleBreakdownEntries = useMemo(() => {
    if (!stats?.byRole) return [];
    if (Array.isArray(stats.byRole)) {
      return stats.byRole.map((entry) => ({
        role: entry.role || 'UNKNOWN',
        accepted: entry.accepted ?? 0,
        pending: entry.pending ?? 0,
        total: entry.totalUsers ?? entry.total ?? entry.eligible ?? (entry.accepted ?? 0) + (entry.pending ?? 0),
      }));
    }
    return Object.entries(stats.byRole).map(([role, val]) => {
      if (typeof val === 'number') {
        return { role, accepted: val, pending: 0, total: val };
      }
      return {
        role,
        accepted: val?.accepted ?? 0,
        pending: val?.pending ?? 0,
        total: val?.totalUsers ?? val?.total ?? val?.eligible ?? (val?.accepted ?? 0) + (val?.pending ?? 0),
      };
    });
  }, [stats]);

  const platformEntries = useMemo(() => {
    const map = stats?.bySource || stats?.byPlatform || {};
    return Object.entries(map);
  }, [stats]);

  const completionPct = Math.min(100, Math.max(0, Number(stats?.completionRatePercent || 0)));

  return (
    <div className="space-y-5">
      {/* Version selector bar */}
      <div className="p-4 rounded-xl bg-[#faf8f5] border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <label className="text-xs font-extrabold text-[#24263e] whitespace-nowrap">
            Phiên bản thống kê:
          </label>
          <select
            value={selectedVersionId}
            onChange={(e) => {
              setSelectedVersionId(e.target.value);
              setPage(0);
            }}
            className="flex-1 max-w-xl px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#24263e]"
          >
            {publishedVersions.length === 0 && (
              <option value="">-- Chưa có phiên bản đã xuất bản --</option>
            )}
            {publishedVersions.map((v) => (
              <option key={v.id} value={v.id}>
                {getPolicyTypeLabel(v.policyType)} | v{v.version} ({getPolicyStatusLabel(v.status)}) -{' '}
                {getPolicyAudienceLabel(v.audience)}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            if (selectedVersionId) {
              void loadStats(selectedVersionId);
              void loadAcceptances(selectedVersionId, page);
            }
          }}
          disabled={!selectedVersionId || loadingStats}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#24263e] hover:bg-slate-100 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {statsError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{statsError}</span>
        </div>
      )}

      {/* KPI Summary Cards */}
      {loadingStats && !stats ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#c34c36]" />
          <span>Đang tổng hợp thống kê chấp thuận...</span>
        </div>
      ) : stats ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-xl bg-white border border-slate-200">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Tổng thuộc phạm vi</div>
              <div className="text-2xl font-black text-[#24263e] mt-1">
                {stats.totalEligibleUsers.toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="text-[11px] font-bold text-emerald-700 uppercase">Đã đồng ý</div>
              <div className="text-2xl font-black text-emerald-800 mt-1">
                {stats.acceptedCount.toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200">
              <div className="text-[11px] font-bold text-amber-700 uppercase">Chưa đồng ý</div>
              <div className="text-2xl font-black text-amber-800 mt-1">
                {stats.pendingCount.toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200">
              <div className="text-[11px] font-bold text-rose-700 uppercase">Cần đồng ý lại</div>
              <div className="text-2xl font-black text-rose-800 mt-1">
                {stats.reacceptanceRequiredCount.toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Tỷ lệ hoàn tất</span>
                <span className="text-[#c34c36] font-black">{completionPct.toFixed(1)}%</span>
              </div>
              <div className="mt-3 h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#c34c36] transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Breakdown by Role & Platform */}
          {(roleBreakdownEntries.length > 0 || platformEntries.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {roleBreakdownEntries.length > 0 && (
                <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2.5">
                  <div className="text-xs font-black text-[#24263e] uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#c34c36]" />
                    <span>Phân bổ theo Vai trò</span>
                  </div>
                  <div className="space-y-2">
                    {roleBreakdownEntries.map((entry) => {
                      const pct = entry.total > 0 ? Math.round((entry.accepted / entry.total) * 100) : 0;
                      return (
                        <div key={entry.role} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#24263e]">{formatRoleLabel(entry.role)}</span>
                            <span className="text-slate-600 font-semibold">
                              {entry.accepted}/{entry.total} đã đồng ý ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#24263e]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {platformEntries.length > 0 && (
                <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2.5">
                  <div className="text-xs font-black text-[#24263e] uppercase tracking-wider">
                    Phân bổ theo Nền tảng / Nguồn xác nhận
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {platformEntries.map(([source, count]) => (
                      <div
                        key={source}
                        className="p-3 rounded-lg bg-[#faf8f5] border border-slate-200 text-center"
                      >
                        <div className="text-[11px] font-extrabold text-slate-600">{source}</div>
                        <div className="text-lg font-black text-[#24263e] mt-0.5">
                          {Number(count || 0).toLocaleString('vi-VN')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : null}

      {/* User Acceptance Filter & Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-4 bg-[#faf8f5] border-b border-slate-200 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setAppliedSearch(searchInput.trim());
                  setPage(0);
                }
              }}
              placeholder="Tìm theo tên hoặc email người dùng..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-[#24263e]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | PolicyUserAcceptanceStatus);
              setPage(0);
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#24263e]"
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="ACCEPTED">Đã đồng ý</option>
            <option value="PENDING">Chưa đồng ý</option>
            <option value="REACCEPTANCE_REQUIRED">Cần đồng ý lại</option>
          </select>

          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#24263e]"
          >
            {ROLE_OPTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setAppliedSearch(searchInput.trim());
              setPage(0);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-[#24263e] text-white text-xs font-bold hover:bg-[#35385a] transition cursor-pointer"
          >
            Tìm kiếm
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                <th className="px-4 py-3 font-extrabold">User ID</th>
                <th className="px-4 py-3 font-extrabold">Người dùng</th>
                <th className="px-4 py-3 font-extrabold">Vai trò</th>
                <th className="px-4 py-3 font-extrabold">Phiên bản</th>
                <th className="px-4 py-3 font-extrabold">Trạng thái</th>
                <th className="px-4 py-3 font-extrabold">Thời điểm đồng ý</th>
                <th className="px-4 py-3 font-extrabold">Nền tảng / Nguồn</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingList ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin text-[#c34c36] inline mr-2" />
                    Đang tải danh sách người dùng...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500 font-semibold">
                    Không có bản ghi phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                items.map((u) => (
                  <tr key={u.userId} className="hover:bg-[#faf8f5]/70">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      <div className="inline-flex items-center gap-1.5">
                        <span title={u.userId}>{u.userId.slice(0, 8)}...</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyUserId(u.userId)}
                          title="Sao chép User ID đầy đủ"
                          className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-[#24263e] cursor-pointer"
                        >
                          {copiedId === u.userId ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#24263e]">
                        {u.displayName || u.fullName || 'Người dùng'}
                      </div>
                      {u.email && <div className="text-[11px] text-slate-500">{u.email}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(u.roles || []).map((r) => (
                          <span
                            key={r}
                            className="px-2 py-0.5 rounded bg-slate-100 text-[#24263e] text-[10px] font-extrabold"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-bold text-[#24263e]">
                      {u.acceptedVersion || u.version ? `v${u.acceptedVersion || u.version}` : '---'}
                    </td>
                    <td className="px-4 py-3">
                      {u.status === 'ACCEPTED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Đã đồng ý</span>
                        </span>
                      )}
                      {u.status === 'PENDING' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold">
                          <Clock className="w-3 h-3" />
                          <span>Chưa đồng ý</span>
                        </span>
                      )}
                      {u.status === 'REACCEPTANCE_REQUIRED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-extrabold">
                          <RotateCcw className="w-3 h-3" />
                          <span>Cần đồng ý lại</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {formatAdminDateTime(u.acceptedAt || u.lastConfirmedAt)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-semibold">
                      {u.source || u.platform || '---'}
                      {u.context ? <span className="text-[11px] text-slate-400 block">{u.context}</span> : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 bg-[#faf8f5] border-t border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-600 font-semibold">
            Tổng {totalElements.toLocaleString('vi-VN')} tài khoản
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 0 || loadingList}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="p-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-[#24263e]">
              Trang {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loadingList}
              onClick={() => setPage((p) => p + 1)}
              className="p-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
