import { useEffect, useState } from 'react';
import { Loader2, X, ImageOff } from 'lucide-react';
import { fetchRealTimePhoto } from '@/src/lib/mediaStore';

interface PhotoPreviewModalProps {
  mediaId: string | null;
  title: string;
  onClose: () => void;
}

export function PhotoPreviewModal({ mediaId, title, onClose }: PhotoPreviewModalProps) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!mediaId) {
      setSrc(null);
      return;
    }
    let active = true;
    setLoading(true);
    fetchRealTimePhoto(mediaId)
      .then((url) => {
        if (active) setSrc(url);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mediaId]);

  if (!mediaId) return null;

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup foto"
            className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-900 min-h-[260px] flex items-center justify-center p-3">
          {loading ? (
            <Loader2 className="w-6 h-6 animate-spin text-brand-300" />
          ) : src ? (
            <img
              src={src}
              alt={title}
              className="w-full max-h-[70vh] object-contain rounded-lg"
            />
          ) : (
            <div className="text-center text-slate-400 space-y-2 py-8">
              <ImageOff className="w-8 h-8 mx-auto" />
              <p className="text-xs">Foto tidak tersedia atau sudah dihapus.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
