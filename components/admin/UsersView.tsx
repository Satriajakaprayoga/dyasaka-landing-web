"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  AppRole,
  StaffOption,
  UserAccount,
} from "@/lib/access";
import { Badge, Card, EmptyState, formatDateTime } from "./ui";
import ConfirmModal from "./ConfirmModal";

const roleLabels: Record<AppRole, string> = {
  owner: "Pemilik",
  admin: "Admin",
  staff: "Staf Lapangan",
};

function RoleBadge({ role }: { role: AppRole }) {
  const tone = role === "owner" ? "green" : role === "admin" ? "blue" : "gray";
  return <Badge tone={tone}>{roleLabels[role]}</Badge>;
}

type Props = {
  initialUsers: UserAccount[];
  staff: StaffOption[];
  currentUserId: string;
};

export default function UsersView({
  initialUsers,
  staff,
  currentUserId,
}: Props) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "admin" as AppRole,
    staff_id: "",
  });

  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<UserAccount | null>(null);

  const activeStaff = staff.filter((s) => s.is_active);

  // Staff yang sudah tertaut tetap tampil walau kemudian dinonaktifkan,
  // supaya baris akun tidak terlihat seperti belum tertaut.
  function staffOptionsFor(user: UserAccount): StaffOption[] {
    const linked = user.staff_id
      ? staff.find((s) => s.id === user.staff_id)
      : undefined;
    return linked && !linked.is_active ? [...activeStaff, linked] : activeStaff;
  }

  async function patchUser(
    id: string,
    body: Record<string, unknown>,
  ): Promise<boolean> {
    setBusyId(id);
    setError(null);

    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...body }),
    });
    setBusyId(null);

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Gagal menyimpan perubahan akun.");
      return false;
    }

    router.refresh();
    return true;
  }

  async function handleRole(user: UserAccount, role: AppRole) {
    const ok = await patchUser(user.id, {
      role,
      // Staff link is only meaningful for the staff role.
      ...(role === "staff" ? {} : { staff_id: null }),
    });
    if (ok) {
      setUsers((rows) =>
        rows.map((row) =>
          row.id === user.id
            ? {
                ...row,
                role,
                staff_id: role === "staff" ? row.staff_id : null,
              }
            : row,
        ),
      );
    }
  }

  async function handleStaffLink(user: UserAccount, staffId: string) {
    const next = staffId === "none" ? null : staffId;
    const ok = await patchUser(user.id, { staff_id: next });
    if (ok) {
      setUsers((rows) =>
        rows.map((row) =>
          row.id === user.id ? { ...row, staff_id: next } : row,
        ),
      );
    }
  }

  async function handleActive(user: UserAccount) {
    const next = !user.is_active;
    const ok = await patchUser(user.id, { is_active: next });
    if (ok) {
      setUsers((rows) =>
        rows.map((row) =>
          row.id === user.id ? { ...row, is_active: next } : row,
        ),
      );
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFormError(null);

    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: form.full_name,
        email: form.email,
        password: form.password,
        role: form.role,
        staff_id: form.role === "staff" ? form.staff_id || null : null,
      }),
    });

    const data = await res.json().catch(() => ({}));
    setCreating(false);

    if (!res.ok) {
      setFormError(data.error ?? "Gagal membuat akun.");
      return;
    }

    const newUser: UserAccount = {
      id: data.user.id,
      email: data.user.email,
      full_name: form.full_name.trim(),
      role: form.role,
      staff_id: form.role === "staff" ? form.staff_id || null : null,
      is_active: true,
      created_at: new Date().toISOString(),
      last_sign_in_at: null,
      banned_until: null,
    };

    setUsers((rows) => [...rows, newUser]);
    setCreateOpen(false);
    setForm({
      full_name: "",
      email: "",
      password: "",
      role: "admin",
      staff_id: "",
    });
    router.refresh();
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;

    setResetting(true);
    setResetError(null);

    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: resetTarget.id, password: resetPassword }),
    });

    const data = await res.json().catch(() => ({}));
    setResetting(false);

    if (!res.ok) {
      setResetError(data.error ?? "Gagal mengganti password.");
      return;
    }

    setResetTarget(null);
    setResetPassword("");
    router.refresh();
  }

  async function handleDelete() {
    if (!deleteTarget) return;

    setBusyId(deleteTarget.id);
    setError(null);

    const res = await fetch(
      `/api/admin/users?id=${encodeURIComponent(deleteTarget.id)}`,
      { method: "DELETE" },
    );

    const data = await res.json().catch(() => ({}));
    setBusyId(null);

    if (!res.ok) {
      setDeleteTarget(null);
      setError(data.error ?? "Gagal menghapus akun.");
      return;
    }

    setUsers((rows) => rows.filter((row) => row.id !== deleteTarget.id));
    setDeleteTarget(null);
    router.refresh();
  }

  return (
    <div>
      {error && (
        <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{users.length}</span>{" "}
          akun · pemilik selalu penuh, admin &amp; staff mengikuti matriks hak
          akses.
        </p>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/admin/settings/access">Hak Akses</Link>
          </Button>
          <Button onClick={() => setCreateOpen(true)}>Tambah Akun</Button>
        </div>
      </div>

      {users.length === 0 ? (
        <Card>
          <EmptyState
            title="Belum ada akun"
            subtitle="Buat akun pertama untuk tim."
          />
        </Card>
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {users.map((user) => {
            const isSelf = user.id === currentUserId;
            const busy = busyId === user.id;

            return (
              <div
                key={user.id}
                className="grid gap-3 px-4 py-4 xl:grid-cols-[minmax(0,1fr)_160px_170px_auto] xl:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-medium text-foreground">
                      {user.full_name || "Tanpa nama"}
                    </p>
                    <RoleBadge role={user.role} />
                    {isSelf && <Badge tone="blue">Akun ini</Badge>}
                    {!user.is_active && <Badge tone="red">Nonaktif</Badge>}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {user.email ?? "—"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {user.last_sign_in_at
                      ? `Terakhir masuk ${formatDateTime(user.last_sign_in_at)}`
                      : "Belum pernah masuk"}
                  </p>
                </div>

                <div>
                  <Label className="mb-1 block text-[11px] text-muted-foreground xl:sr-only">
                    Role
                  </Label>
                  <Select
                    value={user.role}
                    onValueChange={(value) =>
                      void handleRole(user, value as AppRole)
                    }
                    disabled={busy || isSelf}
                  >
                    <SelectTrigger className="h-8 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="owner">Pemilik</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="staff">Staf Lapangan</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="mb-1 block text-[11px] text-muted-foreground xl:sr-only">
                    Staff
                  </Label>
                  {user.role === "staff" ? (
                    <Select
                      value={user.staff_id ?? "none"}
                      onValueChange={(value) =>
                        void handleStaffLink(user, value)
                      }
                      disabled={busy}
                    >
                      <SelectTrigger className="h-8 w-full">
                        <SelectValue placeholder="Tautkan staf" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Tanpa data staf</SelectItem>
                        {staffOptionsFor(user).map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                            {!s.is_active ? " (nonaktif)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-xs text-muted-foreground">—</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 md:justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setResetTarget(user);
                      setResetPassword("");
                      setResetError(null);
                    }}
                  >
                    Password
                  </Button>
                  {!isSelf && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleActive(user)}
                      >
                        {user.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busy}
                        onClick={() => setDeleteTarget(user)}
                      >
                        Hapus
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}

      {/* Create account */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!creating) {
            setCreateOpen(open);
            if (!open) setFormError(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tambah Akun</DialogTitle>
            <DialogDescription>
              Akun langsung aktif dengan kata sandi sementara. Minta pengguna
              menggantinya lewat menu Akun Saya.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-3">
            {formError && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}

            <div>
              <Label htmlFor="new-name" className="mb-1.5">
                Nama
              </Label>
              <Input
                id="new-name"
                required
                maxLength={100}
                value={form.full_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, full_name: e.target.value }))
                }
              />
            </div>

            <div>
              <Label htmlFor="new-email" className="mb-1.5">
                Email
              </Label>
              <Input
                id="new-email"
                type="email"
                required
                value={form.email}
                onChange={(e) =>
                  setForm((f) => ({ ...f, email: e.target.value }))
                }
              />
            </div>

            <div>
              <Label htmlFor="new-password" className="mb-1.5">
                Kata sandi sementara
              </Label>
              <Input
                id="new-password"
                type="text"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                value={form.password}
                onChange={(e) =>
                  setForm((f) => ({ ...f, password: e.target.value }))
                }
              />
            </div>

            <div>
              <Label className="mb-1.5">Role</Label>
              <Select
                value={form.role}
                onValueChange={(value) =>
                  setForm((f) => ({
                    ...f,
                    role: value as AppRole,
                    staff_id: value === "staff" ? f.staff_id : "",
                  }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="staff">Staf Lapangan</SelectItem>
                  <SelectItem value="owner">Pemilik</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {form.role === "staff" && (
              <div>
                <Label className="mb-1.5">Tautkan ke data staf</Label>
                <Select
                  value={form.staff_id || "none"}
                  onValueChange={(value) =>
                    setForm((f) => ({
                      ...f,
                      staff_id: value === "none" ? "" : value,
                    }))
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Pilih staf" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Tanpa data staf</SelectItem>
                    {activeStaff.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Penugasan acara memakai data staf ini.
                </p>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Membuat…" : "Buat Akun"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset password */}
      <Dialog
        open={resetTarget !== null}
        onOpenChange={(open) => {
          if (!resetting && !open) {
            setResetTarget(null);
            setResetPassword("");
            setResetError(null);
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Ganti Kata Sandi</DialogTitle>
            <DialogDescription>
              Kata sandi baru untuk{" "}
              <strong>{resetTarget?.full_name ?? resetTarget?.email}</strong>.
              Sampaikan langsung ke pengguna.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleReset} className="space-y-3">
            {resetError && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {resetError}
              </p>
            )}
            <div>
              <Label htmlFor="reset-password" className="mb-1.5">
                Kata sandi baru
              </Label>
              <Input
                id="reset-password"
                type="text"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={resetting}>
                {resetting ? "Menyimpan…" : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={deleteTarget !== null}
        title={
          deleteTarget
            ? `Hapus akun ${deleteTarget.full_name ?? deleteTarget.email}?`
            : ""
        }
        description="Akun tidak dapat dipulihkan. Riwayat transaksi dan penugasan tetap tersimpan."
        busy={busyId === deleteTarget?.id}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
