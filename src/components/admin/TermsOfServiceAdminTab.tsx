import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Edit3,
  Eye,
  FileText,
  GitCompare,
  History,
  Loader2,
  Monitor,
  PenLine,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {
  CreatePolicyDraftPayload,
  PolicyAudience,
  PolicyType,
  PolicyVersionDto,
  PolicyVersionStatus,
  PolicyVersionSummaryDto,
  UpdatePolicyDraftPayload,
  canManagePolicies,
  policyService,
} from '../../services/policyService';
import { PolicyDocumentView } from '../policy/PolicyDocumentView';
import {
  ALL_POLICY_AUDIENCES,
  ALL_POLICY_STATUSES,
  ALL_POLICY_TYPES,
  STATUS_BADGE_CLASSES,
  formatAdminDateTime,
  fromDatetimeLocalToIso,
  getPolicyAudienceLabel,
  getPolicyStatusLabel,
  getPolicyTypeLabel,
  toDatetimeLocalValue,
} from './terms/policyAdminHelpers';
import { PolicyDraftEditor, PolicyDraftEditorInitial } from './terms/PolicyDraftEditor';
import { PolicyComparePanel } from './terms/PolicyComparePanel';
import { PolicyConsentStatsPanel } from './terms/PolicyConsentStatsPanel';
import { PolicyAuditLogPanel } from './terms/PolicyAuditLogPanel';

interface TermsOfServiceAdminTabProps {
  currentUser?: any;
  onNotice?: (message: string) => void;
}

type SubTabKey = 'versions' | 'editor' | 'compare' | 'consent' | 'audits';

export const TermsOfServiceAdminTab: React.FC<TermsOfServiceAdminTabProps> = ({
  currentUser,
  onNotice,
}) => {
  const hasPermission = useMemo(() => canManagePolicies(currentUser), [currentUser]);

  const [subTab, setSubTab] = useState<SubTabKey>('versions');

  // List & filter state
  const [versions, setVersions] = useState<PolicyVersionSummaryDto[]>([]);
  const [allVersionsCatalog, setAllVersionsCatalog] = useState<PolicyVersionSummaryDto[]>([]);
  const [page, setPage] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalElements, setTotalElements] = useState<number>(0);
  const [typeFilter, setTypeFilter] = useState<PolicyType | ''>('');
  const [audienceFilter, setAudienceFilter] = useState<PolicyAudience | ''>('');
  const [statusFilter, setStatusFilter] = useState<PolicyVersionStatus | ''>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Editor state
  const [editorInitial, setEditorInitial] = useState<PolicyDraftEditorInitial>({
    mode: 'create',
    sourceVersion: null,
  });
  const [savingDraft, setSavingDraft] = useState<boolean>(false);

  // Cross-tab pre-selections
  const [comparePreselect, setComparePreselect] = useState<{ fromId?: string; toId?: string }>({});
  const [consentVersionId, setConsentVersionId] = useState<string | undefined>(undefined);
  const [auditVersionId, setAuditVersionId] = useState<string | undefined>(undefined);

  // Action Modals
  const [previewDoc, setPreviewDoc] = useState<PolicyVersionDto | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [previewDevice, setPreviewDevice] = useState<'web' | 'mobile'>('web');

  const [publishTarget, setPublishTarget] = useState<PolicyVersionSummaryDto | null>(null);
  const [publishEffectiveLocal, setPublishEffectiveLocal] = useState<string>('');
  const [publishReason, setPublishReason] = useState<string>('');
  const [publishLegalConfirmed, setPublishLegalConfirmed] = useState<boolean>(false);

  const [scheduleTarget, setScheduleTarget] = useState<PolicyVersionSummaryDto | null>(null);
  const [scheduleEffectiveLocal, setScheduleEffectiveLocal] = useState<string>('');
  const [scheduleReason, setScheduleReason] = useState<string>('');

  const [cancelScheduleTarget, setCancelScheduleTarget] = useState<PolicyVersionSummaryDto | null>(null);
  const [cancelScheduleReason, setCancelScheduleReason] = useState<string>('');

  const [archiveTarget, setArchiveTarget] = useState<PolicyVersionSummaryDto | null>(null);
  const [archiveReason, setArchiveReason] = useState<string>('');
  const [archiveConfirmed, setArchiveConfirmed] = useState<boolean>(false);

  const [deleteTarget, setDeleteTarget] = useState<PolicyVersionSummaryDto | null>(null);

  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setErrorMsg(null);
    onNotice?.(msg);
  };

  const loadCatalogForSelectors = useCallback(async () => {
    if (!hasPermission) return;
    try {
      const res = await policyService.listAdminVersions({ page: 0, size: 100 });
      setAllVersionsCatalog(res.items || []);
    } catch {
      // ignore secondary catalog refresh failure
    }
  }, [hasPermission]);

  const loadVersions = useCallback(async () => {
    if (!hasPermission) return;
    setLoadingList(true);
    setErrorMsg(null);
    try {
      const res = await policyService.listAdminVersions({
        type: typeFilter,
        audience: audienceFilter,
        status: statusFilter,
        search: appliedSearch,
        page,
        size: 15,
      });
      setVersions(res.items || []);
      setTotalPages(Math.max(res.totalPages || 1, 1));
      setTotalElements(res.totalElements || 0);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải danh sách phiên bản điều khoản.');
      setVersions([]);
    } finally {
      setLoadingList(false);
    }
  }, [hasPermission, typeFilter, audienceFilter, statusFilter, appliedSearch, page]);

  useEffect(() => {
    void loadVersions();
  }, [loadVersions]);

  useEffect(() => {
    void loadCatalogForSelectors();
  }, [loadCatalogForSelectors]);

  const refreshAll = async () => {
    await Promise.all([loadVersions(), loadCatalogForSelectors()]);
  };

  // Summary metrics derived from full catalog (up to 100)
  const summaryStats = useMemo(() => {
    const source = allVersionsCatalog.length > 0 ? allVersionsCatalog : versions;
    return {
      activeCount: source.filter((v) => v.status === 'ACTIVE').length,
      draftCount: source.filter((v) => v.status === 'DRAFT').length,
      scheduledCount: source.filter((v) => v.status === 'SCHEDULED').length,
      totalCount: Math.max(allVersionsCatalog.length, totalElements),
    };
  }, [allVersionsCatalog, versions, totalElements]);

  // Row Actions
  const handleOpenPreview = async (item: PolicyVersionSummaryDto) => {
    setPreviewLoading(true);
    setPreviewDevice('web');
    setPreviewDoc(null);
    try {
      const detail = await policyService.getAdminVersion(item.id);
      setPreviewDoc(detail);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải chi tiết tài liệu để xem trước.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleOpenCreateNew = () => {
    setEditorInitial({ mode: 'create', sourceVersion: null });
    setSubTab('editor');
  };

  const handleOpenEditDraft = async (item: PolicyVersionSummaryDto) => {
    setLoadingList(true);
    try {
      const detail = await policyService.getAdminVersion(item.id);
      setEditorInitial({ mode: 'edit', sourceVersion: detail });
      setSubTab('editor');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể mở bản nháp để chỉnh sửa.');
    } finally {
      setLoadingList(false);
    }
  };

  const handleOpenCloneToDraft = async (item: PolicyVersionSummaryDto) => {
    setLoadingList(true);
    try {
      const detail = await policyService.getAdminVersion(item.id);
      setEditorInitial({ mode: 'clone', sourceVersion: detail });
      setSubTab('editor');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể sao chép phiên bản này thành bản nháp.');
    } finally {
      setLoadingList(false);
    }
  };

  const handleSaveDraft = async (
    mode: 'create' | 'edit' | 'clone',
    draftId: string | null,
    payload: CreatePolicyDraftPayload | UpdatePolicyDraftPayload
  ): Promise<PolicyVersionDto | null> => {
    setSavingDraft(true);
    setErrorMsg(null);
    try {
      const saved =
        mode === 'edit' && draftId
          ? await policyService.updateDraft(draftId, payload as UpdatePolicyDraftPayload)
          : await policyService.createDraft(payload as CreatePolicyDraftPayload);
      notifySuccess(
        mode === 'edit' && draftId
          ? `Đã cập nhật bản nháp v${saved.version} thành công.`
          : `Đã tạo bản nháp mới v${saved.version} thành công.`
      );
      await refreshAll();
      return saved;
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể lưu bản nháp. Vui lòng kiểm tra lại dữ liệu.');
      return null;
    } finally {
      setSavingDraft(false);
    }
  };

  const openPublishModal = (item: PolicyVersionSummaryDto) => {
    setPublishTarget(item);
    setPublishEffectiveLocal(toDatetimeLocalValue(item.effectiveAt));
    setPublishReason('');
    setPublishLegalConfirmed(false);
    setModalError(null);
  };

  const confirmPublish = async () => {
    if (!publishTarget) return;
    if (!publishLegalConfirmed) {
      setModalError('Vui lòng xác nhận tài liệu đã được rà soát pháp lý trước khi xuất bản.');
      return;
    }
    setActionLoading(true);
    setModalError(null);
    try {
      const published = await policyService.publishVersion(publishTarget.id, {
        effectiveAt: fromDatetimeLocalToIso(publishEffectiveLocal),
        reason: publishReason.trim() || null,
      });
      setPublishTarget(null);
      setSubTab('versions');
      notifySuccess(
        `Đã xuất bản chính thức ${getPolicyTypeLabel(published.policyType)} phiên bản v${published.version}.`
      );
      await refreshAll();
    } catch (err: any) {
      setModalError(err?.message || 'Không thể xuất bản phiên bản này.');
    } finally {
      setActionLoading(false);
    }
  };

  const openScheduleModal = (item: PolicyVersionSummaryDto) => {
    setScheduleTarget(item);
    const defaultFuture = new Date(Date.now() + 2 * 3600 * 1000);
    setScheduleEffectiveLocal(
      item.effectiveAt && new Date(item.effectiveAt).getTime() > Date.now()
        ? toDatetimeLocalValue(item.effectiveAt)
        : toDatetimeLocalValue(defaultFuture.toISOString())
    );
    setScheduleReason('');
    setModalError(null);
  };

  const confirmSchedule = async () => {
    if (!scheduleTarget) return;
    const effectiveIso = fromDatetimeLocalToIso(scheduleEffectiveLocal);
    if (!effectiveIso || new Date(effectiveIso).getTime() <= Date.now()) {
      setModalError('Thời điểm có hiệu lực theo lịch phải lớn hơn thời gian hiện tại.');
      return;
    }
    setActionLoading(true);
    setModalError(null);
    try {
      const scheduled = await policyService.scheduleVersion(scheduleTarget.id, {
        effectiveAt: effectiveIso,
        reason: scheduleReason.trim() || null,
      });
      setScheduleTarget(null);
      setSubTab('versions');
      notifySuccess(
        `Đã đặt lịch xuất bản ${getPolicyTypeLabel(scheduled.policyType)} v${scheduled.version} lúc ${formatAdminDateTime(
          scheduled.effectiveAt
        )}.`
      );
      await refreshAll();
    } catch (err: any) {
      setModalError(err?.message || 'Không thể đặt lịch xuất bản phiên bản này.');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmCancelSchedule = async () => {
    if (!cancelScheduleTarget) return;
    setActionLoading(true);
    setModalError(null);
    try {
      const reverted = await policyService.cancelSchedule(
        cancelScheduleTarget.id,
        cancelScheduleReason.trim() || undefined
      );
      setCancelScheduleTarget(null);
      notifySuccess(`Đã hủy lịch xuất bản và chuyển phiên bản v${reverted.version} về Bản nháp (DRAFT).`);
      await refreshAll();
    } catch (err: any) {
      setModalError(err?.message || 'Không thể hủy lịch xuất bản.');
    } finally {
      setActionLoading(false);
    }
  };

  const openArchiveModal = (item: PolicyVersionSummaryDto) => {
    setArchiveTarget(item);
    setArchiveReason('');
    setArchiveConfirmed(false);
    setModalError(null);
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    if (!archiveConfirmed) {
      setModalError('Vui lòng đánh dấu xác nhận hành động lưu trữ phiên bản này.');
      return;
    }
    setActionLoading(true);
    setModalError(null);
    try {
      const archived = await policyService.archiveVersion(
        archiveTarget.id,
        archiveReason.trim() || undefined
      );
      setArchiveTarget(null);
      notifySuccess(`Đã lưu trữ phiên bản v${archived.version}. Dữ liệu lịch sử đồng ý vẫn được bảo toàn.`);
      await refreshAll();
    } catch (err: any) {
      setModalError(err?.message || 'Không thể lưu trữ phiên bản này.');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmDeleteDraft = async () => {
    if (!deleteTarget) return;
    setActionLoading(true);
    setModalError(null);
    try {
      await policyService.deleteDraft(deleteTarget.id);
      const removedVersion = deleteTarget.version;
      setDeleteTarget(null);
      notifySuccess(`Đã xóa bản nháp v${removedVersion} thành công.`);
      await refreshAll();
    } catch (err: any) {
      setModalError(err?.message || 'Không thể xóa bản nháp này.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleJumpToCompare = (item: PolicyVersionSummaryDto) => {
    const sameTypeOthers = allVersionsCatalog.filter(
      (v) => v.policyType === item.policyType && v.id !== item.id
    );
    setComparePreselect({
      fromId: sameTypeOthers[0]?.id || '',
      toId: item.id,
    });
    setSubTab('compare');
  };

  const handleJumpToConsent = (item: PolicyVersionSummaryDto) => {
    setConsentVersionId(item.id);
    setSubTab('consent');
  };

  if (!hasPermission) {
    return (
      <div className="p-8 rounded-2xl bg-rose-50 border border-rose-200 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h3 className="text-base font-black text-rose-950">
          Không có quyền truy cập Quản trị Điều khoản & Chính sách
        </h3>
        <p className="text-xs text-rose-800 max-w-lg mx-auto leading-relaxed">
          Khu vực này được bảo vệ 2 lớp và chỉ dành cho Quản trị viên Hệ thống (ADMIN) sở hữu quyền{' '}
          <code className="px-1.5 py-0.5 rounded bg-rose-100 font-mono font-bold">ADMIN_CONFIG_MANAGE</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#24263e] text-white flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5 text-[#fce5da]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-black text-[#24263e] tracking-tight">
              Điều khoản sử dụng & Chính sách
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Quản lý phiên bản, lịch công bố và giám sát chấp thuận đồng bộ cho Web & Mobile.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loadingList}
            title="Làm mới dữ liệu"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:text-[#24263e] hover:bg-slate-50 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Làm mới</span>
          </button>
          <button
            type="button"
            onClick={handleOpenCreateNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a93f2b] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo phiên bản mới</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Banners */}
      {successMsg && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 hover:text-rose-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Clean Underline Sub-Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto">
        {(
          [
            { id: 'versions', label: 'Phiên bản', count: summaryStats.totalCount, icon: FileText },
            { id: 'editor', label: 'Soạn thảo', icon: PenLine },
            { id: 'compare', label: 'So sánh', icon: GitCompare },
            { id: 'consent', label: 'Chấp thuận', icon: BarChart3 },
            { id: 'audits', label: 'Nhật ký', icon: History },
          ] as {
            id: SubTabKey;
            label: string;
            count?: number;
            icon: React.ComponentType<{ className?: string }>;
          }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`relative inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'text-[#c34c36]'
                  : 'text-slate-500 hover:text-[#24263e]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                    active ? 'bg-[#c34c36]/10 text-[#c34c36]' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
              {active && (
                <span className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full bg-[#c34c36]" />
              )}
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* SUB-VIEW 1: DANH SÁCH PHIÊN BẢN                                   */}
      {/* ================================================================= */}
      {subTab === 'versions' && (
        <div className="space-y-4">
          {/* Compact Clickable KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                {
                  key: 'ACTIVE' as PolicyVersionStatus,
                  label: 'Đang hiệu lực',
                  value: summaryStats.activeCount,
                  dot: 'bg-emerald-500',
                  ring: statusFilter === 'ACTIVE' ? 'ring-2 ring-emerald-500/40 border-emerald-300' : 'border-slate-200 hover:border-slate-300',
                },
                {
                  key: 'DRAFT' as PolicyVersionStatus,
                  label: 'Bản nháp',
                  value: summaryStats.draftCount,
                  dot: 'bg-slate-400',
                  ring: statusFilter === 'DRAFT' ? 'ring-2 ring-slate-400/40 border-slate-400' : 'border-slate-200 hover:border-slate-300',
                },
                {
                  key: 'SCHEDULED' as PolicyVersionStatus,
                  label: 'Đã lên lịch',
                  value: summaryStats.scheduledCount,
                  dot: 'bg-amber-500',
                  ring: statusFilter === 'SCHEDULED' ? 'ring-2 ring-amber-500/40 border-amber-300' : 'border-slate-200 hover:border-slate-300',
                },
                {
                  key: '' as const,
                  label: 'Tất cả phiên bản',
                  value: summaryStats.totalCount,
                  dot: 'bg-[#24263e]',
                  ring: statusFilter === '' ? 'ring-2 ring-[#24263e]/20 border-[#24263e]/40' : 'border-slate-200 hover:border-slate-300',
                },
              ]
            ).map((card) => (
              <button
                key={card.label}
                type="button"
                onClick={() => {
                  setStatusFilter(card.key);
                  setPage(0);
                }}
                className={`text-left px-4 py-3 rounded-xl bg-white border transition cursor-pointer flex items-center justify-between ${card.ring}`}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                    <span className={`w-2 h-2 rounded-full ${card.dot}`} />
                    <span>{card.label}</span>
                  </div>
                  <div className="text-xl font-black text-[#24263e] mt-1">{card.value}</div>
                </div>
              </button>
            ))}
          </div>

          {/* Slim Search & Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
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
                placeholder="Tìm tiêu đề hoặc số phiên bản (Enter)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-[#24263e] focus:outline-none focus:border-[#24263e]"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as PolicyType | '');
                setPage(0);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e]"
            >
              <option value="">Tất cả loại tài liệu</option>
              {ALL_POLICY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {getPolicyTypeLabel(t)}
                </option>
              ))}
            </select>

            <select
              value={audienceFilter}
              onChange={(e) => {
                setAudienceFilter(e.target.value as PolicyAudience | '');
                setPage(0);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e]"
            >
              <option value="">Tất cả đối tượng</option>
              {ALL_POLICY_AUDIENCES.map((a) => (
                <option key={a} value={a}>
                  {getPolicyAudienceLabel(a)}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as PolicyVersionStatus | '');
                setPage(0);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e]"
            >
              <option value="">Tất cả trạng thái</option>
              {ALL_POLICY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {getPolicyStatusLabel(s)}
                </option>
              ))}
            </select>

            {(typeFilter || audienceFilter || statusFilter || appliedSearch) && (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('');
                  setAudienceFilter('');
                  setStatusFilter('');
                  setSearchInput('');
                  setAppliedSearch('');
                  setPage(0);
                }}
                className="px-3 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-[#c34c36] cursor-pointer"
              >
                Xóa lọc
              </button>
            )}
          </div>

          {/* Clean Card-Row Versions List */}
          <div className="space-y-2.5">
            {loadingList ? (
              <div className="py-16 rounded-2xl border border-slate-200 bg-white text-center text-xs text-slate-500 font-semibold">
                <Loader2 className="w-5 h-5 animate-spin text-[#c34c36] inline mr-2" />
                Đang tải danh sách phiên bản điều khoản...
              </div>
            ) : versions.length === 0 ? (
              <div className="py-16 rounded-2xl border border-dashed border-slate-300 bg-[#faf8f5]/60 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-bold text-[#24263e]">Chưa có phiên bản phù hợp</div>
                <p className="text-xs text-slate-500">Thử đổi bộ lọc hoặc tạo một phiên bản bản nháp mới.</p>
              </div>
            ) : (
              versions.map((v) => (
                <div
                  key={v.id}
                  className={`p-4 rounded-2xl bg-white border transition flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    v.status === 'ACTIVE'
                      ? 'border-emerald-200/90 shadow-2xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* Left: Document Info */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                          STATUS_BADGE_CLASSES[v.status] || 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {getPolicyStatusLabel(v.status)}
                      </span>
                      <span className="font-mono text-xs font-black text-[#24263e] bg-slate-100 px-2 py-0.5 rounded-md">
                        v{v.version}
                      </span>
                      <span className="text-[11px] font-bold text-[#c34c36]">
                        {getPolicyTypeLabel(v.policyType)}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] font-semibold text-slate-600">
                        {getPolicyAudienceLabel(v.audience)} ({(v.language || 'vi').toUpperCase()})
                      </span>
                      {(v.mandatoryAcceptance ?? true) && (
                        <span className="text-[10.5px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md">
                          {v.requiresReacceptance ? 'Bắt buộc đồng ý lại' : 'Bắt buộc đồng ý'}
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-extrabold text-[#24263e] leading-snug">
                      {v.title}
                    </div>

                    {v.changeSummary && (
                      <p className="text-xs text-slate-500 line-clamp-1">{v.changeSummary}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5">
                      <span>
                        Hiệu lực:{' '}
                        <strong className="text-slate-700 font-semibold">
                          {formatAdminDateTime(v.effectiveAt)}
                        </strong>
                      </span>
                      <span>
                        Cập nhật:{' '}
                        <strong className="text-slate-700 font-semibold">
                          {formatAdminDateTime(v.publishedAt || v.updatedAt || v.createdAt)}
                        </strong>
                      </span>
                      <span>
                        Bởi:{' '}
                        <strong className="text-slate-700 font-semibold">
                          {v.publishedByName || v.updatedByName || v.createdByName || 'System Admin'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Right: Clear, Scannable Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 lg:justify-end">
                    <button
                      type="button"
                      onClick={() => void handleOpenPreview(v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#24263e] hover:bg-slate-50 transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-500" />
                      <span>Xem</span>
                    </button>

                    {v.status === 'DRAFT' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleOpenEditDraft(v)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#24263e]/20 bg-[#24263e]/5 text-xs font-bold text-[#24263e] hover:bg-[#24263e]/10 transition cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openPublishModal(v)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c34c36] text-white text-xs font-bold hover:bg-[#a93f2b] transition cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Xuất bản</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openScheduleModal(v)}
                          title="Đặt lịch xuất bản"
                          className="p-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(v);
                            setModalError(null);
                          }}
                          title="Xóa bản nháp"
                          className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    {v.status === 'SCHEDULED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openPublishModal(v)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c34c36] text-white text-xs font-bold hover:bg-[#a93f2b] transition cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Xuất bản ngay</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancelScheduleTarget(v);
                            setCancelScheduleReason('');
                            setModalError(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-bold hover:bg-amber-100 transition cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Hủy lịch</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openArchiveModal(v)}
                          title="Lưu trữ"
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    {(v.status === 'ACTIVE' || v.status === 'SUPERSEDED' || v.status === 'ARCHIVED') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleOpenCloneToDraft(v)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#24263e]/20 bg-[#24263e]/5 text-xs font-bold text-[#24263e] hover:bg-[#24263e]/10 transition cursor-pointer"
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                          <span>{v.status === 'ACTIVE' ? 'Tạo bản mới' : 'Sao chép'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleJumpToConsent(v)}
                          title="Thống kê chấp thuận"
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#24263e] hover:bg-slate-50 cursor-pointer"
                        >
                          <BarChart3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleJumpToCompare(v)}
                          title="So sánh phiên bản"
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#24263e] hover:bg-slate-50 cursor-pointer"
                        >
                          <GitCompare className="w-3.5 h-3.5" />
                        </button>
                        {v.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => openArchiveModal(v)}
                            title="Lưu trữ phiên bản"
                            className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Pagination */}
          {totalElements > 0 && (
            <div className="px-4 py-2.5 rounded-xl bg-[#faf8f5] border border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500 font-semibold">
                Hiển thị {versions.length} / {totalElements} phiên bản
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 0 || loadingList}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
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
                  className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 2: DRAFT EDITOR & LIVE PREVIEW                           */}
      {/* ================================================================= */}
      {subTab === 'editor' && (
        <PolicyDraftEditor
          initial={editorInitial}
          saving={savingDraft}
          onSaveDraft={handleSaveDraft}
          onRequestPublish={(saved) => openPublishModal(saved)}
          onRequestSchedule={(saved) => openScheduleModal(saved)}
          onCancel={() => setSubTab('versions')}
        />
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 3: VERSION COMPARE                                       */}
      {/* ================================================================= */}
      {subTab === 'compare' && (
        <PolicyComparePanel
          versions={allVersionsCatalog.length > 0 ? allVersionsCatalog : versions}
          initialFromId={comparePreselect.fromId}
          initialToId={comparePreselect.toId}
        />
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 4: CONSENT MANAGEMENT                                    */}
      {/* ================================================================= */}
      {subTab === 'consent' && (
        <PolicyConsentStatsPanel
          versions={allVersionsCatalog.length > 0 ? allVersionsCatalog : versions}
          initialVersionId={consentVersionId}
        />
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 5: AUDIT LOG                                             */}
      {/* ================================================================= */}
      {subTab === 'audits' && (
        <PolicyAuditLogPanel
          versions={allVersionsCatalog.length > 0 ? allVersionsCatalog : versions}
          initialVersionId={auditVersionId}
        />
      )}

      {/* ================================================================= */}
      {/* MODAL: PREVIEW DOCUMENT (WEB / MOBILE 390PX)                      */}
      {/* ================================================================= */}
      {(previewDoc || previewLoading) && (
        <div
          className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-5xl max-h-[92vh] bg-[#faf8f5] rounded-2xl border border-slate-300 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-[#24263e] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <Eye className="w-4 h-4 text-[#fce5da]" />
                <span className="text-sm font-black">
                  Xem trước tài liệu {previewDoc ? `v${previewDoc.version}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('web')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                      previewDevice === 'web' ? 'bg-[#c34c36] text-white' : 'text-white/75'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Web</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                      previewDevice === 'mobile' ? 'bg-[#c34c36] text-white' : 'text-white/75'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Mobile 390px</span>
                  </button>
                </div>

                {previewDoc && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuditVersionId(previewDoc.id);
                      setPreviewDoc(null);
                      setSubTab('audits');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Nhật ký</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              {previewLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs font-semibold text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin text-[#c34c36]" />
                  <span>Đang tải nội dung tài liệu...</span>
                </div>
              ) : previewDoc ? (
                previewDevice === 'mobile' ? (
                  <div className="mx-auto w-[390px] max-w-full rounded-[2rem] border-8 border-[#24263e] bg-[#faf8f5] shadow-xl overflow-hidden">
                    <div className="h-5 bg-[#24263e] flex items-center justify-center">
                      <div className="w-16 h-1 rounded-full bg-white/25" />
                    </div>
                    <div className="p-3 max-h-[65vh] overflow-y-auto">
                      <PolicyDocumentView policy={previewDoc} compact />
                    </div>
                  </div>
                ) : (
                  <PolicyDocumentView policy={previewDoc} />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: PUBLISH NOW CONFIRMATION                                   */}
      {/* ================================================================= */}
      {publishTarget && (
        <div className="fixed inset-0 z-[130] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#24263e] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#fce5da]" />
                <h3 className="text-sm font-black">Xác nhận xuất bản chính thức</h3>
              </div>
              <button
                type="button"
                onClick={() => setPublishTarget(null)}
                className="text-white/75 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Cảnh báo tính bất biến và tác động hệ thống</span>
                </div>
                <p className="leading-relaxed">
                  Sau khi xuất bản, phiên bản <strong>v{publishTarget.version}</strong> sẽ chuyển sang trạng thái{' '}
                  <strong>ACTIVE (bất biến vĩnh viễn)</strong> và phiên bản ACTIVE cũ cùng phạm vi sẽ chuyển sang{' '}
                  <strong>SUPERSEDED</strong>.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#faf8f5] border border-slate-200 space-y-1.5">
                <div>
                  <strong>Loại tài liệu:</strong> {getPolicyTypeLabel(publishTarget.policyType)}
                </div>
                <div>
                  <strong>Đối tượng áp dụng:</strong> {getPolicyAudienceLabel(publishTarget.audience)}
                </div>
                <div>
                  <strong>Bắt buộc chấp thuận:</strong>{' '}
                  {(publishTarget.mandatoryAcceptance ?? true) ? 'Có' : 'Không (chỉ thông báo)'}
                </div>
                <div>
                  <strong>Yêu cầu đồng ý lại:</strong>{' '}
                  {publishTarget.requiresReacceptance
                    ? 'Có — toàn bộ người dùng thuộc đối tượng áp dụng sẽ phải đồng ý lại phiên bản mới (HTTP 428).'
                    : 'Không — chỉ áp dụng cho tài khoản mới hoặc chưa từng đồng ý.'}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-extrabold text-[#24263e] mb-1">
                    Thời điểm hiệu lực (để trống = áp dụng ngay theo giờ máy chủ)
                  </label>
                  <input
                    type="datetime-local"
                    value={publishEffectiveLocal}
                    onChange={(e) => setPublishEffectiveLocal(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-[#24263e] mb-1">
                    Ghi chú lý do xuất bản (lưu vào Audit Log)
                  </label>
                  <input
                    type="text"
                    value={publishReason}
                    onChange={(e) => setPublishReason(e.target.value)}
                    placeholder="VD: Phát hành theo phê duyệt pháp chế ngày..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <label className="flex items-start gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={publishLegalConfirmed}
                    onChange={(e) => {
                      setPublishLegalConfirmed(e.target.checked);
                      if (e.target.checked) setModalError(null);
                    }}
                    className="mt-0.5 rounded text-[#c34c36] focus:ring-[#c34c36]"
                  />
                  <span className="font-bold text-[#24263e] leading-snug">
                    Tôi xác nhận nội dung pháp lý đã được rà soát đầy đủ và đồng ý xuất bản chính thức lên hệ thống.
                  </span>
                </label>
              </div>

              {modalError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {modalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPublishTarget(null)}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void confirmPublish()}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a93f2b] disabled:opacity-50 text-white font-extrabold cursor-pointer"
                >
                  {actionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Xác nhận xuất bản ngay</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: SCHEDULE PUBLICATION                                       */}
      {/* ================================================================= */}
      {scheduleTarget && (
        <div className="fixed inset-0 z-[130] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#24263e] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-[#fce5da]" />
                <h3 className="text-sm font-black">Đặt lịch tự động xuất bản</h3>
              </div>
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="text-white/75 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Phiên bản <strong>v{scheduleTarget.version}</strong> ({getPolicyTypeLabel(scheduleTarget.policyType)}) sẽ chuyển sang trạng thái{' '}
                <strong>Đã lên lịch</strong> và được hệ thống tự động kích hoạt thành <strong>Đang áp dụng</strong> đúng thời điểm hiệu lực.
              </p>

              <div>
                <label className="block font-extrabold text-[#24263e] mb-1">
                  Thời điểm bắt đầu hiệu lực (trong tương lai) *
                </label>
                <input
                  type="datetime-local"
                  value={scheduleEffectiveLocal}
                  onChange={(e) => setScheduleEffectiveLocal(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                />
              </div>

              <div>
                <label className="block font-extrabold text-[#24263e] mb-1">Ghi chú đặt lịch</label>
                <input
                  type="text"
                  value={scheduleReason}
                  onChange={(e) => setScheduleReason(e.target.value)}
                  placeholder="VD: Áp dụng từ đầu tháng tới..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              {modalError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {modalError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setScheduleTarget(null)}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void confirmSchedule()}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-extrabold cursor-pointer"
                >
                  {actionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarClock className="w-3.5 h-3.5" />}
                  <span>Xác nhận đặt lịch</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: CANCEL SCHEDULE                                            */}
      {/* ================================================================= */}
      {cancelScheduleTarget && (
        <div className="fixed inset-0 z-[130] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#24263e] text-white flex items-center justify-between">
              <h3 className="text-sm font-black">Hủy lịch xuất bản</h3>
              <button
                type="button"
                onClick={() => setCancelScheduleTarget(null)}
                className="text-white/75 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">
                Phiên bản <strong>v{cancelScheduleTarget.version}</strong> sẽ dừng lịch tự động công bố và quay về trạng thái{' '}
                <strong>Bản nháp</strong> để bạn có thể tiếp tục chỉnh sửa.
              </p>
              <div>
                <label className="block font-extrabold text-[#24263e] mb-1">Lý do hủy lịch (tùy chọn)</label>
                <input
                  type="text"
                  value={cancelScheduleReason}
                  onChange={(e) => setCancelScheduleReason(e.target.value)}
                  placeholder="VD: Cần bổ sung điều chỉnh từ bộ phận pháp chế"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              {modalError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {modalError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCancelScheduleTarget(null)}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => void confirmCancelSchedule()}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-[#24263e] text-white font-extrabold cursor-pointer"
                >
                  {actionLoading ? 'Đang xử lý...' : 'Xác nhận hủy lịch'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: ARCHIVE VERSION                                            */}
      {/* ================================================================= */}
      {archiveTarget && (
        <div className="fixed inset-0 z-[130] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Archive className="w-4 h-4" />
                <h3 className="text-sm font-black">Xác nhận lưu trữ phiên bản</h3>
              </div>
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 leading-relaxed">
                Lưu trữ phiên bản <strong>v{archiveTarget.version}</strong> ({getPolicyTypeLabel(archiveTarget.policyType)}) sẽ ngừng áp dụng phiên bản này nhưng vẫn giữ nguyên toàn bộ lịch sử chấp thuận người dùng. Hệ thống tự động chặn lưu trữ bản Điều khoản sử dụng chung duy nhất đang hoạt động.
              </div>
              <div>
                <label className="block font-extrabold text-[#24263e] mb-1">Lý do lưu trữ</label>
                <input
                  type="text"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  placeholder="Nhập lý do lưu trữ phiên bản..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={archiveConfirmed}
                  onChange={(e) => {
                    setArchiveConfirmed(e.target.checked);
                    if (e.target.checked) setModalError(null);
                  }}
                  className="mt-0.5 rounded text-rose-600 focus:ring-rose-600"
                />
                <span className="font-bold text-[#24263e]">
                  Tôi hiểu tác động và xác nhận chuyển phiên bản này sang trạng thái ARCHIVED.
                </span>
              </label>
              {modalError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {modalError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setArchiveTarget(null)}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void confirmArchive()}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-extrabold cursor-pointer"
                >
                  {actionLoading ? 'Đang lưu trữ...' : 'Xác nhận lưu trữ'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: DELETE DRAFT                                               */}
      {/* ================================================================= */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[130] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                <h3 className="text-sm font-black">Xóa bản nháp</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700 leading-relaxed">
                Bạn có chắc chắn muốn xóa bản nháp <strong>{deleteTarget.title}</strong> (v{deleteTarget.version})? Hành động này chỉ áp dụng cho bản nháp chưa xuất bản và sẽ được ghi nhận vào nhật ký quản trị.
              </p>
              {modalError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {modalError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void confirmDeleteDraft()}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-extrabold cursor-pointer"
                >
                  {actionLoading ? 'Đang xóa...' : 'Xác nhận xóa bản nháp'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
