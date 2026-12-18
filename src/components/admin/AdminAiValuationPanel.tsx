import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Database,
  FileSearch,
  Save,
  Plus,
  Edit2,
  Trash2,
  Upload,
  ExternalLink,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Search,
  X,
  BookmarkPlus,
} from 'lucide-react';
import {
  adminAiValuationService,
  AiValuationPolicyDto,
  ValuationMarketReferenceDto,
  AdminValuationAuditLogDto,
  ValuationPricingRegime,
  UpsertValuationMarketReferencePayload,
  getPricingRegimeLabel,
  getConfidenceLevelLabel,
  getEvidenceTierLabel,
} from '../../services/adminAiValuationService';
import { AdminCategory, AdminItem } from '../../services/adminCatalogService';
import { formatVND } from '../../utils/translations';
import { dialogService } from '../../utils/dialogService';

interface AdminAiValuationPanelProps {
  categories: AdminCategory[];
  items: AdminItem[];
}

type SectionTab = 'policy' | 'references' | 'audit';

export const AdminAiValuationPanel: React.FC<AdminAiValuationPanelProps> = ({
  categories,
  items,
}) => {
  const [section, setSection] = useState<SectionTab>('policy');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Policy state
  const [policy, setPolicy] = useState<AiValuationPolicyDto | null>(null);
  const [policyLoading, setPolicyLoading] = useState(false);
  const [policySaving, setPolicySaving] = useState(false);

  // References state
  const [references, setReferences] = useState<ValuationMarketReferenceDto[]>([]);
  const [refTotal, setRefTotal] = useState(0);
  const [refLoading, setRefLoading] = useState(false);
  const [refSearch, setRefSearch] = useState('');
  const [refRegimeFilter, setRefRegimeFilter] = useState<ValuationPricingRegime | ''>('');
  const [refModalOpen, setRefModalOpen] = useState(false);
  const [editingRef, setEditingRef] = useState<ValuationMarketReferenceDto | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'brand,modelKeyword,usedPriceMin,usedPriceMax,newRetailPrice,pricingRegime,sourceName,sourceUrl,searchKeywords\n' +
      'Sony,Loa Hi-Fi Vintage SS-G3,8500000,14500000,12000000,APPRECIATING_OR_COLLECTIBLE,Cộng đồng Audio Vintage VN,https://vnav.vn,loa sony vintage hi-fi ss-g3'
  );
  const [importingCsv, setImportingCsv] = useState(false);

  // Reference Form
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formItemId, setFormItemId] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formModelKeyword, setFormModelKeyword] = useState('');
  const [formSearchKeywords, setFormSearchKeywords] = useState('');
  const [formNewPrice, setFormNewPrice] = useState('');
  const [formUsedMin, setFormUsedMin] = useState('');
  const [formUsedMax, setFormUsedMax] = useState('');
  const [formRegime, setFormRegime] = useState<ValuationPricingRegime>('STANDARD_DEPRECIATION');
  const [formSourceName, setFormSourceName] = useState('');
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [savingRef, setSavingRef] = useState(false);

  // Audit Logs state
  const [auditLogs, setAuditLogs] = useState<AdminValuationAuditLogDto[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(0);
  const [auditLoading, setAuditLoading] = useState(false);
  const [selectedAudit, setSelectedAudit] = useState<AdminValuationAuditLogDto | null>(null);
  const [promotingId, setPromotingId] = useState<string | null>(null);

  const loadPolicy = useCallback(async () => {
    setPolicyLoading(true);
    try {
      const data = await adminAiValuationService.getPolicy();
      setPolicy(data);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải cấu hình định giá AI.' });
    } finally {
      setPolicyLoading(false);
    }
  }, []);

  const loadReferences = useCallback(async () => {
    setRefLoading(true);
    try {
      const res = await adminAiValuationService.listReferences({
        q: refSearch,
        regime: refRegimeFilter,
        page: 0,
        size: 50,
      });
      setReferences(res.content || []);
      setRefTotal(res.totalElements || 0);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải kho chuẩn giá RAG.' });
    } finally {
      setRefLoading(false);
    }
  }, [refSearch, refRegimeFilter]);

  const loadAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await adminAiValuationService.listAuditLogs(auditPage, 15);
      setAuditLogs(res.content || []);
      setAuditTotal(res.totalElements || 0);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải nhật ký kiểm toán định giá.' });
    } finally {
      setAuditLoading(false);
    }
  }, [auditPage]);

  useEffect(() => {
    if (section === 'policy') void loadPolicy();
    if (section === 'references') void loadReferences();
    if (section === 'audit') void loadAuditLogs();
  }, [section, loadPolicy, loadReferences, loadAuditLogs]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setPolicySaving(true);
    setNotice(null);
    try {
      const updated = await adminAiValuationService.updatePolicy({
        minComparableSamples: Number(policy.minComparableSamples),
        comparableLookbackDays: Number(policy.comparableLookbackDays),
        googleSearchGroundingEnabled: Boolean(policy.googleSearchGroundingEnabled),
        googleSearchCacheTtlHours: Number(policy.googleSearchCacheTtlHours),
        googleSearchDailyLimit: Number(policy.googleSearchDailyLimit),
        googleSearchTimeoutMs: Number(policy.googleSearchTimeoutMs),
        abstainWhenInsufficientEvidence: Boolean(policy.abstainWhenInsufficientEvidence),
        maxGuardrailDeviationPercent: Number(policy.maxGuardrailDeviationPercent),
        defaultAnnualDepreciationRate: Number(policy.defaultAnnualDepreciationRate),
      });
      setPolicy(updated);
      setNotice({ type: 'success', text: 'Đã lưu cấu hình chính sách định giá AI Hybrid RAG.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể lưu cấu hình định giá AI.' });
    } finally {
      setPolicySaving(false);
    }
  };

  const openCreateReference = () => {
    setEditingRef(null);
    setFormCategoryId('');
    setFormItemId('');
    setFormBrand('');
    setFormModelKeyword('');
    setFormSearchKeywords('');
    setFormNewPrice('');
    setFormUsedMin('');
    setFormUsedMax('');
    setFormRegime('STANDARD_DEPRECIATION');
    setFormSourceName('');
    setFormSourceUrl('');
    setFormNotes('');
    setFormActive(true);
    setRefModalOpen(true);
  };

  const openEditReference = (ref: ValuationMarketReferenceDto) => {
    setEditingRef(ref);
    setFormCategoryId(ref.categoryId || '');
    setFormItemId(ref.itemId || '');
    setFormBrand(ref.brand || '');
    setFormModelKeyword(ref.modelKeyword || '');
    setFormSearchKeywords(ref.searchKeywords || '');
    setFormNewPrice(ref.newRetailPrice != null ? String(ref.newRetailPrice) : '');
    setFormUsedMin(String(ref.usedPriceMin));
    setFormUsedMax(String(ref.usedPriceMax));
    setFormRegime(ref.pricingRegime || 'STANDARD_DEPRECIATION');
    setFormSourceName(ref.sourceName || '');
    setFormSourceUrl(ref.sourceUrl || '');
    setFormNotes(ref.notes || '');
    setFormActive(ref.active);
    setRefModalOpen(true);
  };

  const handleSaveReference = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRef(true);
    setNotice(null);
    try {
      const payload: UpsertValuationMarketReferencePayload = {
        categoryId: formCategoryId || null,
        itemId: formItemId || null,
        brand: formBrand.trim() || null,
        modelKeyword: formModelKeyword.trim(),
        searchKeywords: formSearchKeywords.trim() || null,
        newRetailPrice: formNewPrice.trim() ? Number(formNewPrice) : null,
        usedPriceMin: Number(formUsedMin),
        usedPriceMax: Number(formUsedMax),
        pricingRegime: formRegime,
        sourceName: formSourceName.trim(),
        sourceUrl: formSourceUrl.trim() || null,
        notes: formNotes.trim() || null,
        active: formActive,
      };
      if (editingRef) {
        await adminAiValuationService.updateReference(editingRef.id, payload);
        setNotice({ type: 'success', text: 'Đã cập nhật chuẩn giá tham chiếu RAG.' });
      } else {
        await adminAiValuationService.createReference(payload);
        setNotice({ type: 'success', text: 'Đã thêm mới chuẩn giá tham chiếu vào kho RAG.' });
      }
      setRefModalOpen(false);
      await loadReferences();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể lưu chuẩn giá tham chiếu.' });
    } finally {
      setSavingRef(false);
    }
  };

  const handleDeleteReference = async (ref: ValuationMarketReferenceDto) => {
    const ok = await dialogService.confirm(
      `Bạn chắc chắn muốn xóa chuẩn giá "${ref.modelKeyword}" khỏi kho RAG?`,
      { title: 'Xóa chuẩn giá tham chiếu', confirmText: 'Xóa', cancelText: 'Hủy' }
    );
    if (!ok) return;
    try {
      await adminAiValuationService.deleteReference(ref.id);
      setNotice({ type: 'success', text: 'Đã xóa chuẩn giá tham chiếu.' });
      await loadReferences();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể xóa chuẩn giá.' });
    }
  };

  const handleBulkImportCsv = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setNotice({ type: 'error', text: 'Cần có dòng tiêu đề và ít nhất 1 dòng dữ liệu CSV.' });
      return;
    }
    const rows: UpsertValuationMarketReferencePayload[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      if (cols.length < 7) continue;
      const [brand, modelKeyword, usedMin, usedMax, newPrice, regimeRaw, sourceName, sourceUrl, keywords] = cols;
      const regime: ValuationPricingRegime =
        regimeRaw === 'MARKET_INDEXED' || regimeRaw === 'APPRECIATING_OR_COLLECTIBLE'
          ? regimeRaw
          : 'STANDARD_DEPRECIATION';
      rows.push({
        brand: brand || null,
        modelKeyword,
        usedPriceMin: Number(usedMin),
        usedPriceMax: Number(usedMax),
        newRetailPrice: newPrice ? Number(newPrice) : null,
        pricingRegime: regime,
        sourceName,
        sourceUrl: sourceUrl || null,
        searchKeywords: keywords || null,
        active: true,
      });
    }
    if (rows.length === 0) {
      setNotice({ type: 'error', text: 'Không đọc được dòng dữ liệu hợp lệ nào từ CSV.' });
      return;
    }
    setImportingCsv(true);
    setNotice(null);
    try {
      await adminAiValuationService.bulkImportReferences(rows);
      setCsvModalOpen(false);
      setNotice({ type: 'success', text: `Đã nhập thành công ${rows.length} chuẩn giá vào kho RAG.` });
      await loadReferences();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Lỗi khi nhập hàng loạt CSV.' });
    } finally {
      setImportingCsv(false);
    }
  };

  const handlePromoteAudit = async (estimateId: string) => {
    setPromotingId(estimateId);
    setNotice(null);
    try {
      await adminAiValuationService.promoteAuditLogToReference(estimateId);
      setNotice({
        type: 'success',
        text: 'Đã lưu kết quả định giá thành Chuẩn giá RAG nội bộ (Tầng 2) để tiết kiệm quota tìm kiếm về sau.',
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể lưu thành chuẩn giá RAG.' });
    } finally {
      setPromotingId(null);
    }
  };

  const filteredItemsForForm = formCategoryId
    ? items.filter((it) => it.category?.id === formCategoryId)
    : items;

  return (
    <div className="space-y-5">
      {/* Header & Section Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
            Quản trị Định giá AI Hybrid RAG (3 tầng) & Kiểm toán bằng chứng
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Cấu hình ngưỡng Guardrail, chống Rate Limit Google Search Grounding, Kho chuẩn giá RAG và đối chiếu nguồn thực của mọi lượt định giá.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSection('policy')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
              section === 'policy'
                ? 'bg-[#24263e] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Chính sách & Rate Limit</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('references')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
              section === 'references'
                ? 'bg-[#24263e] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Kho chuẩn giá RAG ({refTotal})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('audit')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
              section === 'audit'
                ? 'bg-[#24263e] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileSearch className="w-3.5 h-3.5" />
            <span>Nhật ký kiểm toán AI ({auditTotal})</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SECTION 1: POLICY & RATE LIMIT */}
      {section === 'policy' && (
        <div className="space-y-4">
          {policyLoading || !policy ? (
            <div className="py-10 flex items-center justify-center text-slate-500 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải cấu hình chính sách định giá AI...</span>
            </div>
          ) : (
            <form onSubmit={handleSavePolicy} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Quota Google Search 24h</div>
                  <div className="text-lg font-black text-slate-900 mt-1">
                    {policy.googleSearchUsedToday} / {policy.googleSearchDailyLimit} lượt
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Cache DB TTL {policy.googleSearchCacheTtlHours} giờ tự động chống gọi lặp
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Chống lạm dụng AI</div>
                  <div className="text-sm font-black text-emerald-700 mt-1">
                    {policy.abstainWhenInsufficientEvidence
                      ? 'Từ chối định giá khi rỗng dữ liệu (Không trừ credit)'
                      : 'Cho phép ước lượng tham khảo mức tin cậy thấp'}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Biên Guardrail & Khấu hao</div>
                  <div className="text-sm font-black text-slate-900 mt-1">
                    Lệch tối đa ±{policy.maxGuardrailDeviationPercent}% · Khấu hao {(policy.defaultAnnualDepreciationRate * 100).toFixed(1)}%/năm
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4 rounded-xl border border-slate-200 bg-white">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Số giao dịch nội sàn tối thiểu (Tầng 1)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={policy.minComparableSamples}
                    onChange={(e) => setPolicy({ ...policy, minComparableSamples: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cửa sổ giao dịch nội sàn (ngày)
                  </label>
                  <input
                    type="number"
                    min={14}
                    max={730}
                    value={policy.comparableLookbackDays}
                    onChange={(e) => setPolicy({ ...policy, comparableLookbackDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Biên lệch Guardrail tối đa (%)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={policy.maxGuardrailDeviationPercent}
                    onChange={(e) => setPolicy({ ...policy, maxGuardrailDeviationPercent: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Khấu hao chuẩn mặc định (hệ số 0.01 - 0.80)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    max={0.8}
                    value={policy.defaultAnnualDepreciationRate}
                    onChange={(e) =>
                      setPolicy({ ...policy, defaultAnnualDepreciationRate: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cache TTL Google Search (giờ)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={policy.googleSearchCacheTtlHours}
                    onChange={(e) => setPolicy({ ...policy, googleSearchCacheTtlHours: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Giới hạn Google Search / 24h (lượt)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={policy.googleSearchDailyLimit}
                    onChange={(e) => setPolicy({ ...policy, googleSearchDailyLimit: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Timeout Google Search (ms)
                  </label>
                  <input
                    type="number"
                    min={2000}
                    max={30000}
                    step={500}
                    value={policy.googleSearchTimeoutMs}
                    onChange={(e) => setPolicy({ ...policy, googleSearchTimeoutMs: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                  />
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={policy.googleSearchGroundingEnabled}
                    onChange={(e) => setPolicy({ ...policy, googleSearchGroundingEnabled: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Bật Google Search Grounding (Tầng 3)</div>
                    <div className="text-[11px] text-slate-500">
                      Chỉ kích hoạt khi Tầng 1 và Tầng 2 thiếu dữ liệu; tự bảo vệ bằng DB Cache & Circuit Breaker.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={policy.abstainWhenInsufficientEvidence}
                    onChange={(e) => setPolicy({ ...policy, abstainWhenInsufficientEvidence: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Honest Abstain (Không trừ credit)</div>
                    <div className="text-[11px] text-slate-500">
                      Chủ động từ chối định giá khi cả 3 tầng đều rỗng dữ liệu đáng tin cậy.
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={policySaving}
                  className="px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a83d2a] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {policySaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Lưu cấu hình chính sách</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* SECTION 2: MARKET REFERENCES RAG KNOWLEDGE BASE */}
      {section === 'references' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm hãng, model, từ khóa..."
                  value={refSearch}
                  onChange={(e) => setRefSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-56"
                />
              </div>
              <select
                value={refRegimeFilter}
                onChange={(e) => setRefRegimeFilter(e.target.value as ValuationPricingRegime | '')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
              >
                <option value="">Tất cả chế độ định giá</option>
                <option value="STANDARD_DEPRECIATION">Khấu hao chuẩn</option>
                <option value="MARKET_INDEXED">Theo giá thị trường</option>
                <option value="APPRECIATING_OR_COLLECTIBLE">Hàng sưu tầm / Có thể tăng giá</option>
              </select>
              <button
                type="button"
                onClick={() => void loadReferences()}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tải lại</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCsvModalOpen(true)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Nhập CSV nhanh</span>
              </button>
              <button
                type="button"
                onClick={openCreateReference}
                className="px-3 py-1.5 rounded-xl bg-[#c34c36] hover:bg-[#a83d2a] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm chuẩn giá RAG</span>
              </button>
            </div>
          </div>

          {refLoading ? (
            <div className="py-10 flex items-center justify-center text-slate-500 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải kho chuẩn giá thị trường...</span>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="p-3 font-bold">Hãng / Model</th>
                    <th className="p-3 font-bold">Chế độ định giá</th>
                    <th className="p-3 font-bold">Khoảng giá cũ (VND)</th>
                    <th className="p-3 font-bold">Giá mới tham chiếu</th>
                    <th className="p-3 font-bold">Nguồn chứng thực</th>
                    <th className="p-3 font-bold text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {references.map((ref) => (
                    <tr key={ref.id} className="hover:bg-slate-50/70">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {ref.brand ? `${ref.brand} · ` : ''}
                          {ref.modelKeyword}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ref.itemName || ref.categoryName || 'Áp dụng theo từ khóa'}
                        </div>
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            ref.pricingRegime === 'APPRECIATING_OR_COLLECTIBLE'
                              ? 'bg-purple-50 text-purple-800 border-purple-200'
                              : ref.pricingRegime === 'MARKET_INDEXED'
                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {getPricingRegimeLabel(ref.pricingRegime)}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-bold text-slate-900">
                        {formatVND(ref.usedPriceMin)} - {formatVND(ref.usedPriceMax)}
                      </td>
                      <td className="p-3 font-mono text-slate-600">
                        {ref.newRetailPrice ? formatVND(ref.newRetailPrice) : '—'}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-800">{ref.sourceName}</div>
                        {ref.sourceUrl && (
                          <a
                            href={ref.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline mt-0.5"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Mở nguồn gốc</span>
                          </a>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditReference(ref)}
                            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-700 cursor-pointer"
                            title="Chỉnh sửa"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteReference(ref)}
                            className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-600 cursor-pointer"
                            title="Xóa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {references.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500">
                        Chưa có chuẩn giá nào khớp bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: VALUATION AUDIT LOGS */}
      {section === 'audit' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-600">
              Hiển thị minh bạch mọi lượt định giá AI: số lượng giao dịch nội sàn, chuẩn giá RAG, nguồn web và cờ Guardrail/Abstain.
            </p>
            <button
              type="button"
              onClick={() => void loadAuditLogs()}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Làm mới</span>
            </button>
          </div>

          {auditLoading ? (
            <div className="py-10 flex items-center justify-center text-slate-500 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải nhật ký kiểm toán...</span>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="p-3 font-bold">Sản phẩm</th>
                    <th className="p-3 font-bold">Giá gợi ý (VND)</th>
                    <th className="p-3 font-bold">Độ tin cậy & Chế độ</th>
                    <th className="p-3 font-bold">Bằng chứng (T1 / T2 / T3)</th>
                    <th className="p-3 font-bold text-right">Kiểm toán</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.estimateId} className="hover:bg-slate-50/70">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">
                          {log.listingTitle || `Bài đăng #${log.listingId.slice(0, 8)}`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {log.itemName || 'Chưa rõ loại'} {log.brand ? `· ${log.brand}` : ''}
                        </div>
                      </td>
                      <td className="p-3 font-mono font-bold text-slate-900">
                        {log.abstained ? (
                          <span className="text-rose-700 font-sans font-bold">Từ chối (Không trừ credit)</span>
                        ) : log.suggestedPrice != null ? (
                          <>
                            <div>{formatVND(log.suggestedPrice)}</div>
                            <div className="text-[10px] text-slate-500 font-normal">
                              {formatVND(log.fairPriceMin || 0)} - {formatVND(log.fairPriceMax || 0)}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-3 space-y-1">
                        <div>
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                            {getConfidenceLevelLabel(log.confidenceLevel)}
                            {log.confidenceScore != null ? ` (${log.confidenceScore}/100)` : ''}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {getPricingRegimeLabel(log.pricingRegime)}
                        </div>
                      </td>
                      <td className="p-3 text-[11px] text-slate-700">
                        <div>
                          Nội sàn: <strong>{log.comparableCount}</strong> · RAG: <strong>{log.benchmarkCount}</strong> · Web:{' '}
                          <strong>{log.webSourceCount}</strong>
                        </div>
                        {log.guardrailApplied && (
                          <span className="inline-block mt-0.5 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            Đã áp dụng Guardrail
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedAudit(log)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] cursor-pointer"
                          >
                            Xem bằng chứng
                          </button>
                          {!log.abstained && log.fairPriceMin != null && log.fairPriceMax != null && (
                            <button
                              type="button"
                              disabled={promotingId === log.estimateId}
                              onClick={() => void handlePromoteAudit(log.estimateId)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                              title="Lưu kết quả này thành chuẩn giá RAG Tầng 2"
                            >
                              {promotingId === log.estimateId ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <BookmarkPlus className="w-3 h-3" />
                              )}
                              <span>Lưu RAG</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">
                        Chưa có bản ghi kiểm toán định giá nào.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {auditTotal > 15 && (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={auditPage <= 0}
                onClick={() => setAuditPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Trang trước
              </button>
              <button
                type="button"
                disabled={(auditPage + 1) * 15 >= auditTotal}
                onClick={() => setAuditPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                Trang sau
              </button>
            </div>
          )}
        </div>
      )}

      {/* MODAL: ADD / EDIT MARKET REFERENCE */}
      {refModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h4 className="text-sm font-black text-slate-900">
                {editingRef ? 'Chỉnh sửa chuẩn giá tham chiếu RAG' : 'Thêm chuẩn giá tham chiếu RAG'}
              </h4>
              <button type="button" onClick={() => setRefModalOpen(false)} className="cursor-pointer p-1">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSaveReference} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Danh mục (tùy chọn)</label>
                  <select
                    value={formCategoryId}
                    onChange={(e) => {
                      setFormCategoryId(e.target.value);
                      setFormItemId('');
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  >
                    <option value="">-- Không giới hạn --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Loại sản phẩm / Item (tùy chọn)</label>
                  <select
                    value={formItemId}
                    onChange={(e) => setFormItemId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  >
                    <option value="">-- Theo từ khóa --</option>
                    {filteredItemsForForm.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Thương hiệu</label>
                  <input
                    type="text"
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    placeholder="VD: Daikin, La Pavoni..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tên dòng máy / Model *</label>
                  <input
                    type="text"
                    required
                    value={formModelKeyword}
                    onChange={(e) => setFormModelKeyword(e.target.value)}
                    placeholder="VD: Inverter 1HP FTKA"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Giá cũ tối thiểu (VND) *</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={formUsedMin}
                    onChange={(e) => setFormUsedMin(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Giá cũ tối đa (VND) *</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={formUsedMax}
                    onChange={(e) => setFormUsedMax(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Giá mới tham chiếu (VND)</label>
                  <input
                    type="number"
                    min={1000}
                    value={formNewPrice}
                    onChange={(e) => setFormNewPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chế độ định giá *</label>
                  <select
                    value={formRegime}
                    onChange={(e) => setFormRegime(e.target.value as ValuationPricingRegime)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  >
                    <option value="STANDARD_DEPRECIATION">Khấu hao chuẩn</option>
                    <option value="MARKET_INDEXED">Theo giá thị trường</option>
                    <option value="APPRECIATING_OR_COLLECTIBLE">Hàng sưu tầm / Có thể tăng giá</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Từ khóa tìm kiếm RAG</label>
                <input
                  type="text"
                  value={formSearchKeywords}
                  onChange={(e) => setFormSearchKeywords(e.target.value)}
                  placeholder="VD: may lanh daikin inverter 1hp 9000btu"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tên nguồn chứng thực *</label>
                  <input
                    type="text"
                    required
                    value={formSourceName}
                    onChange={(e) => setFormSourceName(e.target.value)}
                    placeholder="VD: Điện máy Xanh / Khảo sát Q4"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">URL nguồn tham chiếu</label>
                  <input
                    type="url"
                    value={formSourceUrl}
                    onChange={(e) => setFormSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú chuyên môn</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingRef}
                  className="px-4 py-2 rounded-xl bg-[#c34c36] text-white font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {savingRef && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Lưu chuẩn giá</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: BULK CSV IMPORT */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h4 className="text-sm font-black text-slate-900">Nhập nhanh Kho Chuẩn Giá RAG từ CSV</h4>
              <button type="button" onClick={() => setCsvModalOpen(false)} className="cursor-pointer p-1">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Định dạng cột: <code>brand,modelKeyword,usedPriceMin,usedPriceMax,newRetailPrice,pricingRegime,sourceName,sourceUrl,searchKeywords</code>
            </p>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 font-mono text-[11px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => void handleBulkImportCsv()}
                className="px-4 py-2 rounded-xl bg-[#c34c36] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {importingCsv && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Nhập vào kho RAG</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: AUDIT EVIDENCE DETAIL */}
      {selectedAudit && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[85vh] overflow-y-auto shadow-xl text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div>
                <h4 className="text-sm font-black text-slate-900">Chi tiết Bằng chứng Định giá AI</h4>
                <p className="text-[11px] text-slate-500">
                  {selectedAudit.listingTitle || selectedAudit.listingId} · Model: {selectedAudit.modelVersion || 'N/A'}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedAudit(null)} className="cursor-pointer p-1">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            {selectedAudit.evidenceSummary && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-medium">
                {selectedAudit.evidenceSummary}
              </div>
            )}
            {selectedAudit.guardrailNote && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                {selectedAudit.guardrailNote}
              </div>
            )}

            <div className="space-y-2">
              <div className="font-bold text-slate-800">
                Danh sách nguồn trích dẫn ({selectedAudit.evidences.length})
              </div>
              {selectedAudit.evidences.length === 0 ? (
                <p className="text-slate-500">Không có bản ghi nguồn chi tiết.</p>
              ) : (
                selectedAudit.evidences.map((ev, idx) => (
                  <div key={idx} className="p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-700">
                        {getEvidenceTierLabel(ev.sourceTier)}
                      </span>
                      <div className="font-bold text-slate-900">{ev.title}</div>
                      <div className="text-[11px] text-slate-500">{ev.sourceName}</div>
                      {ev.sourceUrl && (
                        <a
                          href={ev.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="truncate max-w-md">{ev.sourceUrl}</span>
                        </a>
                      )}
                    </div>
                    <div className="text-right font-mono font-bold text-slate-900 shrink-0">
                      {ev.priceMin != null && ev.priceMax != null && ev.priceMin !== ev.priceMax
                        ? `${formatVND(ev.priceMin)} - ${formatVND(ev.priceMax)}`
                        : ev.referencePrice != null
                          ? formatVND(ev.referencePrice)
                          : '—'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
