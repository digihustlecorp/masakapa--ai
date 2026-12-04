import { ChefHat } from 'lucide-react';

export type ActiveView = 'generator' | 'favorites' | 'admin';

interface HeaderProps {
  activeView: ActiveView;
  favoritesCount: number;
  isAuthenticated: boolean;
  isAdmin: boolean;
  onNavigate: (view: ActiveView) => void;
  onOpenPantryModal: () => void;
  onSignOut: () => void;
}

export function Header({
  activeView,
  favoritesCount,
  isAuthenticated,
  isAdmin,
  onNavigate,
  onOpenPantryModal,
  onSignOut,
}: HeaderProps) {
  return (
    <header className="bg-white border-b border-[#E4D9CE]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('generator')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5C3A21] rounded-md py-1 cursor-pointer"
        >
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#5C3A21] text-white shrink-0">
            <ChefHat className="w-4.5 h-4.5" aria-hidden="true" />
          </span>
          <span className="text-lg font-bold tracking-tight text-[#24160E]">
            Masak apa?
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => onNavigate('generator')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
              activeView === 'generator'
                ? 'border-[#5C3A21] text-[#24160E] font-semibold'
                : 'border-transparent text-[#734B2D] hover:text-[#24160E]'
            }`}
          >
            Generator Resep
          </button>
          <button
            type="button"
            onClick={() => onNavigate('favorites')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 tabular-nums cursor-pointer ${
              activeView === 'favorites'
                ? 'border-[#5C3A21] text-[#24160E] font-semibold'
                : 'border-transparent text-[#734B2D] hover:text-[#24160E]'
            }`}
          >
            Resep Favorit ({favoritesCount})
          </button>
          <button
            type="button"
            onClick={onOpenPantryModal}
            className="py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 border-transparent text-[#734B2D] hover:text-[#24160E] cursor-pointer"
          >
            Asumsi Bumbu
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                activeView === 'admin'
                  ? 'border-[#5C3A21] text-[#24160E] font-semibold'
                  : 'border-transparent text-[#734B2D] hover:text-[#24160E]'
              }`}
            >
              Admin Dashboard
            </button>
          )}
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-[#5C3A21] bg-[#F5F0EB] hover:bg-[#EDE4DC] border border-[#DECBB8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Keluar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('generator')}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#5C3A21] hover:bg-[#4D3120] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk Akun
            </button>
          )}
        </div>
      </div>

      {/* Mobile Secondary Navigation Strip */}
      <div className="md:hidden border-t border-[#E4D9CE] px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
        <button
          type="button"
          onClick={() => onNavigate('generator')}
          className={`whitespace-nowrap shrink-0 py-1 ${
            activeView === 'generator'
              ? 'text-[#24160E] font-semibold underline underline-offset-4 decoration-[#5C3A21] decoration-2'
              : 'text-[#734B2D]'
          }`}
        >
          Generator Resep
        </button>
        <button
          type="button"
          onClick={() => onNavigate('favorites')}
          className={`whitespace-nowrap shrink-0 py-1 tabular-nums ${
            activeView === 'favorites'
              ? 'text-[#24160E] font-semibold underline underline-offset-4 decoration-[#5C3A21] decoration-2'
              : 'text-[#734B2D]'
          }`}
        >
          Resep Favorit ({favoritesCount})
        </button>
        <button
          type="button"
          onClick={onOpenPantryModal}
          className="whitespace-nowrap shrink-0 py-1 text-[#734B2D]"
        >
          Asumsi Bumbu
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`whitespace-nowrap shrink-0 py-1 ${
              activeView === 'admin'
                ? 'text-[#24160E] font-semibold underline underline-offset-4 decoration-[#5C3A21] decoration-2'
                : 'text-[#734B2D]'
            }`}
          >
            Admin Dashboard
          </button>
        )}
      </div>
    </header>
  );
}
