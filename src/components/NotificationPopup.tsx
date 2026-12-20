import { BellRing, X } from 'lucide-react';

export interface NotificationPopupData {
  id: number;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface NotificationPopupProps {
  data: NotificationPopupData | null;
  onDismiss: () => void;
}

export function NotificationPopup({ data, onDismiss }: NotificationPopupProps) {
  if (!data) return null;

  return (
    <div className="fixed top-3 left-3 right-3 sm:left-auto sm:right-5 sm:top-5 sm:w-[360px] z-[85] no-print animate-in fade-in slide-in-from-top-2 duration-200">
      <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-white/10 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-brand-500/20 text-cyan-300 flex items-center justify-center shrink-0">
          <BellRing className="w-5 h-5 animate-pulse" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="text-sm font-bold leading-snug">{data.title}</div>
          <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{data.body}</p>

          {data.actionLabel && data.onAction && (
            <button
              type="button"
              onClick={() => {
                data.onAction?.();
                onDismiss();
              }}
              className="mt-2.5 min-h-[32px] px-3 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold transition-colors"
            >
              {data.actionLabel}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup notifikasi"
          className="min-w-[28px] min-h-[28px] rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 flex items-center justify-center shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
