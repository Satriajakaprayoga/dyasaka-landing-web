"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

function LoginNotice() {
  const params = useSearchParams();
  const error = params.get("error");
  if (!error) return null;

  return (
    <div
      role="status"
      className="mb-4 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800"
    >
      {error === "setup" ? (
        <>
          Database akses belum siap. Jalankan migrasi{" "}
          <code className="break-all font-mono text-xs">
            20261204100000_profiles_and_access.sql
          </code>{" "}
          lalu{" "}
          <code className="break-all font-mono text-xs">
            20261204110000_role_aware_rls.sql
          </code>{" "}
          di Supabase SQL Editor, kemudian muat ulang halaman ini.
        </>
      ) : error === "unavailable" ? (
        "Tidak dapat memuat profil akun. Periksa koneksi database lalu coba lagi."
      ) : (
        "Akun ini tidak aktif atau belum memiliki profil akses. Hubungi pemilik untuk mengaktifkannya."
      )}
    </div>
  );
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setError(error.message);
        return;
      }

      // The proxy reads the session from cookies; if the browser client
      // could not persist it, say so instead of bouncing back silently.
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setError(
          "Masuk berhasil tetapi sesi tidak tersimpan. Aktifkan cookie lalu coba lagi.",
        );
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Gagal menghubungi server login: ${err.message}`
          : "Gagal menghubungi server login. Periksa koneksi lalu coba lagi.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted px-4">
      <div className="w-full max-w-sm">
        <Card className="rounded-2xl p-8 shadow-xs">
          <div className="mb-8 text-center">
            <Image
              src="/brand/dyasaka-logo-ink.svg"
              alt="Dyasaka Decoration"
              width={150}
              height={66}
              unoptimized
              priority
              className="mx-auto mb-3"
            />
            <h1 className="text-lg font-semibold text-foreground">
              Dyasaka Decoration
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Masuk ke panel admin
            </p>
          </div>

          <Suspense fallback={null}>
            <LoginNotice />
          </Suspense>

          <form onSubmit={handleSubmit}>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  placeholder="admin@dyasaka.com"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Kata Sandi</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error}
                </div>
              )}
              <Button type="submit" disabled={loading} className="h-9 w-full">
                {loading ? "Memproses…" : "Masuk"}
              </Button>
            </FieldGroup>
          </form>
        </Card>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Hanya administrator yang memiliki akses.
        </p>
      </div>
    </main>
  );
}
