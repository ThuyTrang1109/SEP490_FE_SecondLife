import React, { useState } from 'react';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import type { ReportExportFormat } from '../../services/adminReportExportService';
import { dialogService } from '../../utils/dialogService';
import type { Language } from '../../types';

interface ReportExportButtonsProps {
  onExport: (format: ReportExportFormat) => Promise<void>;
  lang?: Language;
  disabled?: boolean;
  compact?: boolean;
  csvLabel?: string;
  excelLabel?: string;
}

export const ReportExportButtons: React.FC<ReportExportButtonsProps> = ({
  onExport,
  lang = 'vi',
  disabled = false,
  compact = false,
  csvLabel,
  excelLabel,
}) => {
  const [exportingFormat, setExportingFormat] = useState<ReportExportFormat | null>(null);

  const handleTrigger = async (format: ReportExportFormat) => {
    if (exportingFormat || disabled) return;
    setExportingFormat(format);
    try {
      await onExport(format);
    } catch (err: any) {
      const fallback = lang === 'vi'
        ? `Không thể xuất báo cáo ${format.toUpperCase()}.`
        : `Could not export ${format.toUpperCase()} report.`;
      await dialogService.alert(err?.message || fallback, {
        title: lang === 'vi' ? 'Lỗi xuất báo cáo' : 'Export Error',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const sizeClasses = compact
    ? 'h-8 px-2.5 rounded-lg text-[11px]'
    : 'px-3.5 py-2 rounded-xl text-xs';

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <button
        type="button"
        onClick={() => void handleTrigger('csv')}
        disabled={disabled || exportingFormat !== null}
        className={`${sizeClasses} border border-[#24263e]/20 bg-white hover:bg-slate-50 text-[#24263e] font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs disabled:opacity-50 whitespace-nowrap`}
        title={lang === 'vi' ? 'Tải xuống file CSV từ Backend' : 'Download CSV from Backend'}
      >
        {exportingFormat === 'csv' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#c34c36]" />
        ) : (
          <Download className="w-3.5 h-3.5 text-[#c34c36]" />
        )}
        <span>{csvLabel || (lang === 'vi' ? 'Xuất CSV' : 'Export CSV')}</span>
      </button>

      <button
        type="button"
        onClick={() => void handleTrigger('xlsx')}
        disabled={disabled || exportingFormat !== null}
        className={`${sizeClasses} bg-[#c34c36] hover:bg-[#a83e2b] text-white font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs disabled:opacity-50 whitespace-nowrap`}
        title={lang === 'vi' ? 'Tải xuống file Excel (.xlsx) từ Backend' : 'Download Excel (.xlsx) from Backend'}
      >
        {exportingFormat === 'xlsx' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <FileSpreadsheet className="w-3.5 h-3.5" />
        )}
        <span>{excelLabel || (lang === 'vi' ? 'Xuất Excel' : 'Export Excel')}</span>
      </button>
    </div>
  );
};
