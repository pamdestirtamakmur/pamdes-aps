import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed top-14 lg:top-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold shadow-lg inline-flex items-center gap-2 whitespace-nowrap no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode Offline — Menampilkan data tersimpan</span>
    </div>
  );
}
