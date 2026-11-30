import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bold,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Columns2,
  Eye,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Monitor,
  PenLine,
  Plus,
  Quote,
  Redo2,
  Save,
  Send,
  Settings2,
  Smartphone,
  Strikethrough,
  Table2,
  Undo2,
} from 'lucide-react';
import {
  CreatePolicyDraftPayload,
  PolicyAudience,
  PolicyType,
  PolicyVersionDto,
  UpdatePolicyDraftPayload,
} from '../../../services/policyService';
import { PolicyDocumentView } from '../../policy/PolicyDocumentView';
import {
  ALL_POLICY_AUDIENCES,
  ALL_POLICY_TYPES,
  DEFAULT_AUDIENCE_FOR_TYPE,
  fromDatetimeLocalToIso,
  getPolicyAudienceLabel,
  getPolicyTypeLabel,
  suggestNextVersion,
  toDatetimeLocalValue,
} from './policyAdminHelpers';

export interface PolicyDraftEditorInitial {
  mode: 'create' | 'edit' | 'clone';
  sourceVersion?: PolicyVersionDto | null;
}

interface PolicyDraftEditorProps {
  initial: PolicyDraftEditorInitial;
  saving: boolean;
  onSaveDraft: (
    mode: 'create' | 'edit' | 'clone',
    draftId: string | null,
    payload: CreatePolicyDraftPayload | UpdatePolicyDraftPayload
  ) => Promise<PolicyVersionDto | null>;
  onRequestPublish: (savedDraft: PolicyVersionDto) => void;
  onRequestSchedule: (savedDraft: PolicyVersionDto) => void;
  onCancel: () => void;
}

interface EditorHeadingItem {
  level: 2 | 3;
  title: string;
  lineIndex: number;
  charOffset: number;
  charEnd: number;
  slug: string;
}

function slugifyHeading(text: string, index: number): string {
  const normalized = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized ? `sec-${index}-${normalized.slice(0, 48)}` : `sec-${index}`;
}

function extractEditorHeadings(markdown: string): EditorHeadingItem[] {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const items: EditorHeadingItem[] = [];
  let offset = 0;
  let allHeadingCounter = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const match = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (match) {
      allHeadingCounter++;
      const level = match[1].length;
      const headingText = match[2].trim();
      if (level === 2 || level === 3) {
        items.push({
          level,
          title: headingText,
          lineIndex: i,
          charOffset: offset,
          charEnd: offset + raw.length,
          slug: slugifyHeading(headingText, allHeadingCounter),
        });
      }
    }
    offset += raw.length + 1;
  }
  return items;
}

export const PolicyDraftEditor: React.FC<PolicyDraftEditorProps> = ({
  initial,
  saving,
  onSaveDraft,
  onRequestPublish,
  onRequestSchedule,
  onCancel,
}) => {
  const src = initial.sourceVersion || null;
  const isEditingExisting = initial.mode === 'edit' && Boolean(src?.id);

  const [policyType, setPolicyType] = useState<PolicyType>(src?.policyType || 'TERMS_OF_SERVICE');
  const [audience, setAudience] = useState<PolicyAudience>(
    src?.audience || DEFAULT_AUDIENCE_FOR_TYPE[src?.policyType || 'TERMS_OF_SERVICE']
  );
  const [language, setLanguage] = useState<string>(src?.language || 'vi');
  const [version, setVersion] = useState<string>(
    initial.mode === 'clone'
      ? suggestNextVersion(src?.version)
      : initial.mode === 'edit'
        ? src?.version || ''
        : '1.0.0'
  );
  const [title, setTitle] = useState<string>(src?.title || '');
  const [changeSummary, setChangeSummary] = useState<string>(
    initial.mode === 'edit' ? src?.changeSummary || '' : ''
  );
  const [effectiveAtLocal, setEffectiveAtLocal] = useState<string>(
    initial.mode === 'edit' ? toDatetimeLocalValue(src?.effectiveAt) : ''
  );
  const [mandatoryAcceptance, setMandatoryAcceptance] = useState<boolean>(
    src?.mandatoryAcceptance ?? true
  );
  const [requiresReacceptance, setRequiresReacceptance] = useState<boolean>(
    (src?.mandatoryAcceptance ?? true) ? (src?.requiresReacceptance ?? true) : false
  );
  const [contentMarkdown, setContentMarkdown] = useState<string>(src?.contentMarkdown || '');
  const [lockVersion, setLockVersion] = useState<number | null>(
    isEditingExisting ? (src?.lockVersion ?? null) : null
  );
  const [activeDraftId, setActiveDraftId] = useState<string | null>(
    isEditingExisting ? src?.id || null : null
  );

  // Clean workspace controls
  const [settingsOpen, setSettingsOpen] = useState<boolean>(initial.mode === 'create');
  const [showToc, setShowToc] = useState<boolean>(true);
  const [activeHeadingLine, setActiveHeadingLine] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<'edit' | 'split' | 'preview'>('edit');
  const [previewDevice, setPreviewDevice] = useState<'web' | 'mobile'>('web');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Undo / Redo history for Markdown content
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const s = initial.sourceVersion || null;
    const editing = initial.mode === 'edit' && Boolean(s?.id);
    const nextType: PolicyType = s?.policyType || 'TERMS_OF_SERVICE';
    setPolicyType(nextType);
    setAudience(s?.audience || DEFAULT_AUDIENCE_FOR_TYPE[nextType]);
    setLanguage(s?.language || 'vi');
    setVersion(
      initial.mode === 'clone'
        ? suggestNextVersion(s?.version)
        : editing
          ? s?.version || ''
          : '1.0.0'
    );
    setTitle(s?.title || '');
    setChangeSummary(editing ? s?.changeSummary || '' : '');
    setEffectiveAtLocal(editing ? toDatetimeLocalValue(s?.effectiveAt) : '');
    const mand = s?.mandatoryAcceptance ?? true;
    setMandatoryAcceptance(mand);
    setRequiresReacceptance(mand ? (s?.requiresReacceptance ?? true) : false);
    setContentMarkdown(s?.contentMarkdown || '');
    setLockVersion(editing ? (s?.lockVersion ?? null) : null);
    setActiveDraftId(editing ? s?.id || null : null);
    setSettingsOpen(initial.mode === 'create');
    setActiveHeadingLine(null);
    setUndoStack([]);
    setRedoStack([]);
    setValidationError(null);
  }, [initial]);

  const headings = useMemo(() => extractEditorHeadings(contentMarkdown), [contentMarkdown]);
  const totalLines = useMemo(
    () => Math.max(1, contentMarkdown.replace(/\r\n/g, '\n').split('\n').length),
    [contentMarkdown]
  );

  const updateMarkdownWithHistory = (nextValue: string) => {
    setUndoStack((prev) => [...prev.slice(-40), contentMarkdown]);
    setRedoStack([]);
    setContentMarkdown(nextValue);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-40), contentMarkdown]);
    setContentMarkdown(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-40), contentMarkdown]);
    setContentMarkdown(next);
  };

  const handleJumpToHeading = (item: EditorHeadingItem) => {
    setActiveHeadingLine(item.lineIndex);

    // Scroll textarea directly to the heading line and select it
    const el = textareaRef.current;
    if (el && viewMode !== 'preview') {
      el.focus();
      el.setSelectionRange(item.charOffset, item.charEnd);
      const ratio = item.lineIndex / totalLines;
      const targetScroll = Math.max(0, ratio * el.scrollHeight - 72);
      el.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }

    // Also scroll preview pane to matching heading if visible
    if (viewMode !== 'edit' && previewContainerRef.current) {
      const targetEl = previewContainerRef.current.querySelector<HTMLElement>(`#${CSS.escape(item.slug)}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handleCursorMove = () => {
    const el = textareaRef.current;
    if (!el || headings.length === 0) return;
    const cursorPos = el.selectionStart;
    let matched: number | null = null;
    for (const h of headings) {
      if (h.charOffset <= cursorPos) {
        matched = h.lineIndex;
      } else {
        break;
      }
    }
    setActiveHeadingLine(matched);
  };

  const handleAppendNewSection = () => {
    const h2Count = headings.filter((h) => h.level === 2).length;
    const sectionHeader = `## ĐIỀU ${h2Count + 1}. TIÊU ĐỀ MỤC MỚI`;
    const prefix = contentMarkdown.trim().length > 0 ? '\n\n' : '';
    const snippet = `${prefix}${sectionHeader}\n\nNhập nội dung quy định tại đây...\n`;
    const startOffset = contentMarkdown.length + prefix.length;
    updateMarkdownWithHistory(`${contentMarkdown}${snippet}`);
    if (viewMode === 'preview') {
      setViewMode('edit');
    }
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(startOffset, startOffset + sectionHeader.length);
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      }
    });
  };

  const applyMarkdownTransform = (
    prefix: string,
    suffix = '',
    placeholder = 'Nội dung'
  ) => {
    const el = textareaRef.current;
    if (!el) {
      updateMarkdownWithHistory(`${contentMarkdown}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = contentMarkdown.slice(start, end) || placeholder;
    const nextValue =
      contentMarkdown.slice(0, start) +
      prefix +
      selected +
      suffix +
      contentMarkdown.slice(end);
    updateMarkdownWithHistory(nextValue);
    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const insertLinePrefix = (linePrefix: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      updateMarkdownWithHistory(`${contentMarkdown}\n${linePrefix}${placeholder}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = contentMarkdown.slice(start, end) || placeholder;
    const needsLeadingNewline = start > 0 && contentMarkdown[start - 1] !== '\n';
    const insertion = `${needsLeadingNewline ? '\n' : ''}${linePrefix}${selected}`;
    const nextValue =
      contentMarkdown.slice(0, start) + insertion + contentMarkdown.slice(end);
    updateMarkdownWithHistory(nextValue);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + insertion.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const insertTableSnippet = () => {
    const snippet =
      '\n| Hạng mục | Quy định áp dụng | Ghi chú |\n| --- | --- | --- |\n| Mục 1 | Mô tả quy định | Chi tiết |\n';
    applyMarkdownTransform(snippet, '', '');
  };

  const handleMandatoryToggle = (checked: boolean) => {
    setMandatoryAcceptance(checked);
    if (!checked) {
      setRequiresReacceptance(false);
    }
  };

  const handlePolicyTypeChange = (nextType: PolicyType) => {
    setPolicyType(nextType);
    if (!activeDraftId) {
      setAudience(DEFAULT_AUDIENCE_FOR_TYPE[nextType]);
    }
  };

  const validateForm = (): string | null => {
    if (!version.trim()) return 'Vui lòng nhập số phiên bản (ví dụ: 1.1.0).';
    if (!/^[A-Za-z0-9._-]{1,32}$/.test(version.trim())) {
      return 'Số phiên bản chỉ được chứa chữ cái, số, dấu chấm, gạch ngang hoặc gạch dưới (tối đa 32 ký tự).';
    }
    if (!title.trim()) return 'Vui lòng nhập tiêu đề tài liệu.';
    if (!contentMarkdown.trim()) return 'Vui lòng nhập nội dung điều khoản bằng Markdown.';
    if (/<script\b|javascript:|on\w+\s*=/i.test(contentMarkdown)) {
      return 'Nội dung không được chứa mã thực thi hoặc liên kết không an toàn (script, javascript:, inline event handler).';
    }
    if (!mandatoryAcceptance && requiresReacceptance) {
      return 'Cấu hình mâu thuẫn: không thể bật "Yêu cầu đồng ý lại" khi điều khoản không bắt buộc chấp thuận.';
    }
    return null;
  };

  const persistDraft = async (): Promise<PolicyVersionDto | null> => {
    const err = validateForm();
    if (err) {
      setValidationError(err);
      setSettingsOpen(true);
      return null;
    }
    setValidationError(null);
    const effectiveIso = fromDatetimeLocalToIso(effectiveAtLocal);

    if (activeDraftId) {
      const updatePayload: UpdatePolicyDraftPayload = {
        title: title.trim(),
        version: version.trim(),
        contentMarkdown,
        changeSummary: changeSummary.trim() || null,
        audience,
        language,
        mandatoryAcceptance,
        requiresReacceptance: mandatoryAcceptance ? requiresReacceptance : false,
        effectiveAt: effectiveIso,
        lockVersion,
      };
      const saved = await onSaveDraft('edit', activeDraftId, updatePayload);
      if (saved) {
        setActiveDraftId(saved.id);
        setLockVersion(saved.lockVersion ?? null);
      }
      return saved;
    }

    const createPayload: CreatePolicyDraftPayload = {
      policyType,
      audience,
      language,
      title: title.trim(),
      version: version.trim(),
      contentMarkdown,
      changeSummary: changeSummary.trim() || null,
      mandatoryAcceptance,
      requiresReacceptance: mandatoryAcceptance ? requiresReacceptance : false,
      effectiveAt: effectiveIso,
      cloneFromVersionId: initial.mode === 'clone' ? src?.id || null : null,
    };
    const saved = await onSaveDraft(initial.mode, null, createPayload);
    if (saved) {
      setActiveDraftId(saved.id);
      setLockVersion(saved.lockVersion ?? null);
    }
    return saved;
  };

  const handleSaveAndAction = async (action: 'save' | 'publish' | 'schedule') => {
    const saved = await persistDraft();
    if (!saved) return;
    if (action === 'publish') {
      onRequestPublish(saved);
    } else if (action === 'schedule') {
      onRequestSchedule(saved);
    }
  };

  const livePreviewPolicy: PolicyVersionDto = useMemo(
    () => ({
      id: activeDraftId || 'draft-live-preview',
      policyType,
      audience,
      language,
      title: title.trim() || '(Chưa nhập tiêu đề)',
      version: version.trim() || '0.0.0',
      contentMarkdown,
      contentHash: src?.contentHash || '',
      changeSummary: changeSummary.trim() || null,
      status: 'DRAFT',
      mandatoryAcceptance,
      requiresReacceptance: mandatoryAcceptance ? requiresReacceptance : false,
      publishedAt: null,
      effectiveAt: fromDatetimeLocalToIso(effectiveAtLocal),
      updatedAt: new Date().toISOString(),
    }),
    [
      activeDraftId,
      policyType,
      audience,
      language,
      title,
      version,
      contentMarkdown,
      src?.contentHash,
      changeSummary,
      mandatoryAcceptance,
      requiresReacceptance,
      effectiveAtLocal,
    ]
  );

  let h2Number = 0;

  return (
    <div className="space-y-4">
      {/* Compact Editor Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:text-[#24263e] hover:bg-slate-50 transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại</span>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-[#24263e] truncate">
                {activeDraftId
                  ? `Bản nháp v${version || '---'}`
                  : initial.mode === 'clone' && src
                    ? `Bản nháp mới từ v${src.version}`
                    : 'Soạn thảo phiên bản mới'}
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-600">
                {getPolicyTypeLabel(policyType)}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600">
                {getPolicyAudienceLabel(audience)}
              </span>
            </div>
          </div>
        </div>

        {/* View Mode & TOC Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowToc((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
              showToc
                ? 'border-[#24263e]/30 bg-[#24263e]/5 text-[#24263e]'
                : 'border-slate-200 bg-white text-slate-500 hover:text-[#24263e]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Mục lục ({headings.filter((h) => h.level === 2).length})</span>
          </button>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/70 p-0.5 text-xs font-bold">
            {(
              [
                { id: 'edit', label: 'Soạn thảo', icon: PenLine },
                { id: 'split', label: 'Chia đôi', icon: Columns2 },
                { id: 'preview', label: 'Xem trước', icon: Eye },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition cursor-pointer ${
                    viewMode === m.id
                      ? 'bg-white text-[#24263e] shadow-2xs'
                      : 'text-slate-500 hover:text-[#24263e]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {viewMode !== 'edit' && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/70 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setPreviewDevice('web')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition cursor-pointer ${
                  previewDevice === 'web'
                    ? 'bg-[#c34c36] text-white'
                    : 'text-slate-500 hover:text-[#24263e]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Web</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition cursor-pointer ${
                  previewDevice === 'mobile'
                    ? 'bg-[#c34c36] text-white'
                    : 'text-slate-500 hover:text-[#24263e]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Mobile</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Metadata & Consent Config Card */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setSettingsOpen((prev) => !prev)}
          className="w-full px-4 py-3 bg-[#faf8f5] hover:bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-left transition cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Settings2 className="w-4 h-4 text-[#c34c36] shrink-0" />
            <span className="text-xs font-extrabold text-[#24263e]">
              Thông tin phiên bản & Cấu hình chấp thuận
            </span>
            <span className="text-[11px] text-slate-500 font-medium truncate">
              · v{version || '---'} · {title.trim() || 'Chưa có tiêu đề'} ·{' '}
              {mandatoryAcceptance
                ? requiresReacceptance
                  ? 'Bắt buộc đồng ý lại'
                  : 'Bắt buộc đồng ý'
                : 'Chỉ thông báo'}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 shrink-0">
            <span>{settingsOpen ? 'Thu gọn' : 'Mở cấu hình'}</span>
            {settingsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {settingsOpen && (
          <div className="p-4 border-t border-slate-200 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Loại tài liệu *
                </label>
                <select
                  value={policyType}
                  onChange={(e) => handlePolicyTypeChange(e.target.value as PolicyType)}
                  disabled={Boolean(activeDraftId)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e] disabled:bg-slate-50 disabled:text-slate-500"
                >
                  {ALL_POLICY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {getPolicyTypeLabel(t)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Đối tượng áp dụng *
                </label>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as PolicyAudience)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e]"
                >
                  {ALL_POLICY_AUDIENCES.map((a) => (
                    <option key={a} value={a}>
                      {getPolicyAudienceLabel(a)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Ngôn ngữ *
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e]"
                >
                  <option value="vi">Tiếng Việt (vi)</option>
                  <option value="en">English (en)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Số phiên bản *
                </label>
                <input
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="VD: 1.1.0"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-[#24263e] focus:outline-none focus:border-[#c34c36]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Tiêu đề tài liệu *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Điều khoản sử dụng và Quy chế hoạt động SecondLife"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e] focus:outline-none focus:border-[#c34c36]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Ngày hiệu lực dự kiến (tùy chọn)
                </label>
                <input
                  type="datetime-local"
                  value={effectiveAtLocal}
                  onChange={(e) => setEffectiveAtLocal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#24263e]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Tóm tắt thay đổi (hiển thị khi yêu cầu người dùng xác nhận lại)
              </label>
              <input
                type="text"
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="Mô tả ngắn gọn những điểm cập nhật chính của phiên bản này..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-[#24263e] focus:outline-none focus:border-[#c34c36]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#faf8f5] border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mandatoryAcceptance}
                  onChange={(e) => handleMandatoryToggle(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-[#c34c36] focus:ring-[#c34c36] cursor-pointer shrink-0"
                />
                <div>
                  <div className="text-xs font-bold text-[#24263e]">
                    Bắt buộc người dùng chấp thuận
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Chưa đồng ý thì không thể thực hiện các thao tác nghiệp vụ trong phạm vi áp dụng.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-xl border ${
                  mandatoryAcceptance
                    ? 'bg-[#faf8f5] border-slate-200 cursor-pointer'
                    : 'bg-slate-100/80 border-slate-200 opacity-65 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  checked={mandatoryAcceptance ? requiresReacceptance : false}
                  disabled={!mandatoryAcceptance}
                  onChange={(e) => setRequiresReacceptance(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-[#c34c36] focus:ring-[#c34c36] disabled:cursor-not-allowed cursor-pointer shrink-0"
                />
                <div>
                  <div className="text-xs font-bold text-[#24263e]">
                    Yêu cầu người dùng cũ đồng ý lại
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Tài khoản đã đồng ý bản cũ cũng sẽ phải xác nhận lại phiên bản mới này.
                  </p>
                </div>
              </label>
            </div>

            {!mandatoryAcceptance && (
              <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  "Yêu cầu người dùng cũ đồng ý lại" tự động tắt vì điều khoản đang ở chế độ chỉ thông báo.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Workspace: Sticky TOC Sidebar + Editor / Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Sticky Table of Contents (Mục lục) — just like Preview! */}
        {showToc && (
          <aside className="lg:col-span-3 lg:sticky lg:top-4 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#faf8f5] border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#24263e]">
                <List className="w-3.5 h-3.5 text-[#c34c36]" />
                <span>Mục lục tài liệu</span>
              </div>
              <span className="text-[10.5px] font-bold text-slate-400">
                {headings.length} mục
              </span>
            </div>

            <div className="p-2 max-h-[520px] overflow-y-auto space-y-0.5">
              {headings.length === 0 ? (
                <div className="px-2.5 py-6 text-center text-[11px] text-slate-400 space-y-1">
                  <p className="font-semibold text-slate-500">Chưa có mục lục</p>
                  <p>Dùng tiêu đề <code className="px-1 py-0.5 rounded bg-slate-100 font-mono">##</code> để tự tạo mục lục điều khoản.</p>
                </div>
              ) : (
                headings.map((h) => {
                  if (h.level === 2) h2Number += 1;
                  const isActive = activeHeadingLine === h.lineIndex;
                  return (
                    <button
                      key={`${h.lineIndex}-${h.slug}`}
                      type="button"
                      onClick={() => handleJumpToHeading(h)}
                      className={`w-full text-left rounded-lg transition cursor-pointer flex items-start gap-1.5 ${
                        h.level === 2 ? 'px-2.5 py-1.5 text-[11.5px] font-bold' : 'pl-6 pr-2.5 py-1 text-[11px] font-medium'
                      } ${
                        isActive
                          ? 'bg-[#c34c36]/10 text-[#c34c36]'
                          : h.level === 2
                            ? 'text-[#24263e] hover:bg-slate-100'
                            : 'text-slate-500 hover:bg-slate-50 hover:text-[#24263e]'
                      }`}
                    >
                      {h.level === 2 && (
                        <span className="text-[10px] font-mono text-slate-400 mt-0.5 shrink-0">
                          {h2Number}.
                        </span>
                      )}
                      <span className="line-clamp-2 leading-snug">{h.title}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-2 border-t border-slate-100 bg-[#faf8f5]/60">
              <button
                type="button"
                onClick={handleAppendNewSection}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 bg-white text-[11px] font-bold text-[#24263e] hover:border-[#c34c36] hover:text-[#c34c36] transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm điều mục mới</span>
              </button>
            </div>
          </aside>
        )}

        {/* Right Main Area: Editor and/or Preview */}
        <div className={showToc ? 'lg:col-span-9' : 'lg:col-span-12'}>
          <div
            className={
              viewMode === 'split'
                ? 'grid grid-cols-1 xl:grid-cols-2 gap-4 items-start'
                : 'space-y-4'
            }
          >
            {/* Markdown Editor Pane */}
            {viewMode !== 'preview' && (
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-2xs">
                {/* Light, Clean Markdown Toolbar */}
                <div className="px-3 py-2 bg-[#faf8f5] border-b border-slate-200 flex flex-wrap items-center gap-1 text-slate-600">
                  <button
                    type="button"
                    onClick={() => insertLinePrefix('## ', 'ĐIỀU MỚI')}
                    title="Tiêu đề mục lớn (H2 - Hiện trong Mục lục)"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Heading2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertLinePrefix('### ', 'Mục con')}
                    title="Tiêu đề mục con (H3)"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Heading3 className="w-4 h-4" />
                  </button>
                  <span className="w-px h-4 bg-slate-200 mx-0.5" />
                  <button
                    type="button"
                    onClick={() => applyMarkdownTransform('**', '**', 'chữ đậm')}
                    title="In đậm"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Bold className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMarkdownTransform('*', '*', 'chữ nghiêng')}
                    title="In nghiêng"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Italic className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMarkdownTransform('~~', '~~', 'gạch ngang')}
                    title="Gạch ngang"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Strikethrough className="w-4 h-4" />
                  </button>
                  <span className="w-px h-4 bg-slate-200 mx-0.5" />
                  <button
                    type="button"
                    onClick={() => insertLinePrefix('- ', 'Nội dung danh sách')}
                    title="Danh sách gạch đầu dòng"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertLinePrefix('1. ', 'Nội dung đánh số')}
                    title="Danh sách đánh số"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <ListOrdered className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertLinePrefix('> ', 'Ghi chú quan trọng')}
                    title="Ghi chú nổi bật"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Quote className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMarkdownTransform('[', '](https://secondlife.vn)', 'Liên kết')}
                    title="Chèn liên kết an toàn"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Link2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={insertTableSnippet}
                    title="Chèn bảng"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] transition cursor-pointer"
                  >
                    <Table2 className="w-4 h-4" />
                  </button>
                  <span className="w-px h-4 bg-slate-200 mx-0.5" />
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    title="Hoàn tác"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] disabled:opacity-35 transition cursor-pointer"
                  >
                    <Undo2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    title="Làm lại"
                    className="p-1.5 rounded-lg hover:bg-white hover:text-[#24263e] disabled:opacity-35 transition cursor-pointer"
                  >
                    <Redo2 className="w-4 h-4" />
                  </button>
                  <span className="ml-auto text-[11px] text-slate-400 font-semibold pr-1">
                    {contentMarkdown.length.toLocaleString('vi-VN')} ký tự
                  </span>
                </div>

                <textarea
                  ref={textareaRef}
                  value={contentMarkdown}
                  onChange={(e) => updateMarkdownWithHistory(e.target.value)}
                  onClick={handleCursorMove}
                  onKeyUp={handleCursorMove}
                  rows={24}
                  placeholder="Soạn thảo nội dung điều khoản bằng Markdown. Dùng ## cho tiêu đề điều mục lớn để tự động tạo Mục lục bên trái..."
                  className="w-full p-5 font-mono text-[13px] leading-relaxed text-[#24263e] bg-white focus:outline-none resize-y min-h-[540px]"
                />
              </div>
            )}

            {/* Live Preview Pane */}
            {viewMode !== 'edit' && (
              <div
                ref={previewContainerRef}
                className="rounded-2xl border border-slate-200 bg-[#faf8f5] p-4 min-h-[540px] max-h-[680px] overflow-y-auto"
              >
                {previewDevice === 'mobile' ? (
                  <div className="mx-auto w-[390px] max-w-full rounded-[2rem] border-8 border-[#24263e] bg-[#faf8f5] shadow-lg overflow-hidden">
                    <div className="h-5 bg-[#24263e] flex items-center justify-center">
                      <div className="w-16 h-1 rounded-full bg-white/25" />
                    </div>
                    <div className="p-3 max-h-[560px] overflow-y-auto">
                      <PolicyDocumentView policy={livePreviewPolicy} compact />
                    </div>
                  </div>
                ) : (
                  <PolicyDocumentView policy={livePreviewPolicy} compact={viewMode === 'split' || showToc} />
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Validation Error */}
      {validationError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Clean Sticky Action Footer */}
      <div className="sticky bottom-0 z-10 px-4 py-3 rounded-2xl bg-white/95 backdrop-blur border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
        >
          Hủy
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSaveAndAction('save')}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#24263e] hover:bg-[#35385a] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{activeDraftId ? 'Lưu bản nháp' : 'Tạo bản nháp'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveAndAction('schedule')}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-900 text-xs font-bold transition cursor-pointer"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Đặt lịch</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveAndAction('publish')}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#c34c36] hover:bg-[#a93f2b] disabled:opacity-50 text-white text-xs font-extrabold transition cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Xuất bản ngay</span>
          </button>
        </div>
      </div>
    </div>
  );
};
