import React, { useEffect, useState } from 'react';
import {
  Shield,
  Save,
  RefreshCw,
  Search,
  History,
  Unlock,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  AdminBuyerTrustSummaryResponse,
  BuyerAbuseEventResponse,
  BuyerAntiSpamPolicyResponse,
  BuyerRiskLevel,
  UpdateBuyerAntiSpamPolicyRequest,
  buyerAntiSpamService,
  getBuyerAbuseEventLabel,
  getBuyerRiskLevelLabel,
} from '../../services/buyerAntiSpamService';

function formatTime(iso?: string | null): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const AdminBuyerAntiSpamPanel: React.FC = () => {
  const [policy, setPolicy] = useState<BuyerAntiSpamPolicyResponse | null>(null);
  const [form, setForm] = useState<UpdateBuyerAntiSpamPolicyRequest>({
    maxPendingBankTransferOrders: 2,
    maxUnpaidInspectionRequests: 3,
    maxUnpaidAcceptedNegotiations: 3,
    rateLimitMaxActions: 10,
    rateLimitWindowMinutes: 10,
    cooldownViolationThreshold: 3,
    cooldownWindowHours: 24,
    cooldownDurationHours: 24,
  });
  const [policyLoading, setPolicyLoading] = useState(false);
  const [policySaving, setPolicySaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [profiles, setProfiles] = useState<AdminBuyerTrustSummaryResponse[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(0);
  const [riskFilter, setRiskFilter] = useState<BuyerRiskLevel | ''>('');
  const [cooldownOnly, setCooldownOnly] = useState(false);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [listLoading, setListLoading] = useState(false);

  const [eventsModalUser, setEventsModalUser] = useState<AdminBuyerTrustSummaryResponse | null>(null);
  const [events, setEvents] = useState<BuyerAbuseEventResponse[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  const [clearModalUser, setClearModalUser] = useState<AdminBuyerTrustSummaryResponse | null>(null);
  const [clearReason, setClearReason] = useState('');
  const [clearing, setClearing] = useState(false);

  const loadPolicy = async () => {
    setPolicyLoading(true);
    try {
      const data = await buyerAntiSpamService.getAdminPolicy();
      setPolicy(data);
      setForm({
        maxPendingBankTransferOrders: data.maxPendingBankTransferOrders,
        maxUnpaidInspectionRequests: data.maxUnpaidInspectionRequests,
        maxUnpaidAcceptedNegotiations: data.maxUnpaidAcceptedNegotiations,
        rateLimitMaxActions: data.rateLimitMaxActions,
        rateLimitWindowMinutes: data.rateLimitWindowMinutes,
        cooldownViolationThreshold: data.cooldownViolationThreshold,
        cooldownWindowHours: data.cooldownWindowHours,
        cooldownDurationHours: data.cooldownDurationHours,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải cấu hình chống spam.' });
    } finally {
      setPolicyLoading(false);
    }
  };

  const loadProfiles = async (targetPage = page) => {
    setListLoading(true);
    try {
      const res = await buyerAntiSpamService.listAdminBuyerTrust({
        riskLevel: riskFilter,
        cooldownOnly,
        flaggedOnly,
        q: searchQuery,
        page: targetPage,
        size: 10,
      });
      setProfiles(res.content || []);
      setTotalElements(res.totalElements || 0);
      setTotalPages(res.totalPages || 0);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải danh sách uy tín người mua.' });
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    loadPolicy();
  }, []);

  useEffect(() => {
    loadProfiles(page);
  }, [page, riskFilter, cooldownOnly, flaggedOnly]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicySaving(true);
    setNotice(null);
    try {
      const updated = await buyerAntiSpamService.updateAdminPolicy(form);
      setPolicy(updated);
      setNotice({ type: 'success', text: 'Đã lưu cấu hình chống spam & giới hạn giao dịch thành công.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Lưu cấu hình thất bại.' });
    } finally {
      setPolicySaving(false);
    }
  };

  const handleOpenEvents = async (user: AdminBuyerTrustSummaryResponse) => {
    setEventsModalUser(user);
    setEventsLoading(true);
    try {
      const res = await buyerAntiSpamService.getAdminBuyerEvents(user.userId, 0, 20);
      setEvents(res.content || []);
    } catch {
      setEvents([]);
    } finally {
      setEventsLoading(false);
    }
  };

  const handleClearCooldown = async () => {
    if (!clearModalUser || !clearReason.trim()) return;
    setClearing(true);
    setNotice(null);
    try {
      await buyerAntiSpamService.clearBuyerCooldown(clearModalUser.userId, clearReason.trim());
      setNotice({ type: 'success', text: `Đã gỡ hạn chế tạm thời cho ${clearModalUser.email}.` });
      setClearModalUser(null);
      setClearReason('');
      await loadProfiles(page);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể gỡ hạn chế.' });
    } finally {
      setClearing(false);
    }
  };

  const numField = (
    label: string,
    key: keyof UpdateBuyerAntiSpamPolicyRequest,
    min: number,
    max: number,
    helper: string
  ) => (
    <div className="space-y-1">
      <label className="block text-xs font-bold text-slate-700">{label}</label>
      <input
        type="number"
        min={min}
        max={max}
        value={form[key]}
        onChange={(e) =>
          setForm((prev) => ({
            ...prev,
            [key]: Math.max(min, Math.min(max, Number(e.target.value) || min)),
          }))
        }
        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:border-[#c34c36]"
      />
      <p className="text-[11px] text-slate-500">{helper}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#24263e] flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#c34c36]" />
            <span>Chống Spam Giữ Hàng & Uy Tín Người Mua</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Cấu hình ngưỡng chống spam theo thời gian thực (lưu DB) và giám sát tài khoản người mua có dấu hiệu bỏ thanh toán.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            loadPolicy();
            loadProfiles(page);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Tải lại dữ liệu</span>
        </button>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Block 1: Configurable Policy Thresholds */}
      <form
        onSubmit={handleSavePolicy}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-2xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-black text-[#24263e]">1. Cấu hình ngưỡng giới hạn (áp dụng toàn sàn)</h3>
            <p className="text-[11px] text-slate-500">
              Cập nhật lần cuối: {formatTime(policy?.updatedAt)}
            </p>
          </div>
          <button
            type="submit"
            disabled={policySaving || policyLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a83c28] text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{policySaving ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {numField(
            'Tối đa đơn VietQR chờ',
            'maxPendingBankTransferOrders',
            1,
            20,
            'Số đơn chuyển khoản chưa thanh toán đồng thời mỗi Buyer.'
          )}
          {numField(
            'Tối đa yêu cầu kiểm định chờ phí',
            'maxUnpaidInspectionRequests',
            1,
            20,
            'Số yêu cầu kiểm định chưa đóng phí đồng thời mỗi Buyer.'
          )}
          {numField(
            'Tối đa chốt giá chưa thanh toán',
            'maxUnpaidAcceptedNegotiations',
            1,
            20,
            'Số thỏa thuận ACCEPTED chưa thanh toán đồng thời mỗi Buyer.'
          )}
          {numField(
            'Số lượt thao tác tối đa (Rate Limit)',
            'rateLimitMaxActions',
            1,
            100,
            'Tổng lượt đặt đơn, trả giá, yêu cầu kiểm định trong cửa sổ thời gian.'
          )}
          {numField(
            'Cửa sổ Rate Limit (phút)',
            'rateLimitWindowMinutes',
            1,
            120,
            'Khoảng thời gian tính tần suất thao tác (phút).'
          )}
          {numField(
            'Ngưỡng vi phạm kích hoạt Cooldown',
            'cooldownViolationThreshold',
            1,
            20,
            'Số lần quá hạn thanh toán để tự động hạn chế tạm thời.'
          )}
          {numField(
            'Cửa sổ tính vi phạm (giờ)',
            'cooldownWindowHours',
            1,
            168,
            'Khoảng thời gian cộng dồn số lần quá hạn thanh toán.'
          )}
          {numField(
            'Thời lượng Cooldown (giờ)',
            'cooldownDurationHours',
            1,
            168,
            'Thời gian tạm khóa VietQR/thương lượng/kiểm định (vẫn mua bằng Ví).'
          )}
        </div>
      </form>

      {/* Block 2: Buyer Trust & Cooldown Monitoring */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-[#24263e]">
              2. Giám sát Uy tín & Cooldown Người mua ({totalElements})
            </h3>
            <p className="text-[11px] text-slate-500">
              Hiển thị dữ liệu thật từ hệ thống theo dõi vi phạm quá hạn thanh toán.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setPage(0);
                    loadProfiles(0);
                  }
                }}
                placeholder="Tìm theo email hoặc họ tên..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#24263e]"
              />
            </div>
            <select
              value={riskFilter}
              onChange={(e) => {
                setPage(0);
                setRiskFilter(e.target.value as BuyerRiskLevel | '');
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
            >
              <option value="">Tất cả mức rủi ro</option>
              <option value="HIGH_RISK">Rủi ro cao</option>
              <option value="WATCH">Cần theo dõi</option>
              <option value="NORMAL">Bình thường</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={cooldownOnly}
                onChange={(e) => {
                  setPage(0);
                  setCooldownOnly(e.target.checked);
                }}
              />
              <span>Đang Cooldown</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={flaggedOnly}
                onChange={(e) => {
                  setPage(0);
                  setFlaggedOnly(e.target.checked);
                }}
              />
              <span>Bị gắn cờ</span>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <th className="py-2.5 pr-3">Người mua</th>
                <th className="py-2.5 px-3">Điểm uy tín</th>
                <th className="py-2.5 px-3">Mức rủi ro</th>
                <th className="py-2.5 px-3">Quá hạn / Hoàn tất</th>
                <th className="py-2.5 px-3">Trạng thái Cooldown</th>
                <th className="py-2.5 pl-3 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {listLoading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Đang tải danh sách...
                  </td>
                </tr>
              ) : profiles.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Chưa có tài khoản nào phát sinh ghi nhận rủi ro phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                profiles.map((p) => (
                  <tr key={p.userId} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3">
                      <div className="font-bold text-slate-900">{p.fullName || 'Chưa cập nhật tên'}</div>
                      <div className="text-[11px] text-slate-500">{p.email}</div>
                    </td>
                    <td className="py-3 px-3 font-black text-slate-900">{p.trustScore}/100</td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          p.riskLevel === 'HIGH_RISK'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : p.riskLevel === 'WATCH'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {getBuyerRiskLevelLabel(p.riskLevel)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-700">
                      <span className="font-bold text-rose-700">{p.totalPaymentExpirations}</span> quá hạn /{' '}
                      <span className="font-bold text-emerald-700">{p.totalCompletedOrders}</span> hoàn tất
                    </td>
                    <td className="py-3 px-3">
                      {p.cooldownActive ? (
                        <div>
                          <span className="inline-flex px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-bold">
                            Hạn chế đến {formatTime(p.cooldownUntil)}
                          </span>
                          {p.cooldownReason && (
                            <div className="text-[10px] text-slate-500 mt-0.5 max-w-[220px] truncate">
                              {p.cooldownReason}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">Tài khoản bình thường</span>
                      )}
                    </td>
                    <td className="py-3 pl-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEvents(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Lịch sử</span>
                        </button>
                        {(p.cooldownActive || p.fraudFlagged) && (
                          <button
                            type="button"
                            onClick={() => {
                              setClearModalUser(p);
                              setClearReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Gỡ hạn chế</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-3 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              Trước
            </button>
            <span className="text-xs text-slate-600 font-semibold">
              Trang {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-slate-200 text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              Sau
            </button>
          </div>
        )}
      </div>

      {/* Events History Modal */}
      {eventsModalUser && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[80vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-black text-slate-900">Lịch sử vi phạm & điểm uy tín</h4>
                <p className="text-xs text-slate-500">{eventsModalUser.email}</p>
              </div>
              <button type="button" onClick={() => setEventsModalUser(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-2.5 text-xs">
              {eventsLoading ? (
                <div className="py-6 text-center text-slate-400">Đang tải lịch sử...</div>
              ) : events.length === 0 ? (
                <div className="py-6 text-center text-slate-400">Chưa có sự kiện nào được ghi nhận.</div>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{getBuyerAbuseEventLabel(ev.eventType)}</span>
                      <span
                        className={`font-black ${
                          ev.scoreDelta < 0
                            ? 'text-rose-600'
                            : ev.scoreDelta > 0
                              ? 'text-emerald-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {ev.scoreDelta > 0 ? `+${ev.scoreDelta}` : ev.scoreDelta} điểm
                      </span>
                    </div>
                    {ev.note && <p className="text-[11px] text-slate-600">{ev.note}</p>}
                    <div className="text-[10px] text-slate-400">{formatTime(ev.createdAt)}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clear Cooldown Modal */}
      {clearModalUser && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-slate-900">Gỡ hạn chế tạm thời</h4>
              <button type="button" onClick={() => setClearModalUser(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Xác nhận gỡ Cooldown & cờ cảnh báo cho tài khoản <strong>{clearModalUser.email}</strong>.
            </p>
            <textarea
              rows={3}
              value={clearReason}
              onChange={(e) => setClearReason(e.target.value)}
              placeholder="Nhập lý do gỡ hạn chế (bắt buộc để lưu vết kiểm toán)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#24263e]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearModalUser(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={clearing || !clearReason.trim()}
                onClick={handleClearCooldown}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {clearing ? 'Đang xử lý...' : 'Xác nhận gỡ hạn chế'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
