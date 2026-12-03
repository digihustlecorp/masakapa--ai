import { useEffect } from 'react';
import { Check, Info, X } from 'lucide-react';
import type { BasicPantryItem } from '../types/recipe';

interface PantryAssumptionsModalProps {
  isOpen: boolean;
  basicPantry: BasicPantryItem[];
  onClose: () => void;
  onToggleItem: (id: string) => void;
  onResetDefaults: () => void;
}

export function PantryAssumptionsModal({
  isOpen,
  basicPantry,
  onClose,
  onToggleItem,
  onResetDefaults,
}: PantryAssumptionsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pantry-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#24160E]/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#DECBB8] rounded-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E4D9CE] bg-[#FCFAF8] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Info className="w-5 h-5 text-[#5C3A21]" aria-hidden="true" />
            <h2 id="pantry-modal-title" className="text-base font-bold text-[#24160E]">
              Asumsi Bumbu Dasar Dapur
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan asumsi bumbu"
            className="p-1.5 rounded-lg text-[#734B2D] hover:bg-[#EDE4DC] hover:text-[#24160E] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-sm text-[#4D3120] leading-relaxed">
            Agar Anda tidak perlu mengetik ulang bahan-bahan pokok setiap kali mencari resep,{' '}
            <span className="font-semibold text-[#24160E]">Masak apa?</span> mengasumsikan
            bumbu dasar seperti garam, gula, minyak goreng, air, dan kecap sudah tersedia di
            dapur Anda. Jika asumsi tersebut tidak sesuai, silakan sesuaikan daftar di bawah ini:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {basicPantry.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggleItem(item.id)}
                aria-pressed={item.enabled}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 text-sm rounded-lg border text-left transition-colors cursor-pointer ${
                  item.enabled
                    ? 'bg-[#FCFAF8] border-[#CBBBA9] text-[#24160E] font-medium'
                    : 'bg-white border-[#E4D9CE] text-[#8B6142] line-through'
                }`}
              >
                <span
                  className={`w-4.5 h-4.5 rounded flex items-center justify-center border shrink-0 ${
                    item.enabled
                      ? 'bg-[#5C3A21] border-[#5C3A21] text-white'
                      : 'bg-white border-[#CBBBA9]'
                  }`}
                >
                  {item.enabled && <Check className="w-3 h-3" aria-hidden="true" />}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-[#E4D9CE] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onResetDefaults}
              className="text-xs font-semibold text-[#734B2D] hover:text-[#24160E] underline cursor-pointer"
            >
              Kembalikan Semua ke Tersedia
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg transition-colors cursor-pointer"
            >
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
