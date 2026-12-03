import type { ReactElement } from "react";
import type { InvoiceStatus } from "@/lib/types";

export const publicInvoiceButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 transition disabled:cursor-not-allowed disabled:opacity-50";

const invoiceStatusMap: Record<
  InvoiceStatus,
  { label: string; tone: string }
> = {
  draft: { label: "Draft", tone: "bg-gray-100 text-gray-600 ring-gray-500/20" },
  issued: { label: "Terbit", tone: "bg-blue-100 text-blue-700 ring-blue-600/20" },
  paid: { label: "Lunas", tone: "bg-green-100 text-green-700 ring-green-600/20" },
  void: { label: "Dibatalkan", tone: "bg-red-100 text-red-700 ring-red-600/20" },
};

export function PublicInvoiceStatusBadge({
  status,
}: {
  status: InvoiceStatus;
}): ReactElement {
  const s = invoiceStatusMap[status] ?? {
    label: status,
    tone: "bg-gray-100 text-gray-600 ring-gray-500/20",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${s.tone}`}
    >
      {s.label}
    </span>
  );
}
