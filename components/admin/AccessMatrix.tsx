"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  APP_MODULES,
  type AccessLevel,
  type AppRole,
} from "@/lib/access";
import { Badge, Card } from "./ui";

type PermissionRow = {
  role: string;
  module: string;
  access: string;
};

type Props = {
  initialPermissions: PermissionRow[];
};

const levels: { value: AccessLevel; label: string }[] = [
  { value: "none", label: "Tidak ada" },
  { value: "view", label: "Lihat" },
  { value: "manage", label: "Kelola" },
];

export default function AccessMatrix({ initialPermissions }: Props) {
  const router = useRouter();

  const [values, setValues] = useState<Record<string, AccessLevel>>(() => {
    const map: Record<string, AccessLevel> = {};
    for (const row of initialPermissions) {
      map[`${row.role}:${row.module}`] = row.access as AccessLevel;
    }
    return map;
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const groups = useMemo(() => {
    const order: string[] = [];
    const byGroup: Record<string, typeof APP_MODULES> = {};
    for (const mod of APP_MODULES) {
      if (!byGroup[mod.group]) {
        byGroup[mod.group] = [];
        order.push(mod.group);
      }
      byGroup[mod.group].push(mod);
    }
    return order.map((group) => ({ group, modules: byGroup[group] }));
  }, []);

  function value(role: AppRole, module: string): AccessLevel {
    return values[`${role}:${module}`] ?? "none";
  }

  function setValue(role: AppRole, module: string, access: AccessLevel) {
    setSaved(false);
    setValues((current) => ({ ...current, [`${role}:${module}`]: access }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);

    const changes: { role: AppRole; module: string; access: AccessLevel }[] =
      [];
    for (const mod of APP_MODULES) {
      // Akun & hak akses tetap milik pemilik; API-nya owner-only.
      if (mod.key === "users") continue;
      for (const role of ["admin", "staff"] as const) {
        changes.push({ role, module: mod.key, access: value(role, mod.key) });
      }
    }

    const res = await fetch("/api/admin/role-permissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes }),
    });

    const data = await res.json().catch(() => ({}));
    setSaving(false);

    if (!res.ok) {
      setError(data.error ?? "Gagal menyimpan hak akses.");
      return;
    }

    setSaved(true);
    router.refresh();
  }

  return (
    <div>
      {error && (
        <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-foreground">
              Pemilik selalu penuh
            </p>
            <p className="mt-1 max-w-xl text-xs text-muted-foreground">
              Hak pemilik tidak dapat dikurangi agar tidak ada kemungkinan
              terkunci dari panel. Atur akses admin dan staff lapangan di
              bawah; perubahan berlaku pada request berikutnya.
            </p>
          </div>
          <Badge tone="green">Penuh</Badge>
        </div>
      </Card>

      <div className="space-y-4">
        {groups.map(({ group, modules }) => (
          <Card key={group} className="overflow-hidden">
            <div className="border-b border-border px-4 py-2.5">
              <h2 className="text-sm font-semibold text-foreground">{group}</h2>
            </div>
            <div className="divide-y divide-border">
              {modules.map((mod) => (
                <div
                  key={mod.key}
                  className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_140px_140px] sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {mod.label}
                      {mod.key === "fieldwork" && (
                        <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                          khusus staff
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {mod.description}
                    </p>
                  </div>

                  {mod.key === "users" ? (
                    <div className="sm:col-span-2">
                      <p className="text-xs text-muted-foreground">
                        Hanya pemilik — tidak dapat diberikan ke role lain.
                      </p>
                    </div>
                  ) : (
                    <>
                  <div>
                    <p className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground sm:hidden">
                      Admin
                    </p>
                    <Select
                      value={value("admin", mod.key)}
                      onValueChange={(next) =>
                        setValue("admin", mod.key, next as AccessLevel)
                      }
                    >
                      <SelectTrigger className="h-8 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {levels.map((level) => (
                          <SelectItem key={level.value} value={level.value}>
                            {level.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <p className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground sm:hidden">
                      Staff lapangan
                    </p>
                    <Select
                      value={value("staff", mod.key)}
                      onValueChange={(next) =>
                        setValue("staff", mod.key, next as AccessLevel)
                      }
                    >
                      <SelectTrigger className="h-8 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {levels.map((level) => (
                          <SelectItem key={level.value} value={level.value}>
                            {level.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-3">
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? "Menyimpan…" : "Simpan Hak Akses"}
        </Button>
        {saved && <span className="text-sm text-emerald-600">Tersimpan</span>}
      </div>
    </div>
  );
}
