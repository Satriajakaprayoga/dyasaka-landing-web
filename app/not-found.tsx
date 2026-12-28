import Image from "next/image";
import Link from "next/link";

export const metadata = {
  title: "Halaman tidak ditemukan — Dyasaka Decoration",
};

export default function NotFound() {
  return (
    <main className="theme-brown flex min-h-screen flex-col items-center justify-center bg-[#F6EEDF] px-4 text-center">
      <div className="mx-auto flex max-w-xl flex-col items-center">
        <Image
          src="/brand/dyasaka-emblem-ink.svg"
          alt=""
          width={40}
          height={56}
          unoptimized
          aria-hidden="true"
        />
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-[#8a5a12]">
          404
        </p>
        <h1 className="mt-2 font-display text-4xl leading-tight text-[#352513] sm:text-5xl">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5c4a35]">
          Tautan yang Anda buka mungkin sudah dipindahkan atau tidak pernah ada.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="rounded-full bg-[#352513] px-5 py-3 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] active:scale-95"
          >
            Kembali ke Beranda
          </Link>
          <Link
            href="/catalog"
            className="rounded-full border border-[#352513]/20 bg-white px-5 py-3 text-sm font-semibold text-[#352513] transition hover:border-[#352513]/50 hover:bg-[#352513]/5 active:scale-95"
          >
            Lihat Katalog
          </Link>
        </div>
      </div>
    </main>
  );
}
