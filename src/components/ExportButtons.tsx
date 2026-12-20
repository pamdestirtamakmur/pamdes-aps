import { FileSpreadsheet, FileText } from 'lucide-react';

interface ExportButtonsProps {
  onExcel: () => void;
  onPdf: () => void;
  compact?: boolean;
  excelLabel?: string;
  pdfLabel?: string;
}

export function ExportButtons({
  onExcel,
  onPdf,
  compact = false,
  excelLabel = 'Excel',
  pdfLabel = 'PDF',
}: ExportButtonsProps) {
  const btnHeight = compact ? 'min-h-[34px] px-2.5 text-[11px]' : 'min-h-[38px] px-3 text-xs';

  return (
    <div className="inline-flex items-center gap-1.5 no-print">
      <button
        type="button"
        onClick={onExcel}
        className={`${btnHeight} rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-semibold inline-flex items-center gap-1.5 transition-colors`}
      >
        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
        <span>{excelLabel}</span>
      </button>
      <button
        type="button"
        onClick={onPdf}
        className={`${btnHeight} rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white font-semibold inline-flex items-center gap-1.5 transition-colors`}
      >
        <FileText className="w-3.5 h-3.5 shrink-0" />
        <span>{pdfLabel}</span>
      </button>
    </div>
  );
}
