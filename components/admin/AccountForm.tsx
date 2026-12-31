"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  email: string;
};

export default function AccountForm({ email }: Props) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (next.length < 8) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (next !== confirm) {
      setError("Konfirmasi password tidak sama.");
      return;
    }

    setBusy(true);

    // Re-authenticate first: updateUser alone would accept a new password
    // from anyone holding the session.
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email,
      password: current,
    });

    if (verifyError) {
      setBusy(false);
      setError("Kata sandi saat ini salah.");
      return;
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: next,
    });

    setBusy(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setCurrent("");
    setNext("");
    setConfirm("");
    setSaved(true);
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md">
      {error && (
        <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="space-y-4">
        <div>
          <Label htmlFor="current-password" className="mb-1.5">
            Kata sandi saat ini
          </Label>
          <Input
            id="current-password"
            type="password"
            required
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </div>

        <div>
          <Label htmlFor="new-password" className="mb-1.5">
            Kata sandi baru
          </Label>
          <Input
            id="new-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </div>

        <div>
          <Label htmlFor="confirm-password" className="mb-1.5">
            Ulangi kata sandi baru
          </Label>
          <Input
            id="confirm-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Menyimpan…" : "Ganti Kata Sandi"}
        </Button>
        {saved && (
          <span className="text-sm text-emerald-600">Kata sandi diperbarui</span>
        )}
      </div>
    </form>
  );
}
