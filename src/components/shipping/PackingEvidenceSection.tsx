import React, { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, AlertTriangle, Loader2, Upload, Video } from 'lucide-react';
import { userReportService, videoService } from '../../services';
import { DisputeEvidenceThumbnail } from '../common/DisputeEvidenceThumbnail';
import {
  REPORT_EVIDENCE_IMAGE_MAX_MB,
  REPORT_EVIDENCE_MAX_FILES,
  REPORT_EVIDENCE_VIDEO_ACCEPT,
  REPORT_EVIDENCE_VIDEO_MAX_MB,
  REPORT_EVIDENCE_VIDEO_MAX_SECONDS,
  validateReportEvidenceFiles,
} from '../../utils/reportEvidenceLimits';

interface PackingEvidenceSectionProps {
  value: string[];
  onChange: (urls: string[]) => void;
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
  title?: string;
}

export const PACKING_EVIDENCE_WARNING_TEXT =
  'Vui lòng tải lên đầy đủ thông tin hình ảnh, video đóng gói trước khi tạo vận đơn. Nếu có xảy ra tranh chấp thì đây là bằng chứng để đối soát giữa hai bên. Vui lòng cung cấp đúng thông tin, nếu cung cấp sai thông tin thì mọi trách nhiệm sẽ thuộc về bên sai.';

interface MediaLightboxProps {
  media: { kind: 'IMAGE' | 'VIDEO'; src: string } | null;
  onClose: () => void;
}

const EvidenceLightbox: React.FC<MediaLightboxProps> = ({ media, onClose }) => {
  if (!media || typeof document === 'undefined') return null;
  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-w-4xl w-full bg-slate-950 rounded-2xl overflow-hidden shadow-2xl border border-white/10 p-3 flex flex-col items-center"
      >
        <div className="w-full flex items-center justify-between pb-2 px-1 text-white border-b border-white/10 mb-2">
          <span className="text-xs font-bold text-slate-200">
            {media.kind === 'VIDEO' ? 'Xem video đóng gói' : 'Xem ảnh đóng gói'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer text-xs flex items-center gap-1"
          >
            <span>Đóng</span>
            <span className="font-bold text-sm">×</span>
          </button>
        </div>
        <div className="w-full flex items-center justify-center max-h-[78vh] overflow-hidden rounded-xl bg-black/50">
          {media.kind === 'IMAGE' ? (
            <img src={media.src} alt="Bằng chứng đóng gói" className="max-h-[75vh] w-auto object-contain rounded-xl" />
          ) : (
            <video src={media.src} controls autoPlay playsInline className="max-h-[75vh] w-full rounded-xl object-contain" />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

interface PackingEvidenceGalleryProps {
  urls: string[];
  title?: string;
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string | null;
}

export const PackingEvidenceGallery: React.FC<PackingEvidenceGalleryProps> = ({
  urls,
  title,
  size = 'sm',
  subtitle,
}) => {
  const [previewMedia, setPreviewMedia] = useState<{ kind: 'IMAGE' | 'VIDEO'; src: string } | null>(null);
  if (!Array.isArray(urls) || urls.length === 0) return null;

  return (
    <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
      {(title || subtitle) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {title && (
            <span className="font-extrabold text-amber-950 flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>{title} ({urls.length})</span>
            </span>
          )}
          {subtitle && <span className="text-[10px] font-mono text-slate-500">{subtitle}</span>}
        </div>
      )}
      <div className="flex flex-wrap gap-2.5">
        {urls.map((url, idx) => (
          <DisputeEvidenceThumbnail
            key={`gallery-pack-${url}-${idx}`}
            url={url}
            idx={idx}
            size={size}
            labelPrefix="Bằng chứng đóng gói"
            onOpen={(view) => setPreviewMedia({ kind: view.kind, src: view.src })}
          />
        ))}
      </div>
      <EvidenceLightbox media={previewMedia} onClose={() => setPreviewMedia(null)} />
    </div>
  );
};

export const PackingEvidenceSection: React.FC<PackingEvidenceSectionProps> = ({
  value,
  onChange,
  onUploadingChange,
  disabled = false,
  title = 'Video & Hình ảnh đóng gói trước khi tạo vận đơn',
}) => {
  const inputId = useId();
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewMedia, setPreviewMedia] = useState<{ kind: 'IMAGE' | 'VIDEO'; src: string } | null>(null);

  const setUploadingState = (uploading: boolean) => {
    setIsUploading(uploading);
    onUploadingChange?.(uploading);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (disabled || !files || files.length === 0) return;

    setUploadingState(true);
    setErrorMsg(null);
    setUploadProgress(null);

    try {
      const accepted = await validateReportEvidenceFiles(Array.from(files), value.length, true);
      const nextUrls = [...value];
      for (const file of accepted) {
        if (file.type.startsWith('video/')) {
          setUploadProgress(0);
          const videoRes = await videoService.uploadVideoChunked(file, (pct) => {
            setUploadProgress(pct);
          });
          if (videoRes?.evidenceUrl) {
            nextUrls.push(videoRes.evidenceUrl);
          }
          setUploadProgress(null);
        } else {
          const imgRes = await userReportService.uploadEvidence(file);
          if (imgRes?.evidenceUrl) {
            nextUrls.push(imgRes.evidenceUrl);
          }
        }
      }
      onChange(nextUrls);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải lên ảnh hoặc video đóng gói.');
    } finally {
      setUploadingState(false);
      setUploadProgress(null);
      e.target.value = '';
    }
  };

  const handleRemove = (index: number) => {
    if (disabled || isUploading) return;
    onChange(value.filter((_, idx) => idx !== index));
  };

  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50/60 p-3.5 space-y-3 text-xs text-slate-800">
      {/* Warning notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-100/70 p-2.5 text-amber-950">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <p className="text-[11px] font-semibold leading-relaxed">{PACKING_EVIDENCE_WARNING_TEXT}</p>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
          <Video className="w-4 h-4 text-[#c34c36]" />
          <span>{title}</span>
          <span className="text-rose-600">*</span>
        </span>
        <span className="text-[10px] font-bold text-slate-500">
          {value.length}/{REPORT_EVIDENCE_MAX_FILES} tệp
        </span>
      </div>

      {errorMsg && (
        <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-[11px]">
          <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="border-2 border-dashed border-amber-300 hover:border-[#c34c36] rounded-xl p-3.5 text-center transition bg-white">
        <input
          id={inputId}
          type="file"
          multiple
          accept={`image/jpeg,image/png,image/webp,${REPORT_EVIDENCE_VIDEO_ACCEPT}`}
          onChange={handleFileChange}
          disabled={disabled || isUploading || value.length >= REPORT_EVIDENCE_MAX_FILES}
          className="hidden"
        />
        <label
          htmlFor={inputId}
          className={`flex flex-col items-center gap-1 ${disabled || isUploading || value.length >= REPORT_EVIDENCE_MAX_FILES
              ? 'opacity-50 cursor-not-allowed'
              : 'cursor-pointer'
            }`}
        >
          <Upload className="w-5 h-5 text-[#c34c36]" />
          <span className="font-bold text-slate-800 text-xs">
            Bấm để tải lên video hoặc ảnh đóng gói sản phẩm
          </span>
          <span className="text-[10px] text-slate-500">
            Ảnh JPG, PNG, WebP dưới {REPORT_EVIDENCE_IMAGE_MAX_MB} MB · Video MP4, WebM, MOV dưới{' '}
            {REPORT_EVIDENCE_VIDEO_MAX_MB} MB và {REPORT_EVIDENCE_VIDEO_MAX_SECONDS} giây
          </span>
        </label>
      </div>

      {isUploading && (
        <div className="p-2.5 bg-blue-50 border border-blue-200 text-blue-800 rounded-xl flex items-center gap-2 text-[11px]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
          <span className="font-medium">
            {uploadProgress != null
              ? uploadProgress >= 100
                ? 'Đang xử lý và lưu video đóng gói...'
                : `Đang tải video đóng gói lên máy chủ (${Math.round(uploadProgress)}%)...`
              : 'Đang tải ảnh bằng chứng đóng gói...'}
          </span>
        </div>
      )}

      {value.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-slate-500">
            <span className="font-bold text-emerald-800">Đã đính kèm {value.length} tệp bằng chứng đóng gói:</span>
            <span>Bấm để xem phóng to, bấm × để gỡ</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {value.map((url, idx) => (
              <DisputeEvidenceThumbnail
                key={`pack-${url}-${idx}`}
                url={url}
                idx={idx}
                size="sm"
                labelPrefix="Bằng chứng đóng gói"
                onOpen={(view) => setPreviewMedia({ kind: view.kind, src: view.src })}
                onRemove={() => handleRemove(idx)}
              />
            ))}
          </div>
        </div>
      )}

      <EvidenceLightbox media={previewMedia} onClose={() => setPreviewMedia(null)} />
    </div>
  );
};
