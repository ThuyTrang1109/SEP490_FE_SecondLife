import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  PolicyVersionAuditDto,
  PolicyVersionSummaryDto,
  policyService,
} from '../../../services/policyService';
import {
  AUDIT_ACTION_LABELS,
  formatAdminDateTime,
  getAuditActionBadgeClass,
  getPolicyTypeLabel,
} from './policyAdminHelpers';

interface PolicyAuditLogPanelProps {
  versions: PolicyVersionSummaryDto[];
  initialVersionId?: string;
}

export const PolicyAuditLogPanel: React.FC<PolicyAuditLogPanelProps> = ({
  versions,
  initialVersionId,
}) => {
  const [versionFilter, setVersionFilter] = useState<string>(initialVersionId || '');
  const [page, setPage] = useState<number>(0);
  const [audits, setAudits] = useState<PolicyVersionAuditDto[]>([]);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalElements, setTotalElements] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (initialVersionId !== undefined) {
      setVersionFilter(initialVersionId);
      setPage(0);
    }
  }, [initialVersionId]);

  const loadAudits = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await policyService.listAudits({
        versionId: versionFilter || undefined,
        page,
        size: 15,
      });
      setAudits(res.items || []);
      setTotalPages(Math.max(res.totalPages || 1, 1));
      setTotalElements(res.totalElements || 0);
    } catch (err: any) {
      setError(err?.message || 'Không thể tải nhật ký quản trị điều khoản.');
      setAudits([]);
    } finally {
      setLoading(false);
    }
  }, [versionFilter, page]);

  useEffect(() => {
    void loadAudits();
  }, [loadAudits]);

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="p-4 rounded-xl bg-[#faf8f5] border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <History className="w-4 h-4 text-[#c34c36]" />
          <label className="text-xs font-extrabold text-[#24263e]">Lọc theo phiên bản:</label>
          <select
            value={versionFilter}
            onChange={(e) => {
              setVersionFilter(e.target.value);
              setPage(0);
            }}
            className="flex-1 max-w-md px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#24263e]"
          >
            <option value="">Toàn bộ lịch sử quản trị điều khoản</option>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {getPolicyTypeLabel(v.policyType)} | v{v.version} ({v.status})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => void loadAudits()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#24263e] hover:bg-slate-100 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Audit Log Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                <th className="px-4 py-3 font-extrabold">Thời gian</th>
                <th className="px-4 py-3 font-extrabold">Hành động</th>
                <th className="px-4 py-3 font-extrabold">Tài liệu & Phiên bản</th>
                <th className="px-4 py-3 font-extrabold">Người thực hiện</th>
                <th className="px-4 py-3 font-extrabold">Lý do</th>
                <th className="px-4 py-3 font-extrabold text-right">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin text-[#c34c36] inline mr-2" />
                    Đang tải nhật ký quản trị...
                  </td>
                </tr>
              ) : audits.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500 font-semibold">
                    Chưa có bản ghi nhật ký quản trị nào.
                  </td>
                </tr>
              ) : (
                audits.map((a) => {
                  const isExpanded = expandedId === a.id;
                  const hasMeta = Boolean(a.oldMetadata || a.newMetadata);
                  return (
                    <React.Fragment key={a.id}>
                      <tr className="hover:bg-[#faf8f5]/70">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-700 font-medium">
                          {formatAdminDateTime(a.createdAt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold ${getAuditActionBadgeClass(
                              a.action
                            )}`}
                          >
                            {AUDIT_ACTION_LABELS[a.action] || a.action}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#24263e]">{getPolicyTypeLabel(a.policyType)}</div>
                          <div className="text-[11px] text-slate-500 font-mono">v{a.version}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#24263e]">
                            {a.actorName || (a.action === 'AUTO_PUBLISH' ? 'Hệ thống tự động' : 'System Admin')}
                          </div>
                          {a.actorEmail && <div className="text-[11px] text-slate-500">{a.actorEmail}</div>}
                        </td>
                        <td className="px-4 py-3 text-slate-700 max-w-xs break-words">
                          {a.reason || <span className="text-slate-400 italic">Không có ghi chú</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {hasMeta ? (
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : a.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-[#24263e] hover:bg-slate-100 cursor-pointer"
                            >
                              <span>Chi tiết</span>
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          ) : (
                            <span className="text-slate-400">---</span>
                          )}
                        </td>
                      </tr>
                      {isExpanded && hasMeta && (
                        <tr className="bg-[#faf8f5]">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                              <div className="p-3 rounded-lg bg-white border border-slate-200">
                                <div className="font-sans font-extrabold text-slate-600 mb-1">
                                  Trước thay đổi (oldMetadata)
                                </div>
                                <pre className="whitespace-pre-wrap break-all text-slate-700">
                                  {a.oldMetadata || '(trống)'}
                                </pre>
                              </div>
                              <div className="p-3 rounded-lg bg-white border border-slate-200">
                                <div className="font-sans font-extrabold text-slate-600 mb-1">
                                  Sau thay đổi (newMetadata)
                                </div>
                                <pre className="whitespace-pre-wrap break-all text-slate-700">
                                  {a.newMetadata || '(trống)'}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 bg-[#faf8f5] border-t border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-600 font-semibold">
            Tổng {totalElements.toLocaleString('vi-VN')} bản ghi nhật ký bất biến
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 0 || loading}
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
              disabled={page + 1 >= totalPages || loading}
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
