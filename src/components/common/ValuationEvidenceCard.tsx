import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import {
  ValuationEvidenceItemDto,
  getConfidenceLevelLabel,
  getPricingRegimeLabel,
  getEvidenceTierLabel,
} from '../../services/adminAiValuationService';
import { formatVND } from '../../utils/translations';

export interface ValuationEvidenceData {
  confidenceLevel?: string | null;
  confidenceScore?: number | null;
  pricingRegime?: string | null;
  abstained?: boolean;
  guardrailApplied?: boolean;
  guardrailNote?: string | null;
  evidenceSummary?: string | null;
  comparableCount?: number;
  benchmarkCount?: number;
  webSourceCount?: number;
  evidences?: ValuationEvidenceItemDto[];
}

interface ValuationEvidenceCardProps {
  data: ValuationEvidenceData | null | undefined;
}

/**
 * 1:1 Field & Order Parity with Mobile Seller `ValuationEvidenceCard`:
 * 1. Confidence Level/Score + Pricing Regime badges
 * 2. Abstained (no credit deducted) or Guardrail / Variance notice
 * 3. Data source summary chips (Internal Comparables -> Admin RAG Benchmarks -> Web Grounding)
 * 4. Expandable evidence list with verifiable source URLs
 */
export const ValuationEvidenceCard: React.FC<ValuationEvidenceCardProps> = ({ data }) => {
  const [expanded, setExpanded] = useState(false);

  if (!data) return null;
  const hasMetadata = Boolean(
    data.confidenceLevel ||
      data.pricingRegime ||
      data.abstained ||
      data.guardrailNote ||
      data.evidenceSummary ||
      (data.comparableCount ?? 0) > 0 ||
      (data.benchmarkCount ?? 0) > 0 ||
      (data.webSourceCount ?? 0) > 0 ||
      (data.evidences && data.evidences.length > 0)
  );
  if (!hasMetadata) return null;

  const isAbstained = Boolean(data.abstained);
  const conf = (data.confidenceLevel || '').toUpperCase();
  const confBadgeStyle =
    conf === 'HIGH'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : conf === 'MEDIUM'
        ? 'bg-blue-100 text-blue-800 border-blue-200'
        : conf === 'INSUFFICIENT_DATA'
          ? 'bg-rose-100 text-rose-800 border-rose-200'
          : 'bg-amber-100 text-amber-800 border-amber-200';

  const regime = (data.pricingRegime || 'STANDARD_DEPRECIATION').toUpperCase();
  const regimeBadgeStyle =
    regime === 'APPRECIATING_OR_COLLECTIBLE'
      ? 'bg-purple-100 text-purple-800 border-purple-200'
      : regime === 'MARKET_INDEXED'
        ? 'bg-sky-100 text-sky-800 border-sky-200'
        : 'bg-slate-100 text-slate-700 border-slate-200';

  const evidences = data.evidences ?? [];

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
        isAbstained
          ? 'bg-rose-50/80 border-rose-200 text-rose-950'
          : 'bg-slate-50 border-slate-200 text-slate-800'
      }`}
    >
      {/* 1. Header: Confidence Level/Score + Pricing Regime */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-900">
          {isAbstained ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>Căn cứ định giá AI</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {data.confidenceLevel && (
            <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold ${confBadgeStyle}`}>
              Độ tin cậy: {getConfidenceLevelLabel(data.confidenceLevel)}
              {data.confidenceScore != null ? ` (${data.confidenceScore}/100)` : ''}
            </span>
          )}
          {data.pricingRegime && (
            <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold ${regimeBadgeStyle}`}>
              {getPricingRegimeLabel(data.pricingRegime)}
            </span>
          )}
        </div>
      </div>

      {/* 2. Abstained Warning OR Guardrail Note */}
      {isAbstained ? (
        <div className="p-2.5 rounded-xl bg-white border border-rose-200 text-[11px] text-rose-900 leading-relaxed">
          <div className="font-bold">Chưa đủ dữ liệu thị trường đáng tin cậy — Không trừ lượt định giá AI</div>
          <p className="mt-0.5">
            {data.guardrailNote ||
              'Hệ thống chưa tìm thấy đủ giao dịch hoặc nguồn tham chiếu đáng tin cậy cho sản phẩm này. Vui lòng tự nhập mức giá bán mong muốn.'}
          </p>
        </div>
      ) : (
        data.guardrailNote && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2 leading-relaxed">
            <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <span>{data.guardrailNote}</span>
          </div>
        )
      )}

      {/* 3. Data Source Summary Chips (Exact Order: Internal -> RAG Benchmark -> Web Grounding) */}
      <div className="flex flex-wrap gap-1.5">
        <span className="inline-flex px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
          Giao dịch nội sàn: {data.comparableCount ?? 0}
        </span>
        <span className="inline-flex px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
          Chuẩn giá hệ thống: {data.benchmarkCount ?? 0}
        </span>
        <span className="inline-flex px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
          Nguồn thị trường web: {data.webSourceCount ?? 0}
        </span>
      </div>

      {data.evidenceSummary && (
        <p className="text-[11px] text-slate-600 leading-relaxed">{data.evidenceSummary}</p>
      )}

      {/* 4. Expandable Evidence List */}
      {evidences.length > 0 && (
        <div className="pt-1 border-t border-slate-200/80">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-[11px] font-bold text-[#c34c36] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>
              {expanded
                ? 'Thu gọn danh sách bằng chứng'
                : `Xem chi tiết ${evidences.length} nguồn dữ liệu tham chiếu`}
            </span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {expanded && (
            <div className="mt-2 space-y-1.5">
              {evidences.map((ev, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-700">
                      {getEvidenceTierLabel(ev.sourceTier)}
                    </span>
                    <div className="font-bold text-[11px] text-slate-900 break-words">{ev.title}</div>
                    <div className="text-[10px] text-slate-500">{ev.sourceName}</div>
                    {ev.sourceUrl && (
                      <a
                        href={ev.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-blue-600 hover:underline break-all"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span>Kiểm chứng nguồn</span>
                      </a>
                    )}
                  </div>
                  <div className="font-mono font-bold text-[11px] text-slate-900 shrink-0 text-right">
                    {ev.priceMin != null && ev.priceMax != null && ev.priceMin !== ev.priceMax
                      ? `${formatVND(ev.priceMin)} - ${formatVND(ev.priceMax)}`
                      : ev.referencePrice != null
                        ? formatVND(ev.referencePrice)
                        : '—'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
