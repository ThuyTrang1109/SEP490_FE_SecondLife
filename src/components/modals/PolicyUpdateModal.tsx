import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Info,
  Loader2,
  LogOut,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  POLICY_AUDIENCE_LABELS,
  POLICY_TYPE_LABELS,
  PolicyAcceptanceStatusDto,
  PolicyVersionDto,
  policyService,
} from '../../services/policyService';
import { PolicyDocumentView } from '../policy/PolicyDocumentView';

interface PolicyUpdateModalProps {
  isOpen: boolean;
  status?: PolicyAcceptanceStatusDto | null;
  pendingPolicies?: PolicyAcceptanceStatusDto[];
  onAccepted: (updated: PolicyAcceptanceStatusDto) => void;
  onPolicyItemAccepted?: (updated: PolicyAcceptanceStatusDto, remainingCount: number) => void;
  onLogout: () => void;
  onDismissForExistingAssets: () => void;
}

export const PolicyUpdateModal: React.FC<PolicyUpdateModalProps> = ({
  isOpen,
  status,
  pendingPolicies,
  onAccepted,
  onPolicyItemAccepted,
  onLogout,
  onDismissForExistingAssets,
}) => {
  const normalizedQueue = useMemo<PolicyAcceptanceStatusDto[]>(() => {
    if (Array.isArray(pendingPolicies) && pendingPolicies.length > 0) {
      return pendingPolicies;
    }
    return status ? [status] : [];
  }, [pendingPolicies, status]);

  const queueKey = useMemo(
    () => normalizedQueue.map((p) => p.activePolicyVersionId).join(','),
    [normalizedQueue]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedPolicy, setLoadedPolicy] = useState<PolicyVersionDto | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0);
      setAgreed(false);
      setError(null);
    }
  }, [isOpen, queueKey]);

  const currentItem = normalizedQueue[currentIndex] || normalizedQueue[0] || null;

  useEffect(() => {
    if (!isOpen || !currentItem) return;
    let cancelled = false;
    setLoadingDoc(true);
    setLoadedPolicy(null);
    setAgreed(false);
    setError(null);
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

    const fetchVersion = async () => {
      try {
        const doc = await policyService.getPolicyVersion(currentItem.activePolicyVersionId);
        if (!cancelled) {
          setLoadedPolicy(doc);
        }
      } catch {
        try {
          const fallback = await policyService.getCurrentPolicy(
            true,
            currentItem.policyType,
            currentItem.audience,
            currentItem.language || 'vi'
          );
          if (!cancelled) {
            setLoadedPolicy(fallback);
          }
        } catch (err: any) {
          if (!cancelled) {
            setError(err?.message || 'Không thể tải nội dung điều khoản hiện hành. Vui lòng thử lại.');
          }
        }
      } finally {
        if (!cancelled) {
          setLoadingDoc(false);
        }
      }
    };

    void fetchVersion();
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentItem?.activePolicyVersionId]);

  if (!isOpen || !currentItem) return null;

  const totalCount = normalizedQueue.length;
  const remainingAfterCurrent = Math.max(totalCount - (currentIndex + 1), 0);
  const targetVersionId = loadedPolicy?.id || currentItem.activePolicyVersionId;
  const docTypeLabel = POLICY_TYPE_LABELS[currentItem.policyType] || currentItem.policyType;
  const audienceLabel = currentItem.audience
    ? POLICY_AUDIENCE_LABELS[currentItem.audience] || currentItem.audience
    : 'Tất cả người dùng';

  const handleConfirm = async () => {
    if (!agreed) {
      setError('Vui lòng đánh dấu xác nhận bạn đã đọc và đồng ý với phiên bản chính sách hiện hành.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const updated = await policyService.acceptPolicy(targetVersionId, 'POLICY_UPDATE', {
        locale: currentItem.language || 'vi',
      });
      onPolicyItemAccepted?.(updated, remainingAfterCurrent);

      if (currentIndex + 1 < totalCount) {
        setCurrentIndex((prev) => prev + 1);
        setAgreed(false);
      } else {
        onAccepted(updated);
      }
    } catch (err: any) {
      if (err?.status === 409) {
        policyService.clearCache();
        setAgreed(false);
        try {
          const fresh = await policyService.getCurrentPolicy(
            true,
            currentItem.policyType,
            currentItem.audience,
            currentItem.language || 'vi'
          );
          setLoadedPolicy(fresh);
        } catch {
          // ignore
        }
      }
      setError(err?.message || 'Không thể ghi nhận xác nhận chính sách. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-update-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-[#faf8f5] rounded-3xl border border-gray-300 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#24263e] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#c34c36] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id="policy-update-modal-title" className="text-sm sm:text-base font-black text-white">
                  {currentItem.lastAcceptedVersion
                    ? `Cập nhật ${docTypeLabel} (Phiên bản ${loadedPolicy?.version || currentItem.activeVersion})`
                    : `Xác nhận ${docTypeLabel} (Phiên bản ${loadedPolicy?.version || currentItem.activeVersion})`}
                </h3>
                {totalCount > 1 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#c34c36] text-white text-[11px] font-black shrink-0">
                    <FileText className="w-3 h-3" />
                    <span>Điều khoản {currentIndex + 1}/{totalCount}</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 text-[#fce5da] text-[11px] font-bold">
                  <Users className="w-3 h-3" />
                  <span>{audienceLabel}</span>
                </span>
                <p className="text-xs text-[#fce5da] truncate">
                  {currentItem.lastAcceptedVersion
                    ? `Bạn đã xác nhận phiên bản ${currentItem.lastAcceptedVersion}. Vui lòng đọc và xác nhận phiên bản mới nhất.`
                    : 'Vui lòng đọc và xác nhận điều khoản hiện hành của SecondLife để tiếp tục sử dụng đầy đủ dịch vụ.'}
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismissForExistingAssets}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
            title="Đóng tạm để xem giao dịch/tài sản hiện có"
            aria-label="Đóng tạm"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Multi-policy step progress bar */}
        {totalCount > 1 && (
          <div className="px-5 sm:px-6 py-2 bg-[#1b1c2d] border-b border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
            {normalizedQueue.map((item, idx) => {
              const done = idx < currentIndex;
              const active = idx === currentIndex;
              return (
                <div
                  key={item.activePolicyVersionId}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                    active
                      ? 'bg-[#c34c36] text-white'
                      : done
                        ? 'bg-emerald-600/25 text-emerald-200'
                        : 'bg-white/5 text-white/60'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-black/20 inline-flex items-center justify-center text-[10px] font-black">
                    {idx + 1}
                  </span>
                  <span>{POLICY_TYPE_LABELS[item.policyType] || item.policyType}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Scrollable Policy Body */}
        <div ref={bodyScrollRef} className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {currentItem.changeSummary &&
            currentItem.changeSummary.trim() !== '' &&
            !loadedPolicy?.changeSummary && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">Nội dung cập nhật chính</div>
                  <p className="mt-0.5 leading-relaxed whitespace-pre-line">{currentItem.changeSummary}</p>
                </div>
              </div>
            )}

          {loadingDoc ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-7 h-7 text-[#c34c36] animate-spin" />
              <p className="text-xs font-semibold text-[#24263e]/70">
                Đang tải tài liệu {docTypeLabel} (Phiên bản {currentItem.activeVersion})...
              </p>
            </div>
          ) : (
            <PolicyDocumentView compact policy={loadedPolicy} />
          )}
        </div>

        {/* Footer Acceptance Controls */}
        <div className="px-5 sm:px-6 py-4 bg-white border-t border-gray-200 space-y-3 shrink-0">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#24263e] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => {
                setAgreed(e.target.checked);
                if (e.target.checked) setError(null);
              }}
              className="mt-0.5 w-4 h-4 rounded border-gray-300 text-[#c34c36] focus:ring-[#c34c36] cursor-pointer shrink-0"
            />
            <span className="font-semibold leading-snug">
              Tôi xác nhận đã đọc, hiểu và đồng ý với {docTypeLabel} hiện hành của SecondLife (Phiên bản{' '}
              {loadedPolicy?.version || currentItem.activeVersion}).
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-xs font-bold text-[#24263e] hover:bg-gray-100 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
              <button
                type="button"
                onClick={onDismissForExistingAssets}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-[#24263e]/70 hover:text-[#24263e] hover:underline cursor-pointer"
              >
                Để sau (vẫn xem đơn hàng/ví hiện có)
              </button>
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting || loadingDoc || !loadedPolicy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#c34c36] hover:bg-[#a93f2b] disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold shadow-sm transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Đang ghi nhận...'
                  : remainingAfterCurrent > 0
                    ? `Xác nhận & Tiếp tục (${currentIndex + 1}/${totalCount})`
                    : 'Xác nhận đồng ý'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
