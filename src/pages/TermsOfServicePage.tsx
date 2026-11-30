import React, { useEffect, useState } from 'react';
import { ArrowLeft, History, Loader2, ShieldCheck, Info, FileText } from 'lucide-react';
import { PolicyDocumentView } from '../components/policy/PolicyDocumentView';
import { navigatePath } from '../app/router/browser';
import {
  POLICY_STATUS_LABELS,
  POLICY_TYPE_LABELS,
  PolicyType,
  PolicyVersionDto,
  PolicyVersionSummaryDto,
  policyService,
} from '../services/policyService';

interface TermsOfServicePageProps {
  onBack?: () => void;
}

const PUBLIC_POLICY_TYPES: PolicyType[] = ['TERMS_OF_SERVICE', 'PRIVACY_POLICY', 'SELLER_TERMS', 'BUYER_TERMS'];

function formatShortDate(iso?: string | null): string {
  if (!iso) return '---';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '---';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const TermsOfServicePage: React.FC<TermsOfServicePageProps> = ({ onBack }) => {
  const [selectedType, setSelectedType] = useState<PolicyType>('TERMS_OF_SERVICE');
  const [versions, setVersions] = useState<PolicyVersionSummaryDto[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const [activePolicy, setActivePolicy] = useState<PolicyVersionDto | null>(null);
  const [loadingVersions, setLoadingVersions] = useState(true);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigatePath('/');
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingVersions(true);
    setLoadError(null);
    setActivePolicy(null);
    setSelectedVersionId('');

    const loadTypeHistory = async () => {
      try {
        const [publishedList, current] = await Promise.all([
          policyService.listPublishedVersions(selectedType).catch(() => [] as PolicyVersionSummaryDto[]),
          policyService.getCurrentPolicy(false, selectedType).catch(() => null),
        ]);
        if (cancelled) return;
        setVersions(publishedList);
        if (current) {
          setActivePolicy(current);
          setSelectedVersionId(current.id);
        } else if (publishedList.length > 0) {
          const first = publishedList[0];
          setSelectedVersionId(first.id);
          const doc = await policyService.getPolicyVersion(first.id);
          if (!cancelled) setActivePolicy(doc);
        } else {
          setLoadError(`Chưa có phiên bản ${POLICY_TYPE_LABELS[selectedType]} nào được công bố.`);
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.message || 'Không thể tải danh sách phiên bản điều khoản.');
        }
      } finally {
        if (!cancelled) {
          setLoadingVersions(false);
        }
      }
    };

    void loadTypeHistory();
    return () => {
      cancelled = true;
    };
  }, [selectedType]);

  const handleSelectVersion = async (versionId: string) => {
    if (!versionId || versionId === selectedVersionId) return;
    setSelectedVersionId(versionId);
    setLoadingDoc(true);
    setLoadError(null);
    try {
      const doc = await policyService.getPolicyVersion(versionId);
      setActivePolicy(doc);
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải nội dung phiên bản đã chọn.');
    } finally {
      setLoadingDoc(false);
    }
  };

  const currentActiveSummary = versions.find((v) => v.status === 'ACTIVE') || null;
  const isViewingHistorical = Boolean(activePolicy && activePolicy.status !== 'ACTIVE');

  return (
    <div className="min-h-[75vh] bg-[#faf8f5] py-6 sm:py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Breadcrumb & Back Action */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-xs sm:text-sm font-bold text-[#24263e] hover:border-[#c34c36] hover:text-[#c34c36] transition cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại</span>
          </button>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#24263e]/8 text-[#24263e] text-xs font-bold">
            <ShieldCheck className="w-4 h-4 text-[#c34c36]" />
            <span>Trung tâm Pháp lý SecondLife</span>
          </div>
        </div>

        {/* Document Type Selector + Published Version History Selector */}
        <div className="p-4 rounded-2xl bg-white border border-gray-200 shadow-2xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PUBLIC_POLICY_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  selectedType === type
                    ? 'bg-[#24263e] text-white shadow-xs'
                    : 'bg-[#faf8f5] text-[#24263e]/80 hover:bg-[#fce5da]/50'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{POLICY_TYPE_LABELS[type]}</span>
              </button>
            ))}
          </div>

          {versions.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="public-policy-version-select"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#24263e]/80 whitespace-nowrap"
              >
                <History className="w-3.5 h-3.5 text-[#c34c36]" />
                <span>Lịch sử phiên bản:</span>
              </label>
              <select
                id="public-policy-version-select"
                value={selectedVersionId}
                onChange={(e) => void handleSelectVersion(e.target.value)}
                disabled={loadingVersions || loadingDoc}
                className="px-3 py-1.5 rounded-xl border border-gray-300 bg-[#faf8f5] text-xs font-bold text-[#24263e] focus:outline-none focus:ring-2 focus:ring-[#c34c36]/30 focus:border-[#c34c36] cursor-pointer"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.version} — {POLICY_STATUS_LABELS[v.status] || v.status} (Hiệu lực:{' '}
                    {formatShortDate(v.effectiveAt || v.publishedAt)})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Historical Version Notice */}
        {isViewingHistorical && activePolicy && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Bạn đang xem phiên bản lịch sử <strong>v{activePolicy.version}</strong> (
                {POLICY_STATUS_LABELS[activePolicy.status] || activePolicy.status}). Nội dung này được lưu trữ để tra cứu minh bạch.
              </span>
            </div>
            {currentActiveSummary && (
              <button
                type="button"
                onClick={() => void handleSelectVersion(currentActiveSummary.id)}
                className="px-3.5 py-1.5 rounded-xl bg-[#24263e] text-white font-bold hover:bg-[#36395c] transition cursor-pointer"
              >
                Xem phiên bản đang áp dụng (v{currentActiveSummary.version})
              </button>
            )}
          </div>
        )}

        {/* Official Single-Source Policy Content */}
        {loadingVersions || loadingDoc ? (
          <div className="py-12 rounded-2xl bg-white border border-gray-200 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-7 h-7 text-[#c34c36] animate-spin" />
            <p className="text-xs font-semibold text-[#24263e]/70">Đang tải nội dung tài liệu pháp lý...</p>
          </div>
        ) : loadError && !activePolicy ? (
          <div className="p-8 rounded-2xl bg-white border border-gray-200 text-center space-y-2">
            <FileText className="w-8 h-8 text-[#24263e]/40 mx-auto" />
            <p className="text-sm font-bold text-[#24263e]">{loadError}</p>
            <p className="text-xs text-[#24263e]/65">
              Quản trị viên hệ thống có thể soạn thảo và công bố tài liệu này tại khu vực Quản trị Điều khoản & Chính sách.
            </p>
          </div>
        ) : (
          <PolicyDocumentView policy={activePolicy} />
        )}
      </div>
    </div>
  );
};
