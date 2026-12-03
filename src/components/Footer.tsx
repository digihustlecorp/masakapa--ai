export function Footer() {
  return (
    <footer className="border-t border-[#E4D9CE] bg-white mt-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#734B2D]">
        <div className="space-y-0.5">
          <p className="font-semibold text-[#24160E]">
            Masak apa? by digihustlecorp
          </p>
          <p>Membuat hari lebih tenang, karena sudah tau mau masak apa hari ini.</p>
        </div>
        <p className="text-[#8B6142]">
          © {new Date().getFullYear()} digihustlecorp. Rekomendasi resep disusun sesuai ketersediaan bahan dapur Anda.
        </p>
      </div>
    </footer>
  );
}
