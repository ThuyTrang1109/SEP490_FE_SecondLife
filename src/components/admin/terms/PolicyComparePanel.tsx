import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Columns2,
  GitCompare,
  Loader2,
  MinusCircle,
  PlusCircle,
  Rows3,
} from 'lucide-react';
import {
  PolicyDiffLineDto,
  PolicyVersionCompareDto,
  PolicyVersionSummaryDto,
  policyService,
} from '../../../services/policyService';
import {
  getPolicyAudienceLabel,
  getPolicyStatusLabel,
  getPolicyTypeLabel,
} from './policyAdminHelpers';

interface PolicyComparePanelProps {
  versions: PolicyVersionSummaryDto[];
  initialFromId?: string;
  initialToId?: string;
}

export const PolicyComparePanel: React.FC<PolicyComparePanelProps> = ({
  versions,
  initialFromId,
  initialToId,
}) => {
  const [fromId, setFromId] = useState<string>(initialFromId || '');
  const [toId, setToId] = useState<string>(initialToId || '');
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>('unified');
  const [showUnchanged, setShowUnchanged] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PolicyVersionCompareDto | null>(null);

  useEffect(() => {
    if (initialFromId) setFromId(initialFromId);
    if (initialToId) setToId(initialToId);
  }, [initialFromId, initialToId]);

  useEffect(() => {
    if (!fromId && !toId && versions.length >= 2) {
      setToId(versions[0].id);
      setFromId(versions[1].id);
    }
  }, [versions, fromId, toId]);

  const handleCompare = async (srcId = fromId, dstId = toId) => {
    if (!srcId || !dstId) {
      setError('Vui lòng chọn cả Phiên bản gốc và Phiên bản đích để so sánh.');
      return;
    }
    if (srcId === dstId) {
      setError('Vui lòng chọn 2 phiên bản khác nhau.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await policyService.compareVersions(srcId, dstId);
      setResult(data);
    } catch (err: any) {
      setError(err?.message || 'Không thể so sánh 2 phiên bản này.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialFromId && initialToId && initialFromId !== initialToId) {
      void handleCompare(initialFromId, initialToId);
    }
  }, [initialFromId, initialToId]);

  const rawLines: PolicyDiffLineDto[] = useMemo(() => {
    if (!result) return [];
    return Array.isArray(result.lines)
      ? result.lines
      : Array.isArray(result.diffLines)
        ? result.diffLines
        : [];
  }, [result]);

  const displayedLines = useMemo(() => {
    if (showUnchanged) return rawLines;
    return rawLines.filter((line) => line.type !== 'UNCHANGED');
  }, [rawLines, showUnchanged]);

  const splitRows = useMemo(() => {
    const rows: { left: PolicyDiffLineDto | null; right: PolicyDiffLineDto | null }[] = [];
    let i = 0;
    while (i < displayedLines.length) {
      const current = displayedLines[i];
      if (current.type === 'UNCHANGED') {
        rows.push({ left: current, right: current });
        i++;
      } else if (current.type === 'REMOVED') {
        const next = displayedLines[i + 1];
        if (next && next.type === 'ADDED') {
          rows.push({ left: current, right: next });
          i += 2;
        } else {
          rows.push({ left: current, right: null });
          i++;
        }
      } else {
        rows.push({ left: null, right: current });
        i++;
      }
    }
    return rows;
  }, [displayedLines]);

  const handleSwap = () => {
    const prevFrom = fromId;
    setFromId(toId);
    setToId(prevFrom);
  };

  const renderVersionOption = (v: PolicyVersionSummaryDto) =>
    `${getPolicyTypeLabel(v.policyType)} | v${v.version} (${getPolicyStatusLabel(v.status)}) - ${getPolicyAudienceLabel(v.audience)}`;

  return (
    <div className="space-y-4">
      {/* Selector Bar */}
      <div className="p-4 rounded-xl bg-[#faf8f5] border border-slate-200 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5">
            <label className="block text-xs font-extrabold text-[#24263e] mb-1">
              Phiên bản gốc (From Version)
            </label>
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#24263e]"
            >
              <option value="">-- Chọn phiên bản gốc --</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {renderVersionOption(v)}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1 flex justify-center">
            <button
              type="button"
              onClick={handleSwap}
              title="Hoán đổi 2 phiên bản"
              className="p-2 rounded-lg border border-slate-300 bg-white text-[#24263e] hover:bg-slate-100 transition cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-5">
            <label className="block text-xs font-extrabold text-[#24263e] mb-1">
              Phiên bản đích (To Version)
            </label>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#24263e]"
            >
              <option value="">-- Chọn phiên bản đích --</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {renderVersionOption(v)}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1">
            <button
              type="button"
              onClick={() => void handleCompare()}
              disabled={loading || !fromId || !toId}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#c34c36] hover:bg-[#a93f2b] disabled:opacity-50 text-white text-xs font-extrabold transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitCompare className="w-4 h-4" />}
              <span className="lg:hidden xl:inline">So sánh</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!result && !loading && !error && (
        <div className="p-10 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
          <GitCompare className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-[#24263e]">Chọn hai phiên bản để so sánh thay đổi từng dòng</p>
          <p className="text-xs text-slate-500">
            Hệ thống tính toán diff từng dòng (LCS) giữa hai phiên bản bất kỳ kể cả bản nháp, đang hiệu lực hoặc đã lưu trữ.
          </p>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          {/* Diff Stats & Display Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-white border border-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold">
                <PlusCircle className="w-3.5 h-3.5" />
                <span>+{result.addedLines} dòng thêm</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 font-extrabold">
                <MinusCircle className="w-3.5 h-3.5" />
                <span>-{result.removedLines} dòng xóa</span>
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-bold">
                {result.unchangedLines} dòng giữ nguyên
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showUnchanged}
                  onChange={(e) => setShowUnchanged(e.target.checked)}
                  className="rounded text-[#c34c36] focus:ring-[#c34c36]"
                />
                <span>Hiện dòng không đổi</span>
              </label>

              <div className="inline-flex rounded-lg border border-slate-200 bg-[#faf8f5] p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setDiffMode('unified')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                    diffMode === 'unified' ? 'bg-[#24263e] text-white' : 'text-slate-600'
                  }`}
                >
                  <Rows3 className="w-3.5 h-3.5" />
                  <span>Unified</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDiffMode('split')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                    diffMode === 'split' ? 'bg-[#24263e] text-white' : 'text-slate-600'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span>Song song</span>
                </button>
              </div>
            </div>
          </div>

          {/* Diff Viewer */}
          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
            <div className="px-4 py-2.5 bg-[#24263e] text-white text-xs font-bold flex flex-wrap items-center justify-between gap-2">
              <span>
                Gốc: v{result.fromVersion?.version} ({result.fromVersion?.title})
              </span>
              <span>
                Đích: v{result.toVersion?.version} ({result.toVersion?.title})
              </span>
            </div>

            {displayedLines.length === 0 ? (
              <div className="p-8 text-center text-xs font-semibold text-slate-500">
                Không có sự khác biệt nội dung giữa hai phiên bản đã chọn.
              </div>
            ) : diffMode === 'unified' ? (
              <div className="overflow-x-auto max-h-[600px] overflow-y-auto font-mono text-xs">
                <table className="w-full border-collapse">
                  <tbody>
                    {displayedLines.map((line, idx) => {
                      const fromNo = line.fromLineNumber ?? line.oldLineNumber ?? '';
                      const toNo = line.toLineNumber ?? line.newLineNumber ?? '';
                      const rowClass =
                        line.type === 'ADDED'
                          ? 'bg-emerald-50 text-emerald-950'
                          : line.type === 'REMOVED'
                            ? 'bg-rose-50 text-rose-950'
                            : 'bg-white text-slate-700';
                      const marker = line.type === 'ADDED' ? '+' : line.type === 'REMOVED' ? '-' : ' ';
                      return (
                        <tr key={idx} className={`border-b border-slate-100 ${rowClass}`}>
                          <td className="w-11 px-2 py-1 text-right text-[11px] text-slate-400 select-none border-r border-slate-200/70">
                            {fromNo}
                          </td>
                          <td className="w-11 px-2 py-1 text-right text-[11px] text-slate-400 select-none border-r border-slate-200/70">
                            {toNo}
                          </td>
                          <td className="w-6 px-1.5 py-1 text-center font-black select-none">
                            {marker}
                          </td>
                          <td className="px-2.5 py-1 whitespace-pre-wrap break-words">
                            {line.content}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[600px] overflow-y-auto font-mono text-xs">
                <table className="w-full border-collapse table-fixed">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                      <th className="w-11 px-2 py-1.5 text-right text-[11px]">#</th>
                      <th className="w-1/2 px-2.5 py-1.5 text-left font-sans text-xs font-extrabold border-r border-slate-200">
                        v{result.fromVersion?.version} (Gốc)
                      </th>
                      <th className="w-11 px-2 py-1.5 text-right text-[11px]">#</th>
                      <th className="w-1/2 px-2.5 py-1.5 text-left font-sans text-xs font-extrabold">
                        v{result.toVersion?.version} (Đích)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {splitRows.map((row, idx) => (
                      <tr key={idx} className="border-b border-slate-100 align-top">
                        <td className="px-2 py-1 text-right text-[11px] text-slate-400 select-none bg-slate-50/50">
                          {row.left ? (row.left.fromLineNumber ?? row.left.oldLineNumber ?? '') : ''}
                        </td>
                        <td
                          className={`px-2.5 py-1 whitespace-pre-wrap break-words border-r border-slate-200 ${
                            row.left?.type === 'REMOVED'
                              ? 'bg-rose-50 text-rose-950'
                              : row.left
                                ? 'bg-white text-slate-700'
                                : 'bg-slate-50/70'
                          }`}
                        >
                          {row.left?.content ?? ''}
                        </td>
                        <td className="px-2 py-1 text-right text-[11px] text-slate-400 select-none bg-slate-50/50">
                          {row.right ? (row.right.toLineNumber ?? row.right.newLineNumber ?? '') : ''}
                        </td>
                        <td
                          className={`px-2.5 py-1 whitespace-pre-wrap break-words ${
                            row.right?.type === 'ADDED'
                              ? 'bg-emerald-50 text-emerald-950'
                              : row.right
                                ? 'bg-white text-slate-700'
                                : 'bg-slate-50/70'
                          }`}
                        >
                          {row.right?.content ?? ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
