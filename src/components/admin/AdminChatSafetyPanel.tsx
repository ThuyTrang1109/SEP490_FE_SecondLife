import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Save,
  RefreshCw,
  Search,
  Unlock,
  AlertTriangle,
  CheckCircle2,
  Lock,
  X,
} from 'lucide-react';
import {
  AdminChatSafetySummaryResponse,
  AdminChatSafetyViolationResponse,
  AdminChatUserSafetyStateResponse,
  ChatSafetyPolicyResponse,
  UpdateChatSafetyPolicyRequest,
  chatSafetyService,
  formatRemainingCountdown,
  getChatViolationLabel,
} from '../../services/chatSafetyService';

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

const VIOLATION_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả nhóm vi phạm' },
  { value: 'PHONE_NUMBER_DETECTED', label: 'Số điện thoại / ngụy trang SĐT' },
  { value: 'BANK_ACCOUNT_DETECTED', label: 'Số tài khoản / chuyển khoản ngoài' },
  { value: 'SOCIAL_LINK_OR_HANDLE_DETECTED', label: 'Link ngoài / mạng xã hội' },
  { value: 'OFF_PLATFORM_TRANSACTION_INTENT', label: 'Lôi kéo giao dịch ngoài sàn' },
  { value: 'SPLIT_MESSAGE_BYPASS', label: 'Tách nhỏ qua nhiều tin nhắn' },
];

export const AdminChatSafetyPanel: React.FC = () => {
  const [policy, setPolicy] = useState<ChatSafetyPolicyResponse | null>(null);
  const [form, setForm] = useState<UpdateChatSafetyPolicyRequest>({
    enabled: true,
    maxStrikesBeforeMute: 3,
    strikeWindowMinutes: 60,
    muteDurationMinutes: 15,
    splitMessageCheckEnabled: true,
    splitMessageHistoryCount: 4,
    splitMessageWindowMinutes: 5,
  });
  const [policySaving, setPolicySaving] = useState(false);
  const [summary, setSummary] = useState<AdminChatSafetySummaryResponse | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [violations, setViolations] = useState<AdminChatSafetyViolationResponse[]>([]);
  const [violationTotal, setViolationTotal] = useState(0);
  const [violationPage, setViolationPage] = useState(0);
  const [violationPages, setViolationPages] = useState(0);
  const [violationCodeFilter, setViolationCodeFilter] = useState('');
  const [violationSearch, setViolationSearch] = useState('');
  const [violationsLoading, setViolationsLoading] = useState(false);

  const [users, setUsers] = useState<AdminChatUserSafetyStateResponse[]>([]);
  const [mutedOnly, setMutedOnly] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);

  const [unmuteTarget, setUnmuteTarget] = useState<AdminChatUserSafetyStateResponse | null>(null);
  const [unmuteReason, setUnmuteReason] = useState('');
  const [unmuting, setUnmuting] = useState(false);

  const loadPolicyAndSummary = async () => {
    try {
      const [pol, sum] = await Promise.all([
        chatSafetyService.getAdminPolicy(),
        chatSafetyService.getAdminSummary(),
      ]);
      setPolicy(pol);
      setForm({
        enabled: pol.enabled,
        maxStrikesBeforeMute: pol.maxStrikesBeforeMute,
        strikeWindowMinutes: pol.strikeWindowMinutes,
        muteDurationMinutes: pol.muteDurationMinutes,
        splitMessageCheckEnabled: pol.splitMessageCheckEnabled,
        splitMessageHistoryCount: pol.splitMessageHistoryCount,
        splitMessageWindowMinutes: pol.splitMessageWindowMinutes,
      });
      setSummary(sum);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải cấu hình giám sát chat.' });
    }
  };

  const loadViolations = async (targetPage = violationPage) => {
    setViolationsLoading(true);
    try {
      const data = await chatSafetyService.listAdminViolations({
        violationCode: violationCodeFilter || undefined,
        search: violationSearch || undefined,
        page: targetPage,
        size: 15,
      });
      setViolations(data.content || []);
      setViolationTotal(data.totalElements || 0);
      setViolationPages(data.totalPages || 0);
      setViolationPage(data.number || 0);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải nhật ký chặn chat.' });
    } finally {
      setViolationsLoading(false);
    }
  };

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const data = await chatSafetyService.listAdminUsers({
        mutedOnly,
        page: 0,
        size: 30,
      });
      setUsers(data.content || []);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể tải danh sách tài khoản vi phạm.' });
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    void loadPolicyAndSummary();
    void loadViolations(0);
    void loadUsers();
  }, []);

  useEffect(() => {
    void loadViolations(0);
  }, [violationCodeFilter]);

  useEffect(() => {
    void loadUsers();
  }, [mutedOnly]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicySaving(true);
    setNotice(null);
    try {
      const updated = await chatSafetyService.updateAdminPolicy(form);
      setPolicy(updated);
      setNotice({ type: 'success', text: 'Đã lưu cấu hình chống giao dịch ngoài sàn trong chat.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Lưu cấu hình thất bại.' });
    } finally {
      setPolicySaving(false);
    }
  };

  const handleConfirmUnmute = async () => {
    if (!unmuteTarget) return;
    setUnmuting(true);
    setNotice(null);
    try {
      await chatSafetyService.unmuteAdminUser(
        unmuteTarget.userId,
        unmuteReason.trim() || 'Quản trị viên mở khóa gửi tin nhắn thủ công'
      );
      setNotice({ type: 'success', text: `Đã mở khóa chat cho ${unmuteTarget.fullName || unmuteTarget.email}.` });
      setUnmuteTarget(null);
      setUnmuteReason('');
      await Promise.all([loadUsers(), loadPolicyAndSummary()]);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Không thể mở khóa tài khoản.' });
    } finally {
      setUnmuting(false);
    }
  };

  const topViolationEntry = summary?.countByViolationCode
    ? Object.entries(summary.countByViolationCode).sort((a, b) => b[1] - a[1])[0]
    : null;

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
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
          <button type="button" onClick={() => setNotice(null)} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tổng tin bị chặn</p>
          <p className="text-2xl font-black text-[#24263e] mt-1">{summary?.totalViolations ?? 0}</p>
        </div>
        <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Vi phạm 24 giờ qua</p>
          <p className="text-2xl font-black text-amber-900 mt-1">{summary?.violationsLast24Hours ?? 0}</p>
        </div>
        <div className="p-4 rounded-xl border border-red-200 bg-red-50/60">
          <p className="text-[11px] font-bold uppercase tracking-wider text-red-700">Đang tạm khóa chat</p>
          <p className="text-2xl font-black text-red-900 mt-1">{summary?.activeMutedUsers ?? 0}</p>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 bg-white">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Nhóm phổ biến nhất</p>
          <p className="text-xs font-bold text-[#24263e] mt-2 line-clamp-2">
            {topViolationEntry ? `${getChatViolationLabel(topViolationEntry[0])} (${topViolationEntry[1]})` : 'Chưa có dữ liệu'}
          </p>
        </div>
      </div>

      {/* Configurable Policy Form */}
      <form onSubmit={handleSavePolicy} className="p-5 rounded-xl border border-slate-200 bg-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#24263e] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#c34c36]" />
              Cấu hình Chính sách Chặn Giao Dịch Ngoài Sàn trong Chat
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cập nhật lần cuối: {formatTime(policy?.updatedAt)}
            </p>
          </div>
          <button
            type="submit"
            disabled={policySaving}
            className="px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a93d29] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {policySaving ? 'Đang lưu...' : 'Lưu chính sách'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
              className="w-4 h-4 accent-[#c34c36]"
            />
            <div>
              <span className="block text-xs font-bold text-[#24263e]">Bật bộ quét chống giao dịch ngoài sàn</span>
              <span className="block text-[11px] text-slate-500">Chặn tức thì SĐT, STK, link MXH, né dấu</span>
            </div>
          </label>

          <label className="block">
            <span className="block text-xs font-bold text-slate-700 mb-1">Số lần vi phạm trước khi tạm khóa</span>
            <input
              type="number"
              min={1}
              max={20}
              value={form.maxStrikesBeforeMute}
              onChange={(e) => setForm((f) => ({ ...f, maxStrikesBeforeMute: Number(e.target.value) || 1 }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-bold text-slate-700 mb-1">Khung thời gian tính vi phạm (phút)</span>
            <input
              type="number"
              min={5}
              max={1440}
              value={form.strikeWindowMinutes}
              onChange={(e) => setForm((f) => ({ ...f, strikeWindowMinutes: Number(e.target.value) || 5 }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-bold text-slate-700 mb-1">Thời lượng tạm khóa gửi tin (phút)</span>
            <input
              type="number"
              min={1}
              max={1440}
              value={form.muteDurationMinutes}
              onChange={(e) => setForm((f) => ({ ...f, muteDurationMinutes: Number(e.target.value) || 1 }))}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
            />
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={form.splitMessageCheckEnabled}
              onChange={(e) => setForm((f) => ({ ...f, splitMessageCheckEnabled: e.target.checked }))}
              className="w-4 h-4 accent-[#c34c36]"
            />
            <div>
              <span className="block text-xs font-bold text-[#24263e]">Bật quét ghép nhiều tin nhắn liên tiếp</span>
              <span className="block text-[11px] text-slate-500">Chặn tách nhỏ SĐT/STK thành nhiều tin</span>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="block text-xs font-bold text-slate-700 mb-1">Số tin ghép</span>
              <input
                type="number"
                min={1}
                max={10}
                value={form.splitMessageHistoryCount}
                onChange={(e) => setForm((f) => ({ ...f, splitMessageHistoryCount: Number(e.target.value) || 1 }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-slate-700 mb-1">Cửa sổ (phút)</span>
              <input
                type="number"
                min={1}
                max={60}
                value={form.splitMessageWindowMinutes}
                onChange={(e) => setForm((f) => ({ ...f, splitMessageWindowMinutes: Number(e.target.value) || 1 }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
              />
            </label>
          </div>
        </div>
      </form>

      {/* Flagged / Muted Users */}
      <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#24263e] flex items-center gap-2">
            <Lock className="w-4 h-4 text-red-600" />
            Tài khoản vi phạm & đang bị tạm khóa chat ({users.length})
          </h3>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={mutedOnly}
                onChange={(e) => setMutedOnly(e.target.checked)}
                className="accent-[#c34c36]"
              />
              Chỉ xem đang bị khóa
            </label>
            <button
              type="button"
              onClick={() => void loadUsers()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <th className="py-2 pr-3">Người dùng</th>
                <th className="py-2 px-3">Trạng thái</th>
                <th className="py-2 px-3">Vi phạm gần đây / Tổng</th>
                <th className="py-2 px-3">Lỗi gần nhất</th>
                <th className="py-2 pl-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Chưa có tài khoản nào vi phạm an toàn chat.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.userId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3">
                      <div className="font-bold text-[#24263e]">{u.fullName || '--'}</div>
                      <div className="text-[11px] text-slate-500">{u.email || u.userId}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {u.muted ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold text-[11px]">
                          Đang khóa ({formatRemainingCountdown(u.remainingMuteSeconds)})
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          Bình thường
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-700">
                      {u.recentViolationCount} / {u.totalViolations}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-700 font-medium">{getChatViolationLabel(u.lastViolationCode)}</div>
                      <div className="text-[11px] text-slate-400">{formatTime(u.lastViolationAt)}</div>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {u.muted ? (
                        <button
                          type="button"
                          onClick={() => setUnmuteTarget(u)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Mở khóa chat
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">--</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Violation Audit Log */}
      <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#24263e]">
              Nhật ký tin nhắn bị chặn ({violationTotal})
            </h3>
            <p className="text-[11px] text-slate-500">
              Hiển thị nguyên văn tin bị chặn cùng chuỗi chuẩn hóa / số đã giải mã để kiểm toán.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={violationCodeFilter}
              onChange={(e) => setViolationCodeFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
            >
              {VIOLATION_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={violationSearch}
                onChange={(e) => setViolationSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadViolations(0)}
                placeholder="Tìm email, nội dung, số..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-52"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadViolations(0)}
              className="px-3 py-1.5 rounded-lg bg-[#24263e] text-white text-xs font-semibold cursor-pointer"
            >
              Lọc
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <th className="py-2 pr-3">Thời gian</th>
                <th className="py-2 px-3">Người gửi</th>
                <th className="py-2 px-3">Nhóm vi phạm</th>
                <th className="py-2 px-3">Nội dung gốc bị chặn</th>
                <th className="py-2 px-3">Chuỗi giải mã / mẫu bắt được</th>
                <th className="py-2 pl-3 text-right">Cảnh báo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {violationsLoading ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">Đang tải nhật ký...</td>
                </tr>
              ) : violations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">Chưa ghi nhận tin nhắn vi phạm nào.</td>
                </tr>
              ) : (
                violations.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600">{formatTime(v.createdAt)}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#24263e]">{v.senderName || '--'}</div>
                      <div className="text-[11px] text-slate-500">{v.senderEmail || v.senderId}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-red-50 text-red-800 font-bold text-[11px]">
                        {getChatViolationLabel(v.violationCode)}
                      </span>
                      <div className="text-[11px] text-slate-500 mt-0.5">{v.ruleLabel}</div>
                    </td>
                    <td className="py-2.5 px-3 max-w-xs">
                      <p className="text-slate-800 break-words">{v.originalExcerpt}</p>
                    </td>
                    <td className="py-2.5 px-3 max-w-xs">
                      {v.detectedPattern && (
                        <span className="inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 mb-1">
                          {v.detectedPattern}
                        </span>
                      )}
                      {v.normalizedExcerpt && (
                        <p className="text-[11px] text-slate-500 break-words">{v.normalizedExcerpt}</p>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <span className={`font-bold ${v.mutedUntil ? 'text-red-700' : 'text-amber-700'}`}>
                        Lần {v.strikeNumber}
                      </span>
                      {v.mutedUntil && (
                        <div className="text-[10px] text-red-600 font-semibold">Đã tạm khóa</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {violationPages > 1 && (
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={violationPage <= 0}
              onClick={() => void loadViolations(violationPage - 1)}
              className="px-3 py-1 rounded-lg border border-slate-200 text-xs disabled:opacity-40 cursor-pointer"
            >
              Trang trước
            </button>
            <span className="text-xs text-slate-600">
              Trang {violationPage + 1} / {violationPages}
            </span>
            <button
              type="button"
              disabled={violationPage + 1 >= violationPages}
              onClick={() => void loadViolations(violationPage + 1)}
              className="px-3 py-1 rounded-lg border border-slate-200 text-xs disabled:opacity-40 cursor-pointer"
            >
              Trang sau
            </button>
          </div>
        )}
      </div>

      {/* Unmute Modal */}
      {unmuteTarget && (
        <div className="fixed inset-0 z-[130] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <h4 className="text-sm font-bold text-[#24263e]">
              Mở khóa gửi tin nhắn cho {unmuteTarget.fullName || unmuteTarget.email}
            </h4>
            <textarea
              rows={3}
              value={unmuteReason}
              onChange={(e) => setUnmuteReason(e.target.value)}
              placeholder="Nhập lý do mở khóa (ví dụ: đã xác minh cảnh báo nhầm)..."
              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnmuteTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={unmuting}
                onClick={() => void handleConfirmUnmute()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {unmuting ? 'Đang mở khóa...' : 'Xác nhận mở khóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
