import type {
  BookingStatus,
  InvoiceStatus,
  PlanStatus,
  PlanType,
  ProjectStatus,
  PurchaseOrderStatus,
  RentalStatus,
} from "@/lib/types";
import Link from "next/link";
import { Fragment } from "react";
import { ArrowLeftIcon, InboxIcon } from "./icons";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Badge as ShadcnBadge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card as ShadcnCard } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton as ShadcnSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const selectClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm";

export const btnPrimary = buttonVariants({ variant: "default" });

export const btnSecondary = buttonVariants({ variant: "outline" });

export function Breadcrumbs({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList>
        {items.map((item, i) => {
          const isLast = i === items.length - 1;
          return (
            <Fragment key={i}>
              {i > 0 && (
                <BreadcrumbSeparator className="text-muted-foreground">
                  /
                </BreadcrumbSeparator>
              )}
              <BreadcrumbItem className="min-w-0">
                {item.href && !isLast ? (
                  <BreadcrumbLink
                    asChild
                    className="truncate text-muted-foreground transition hover:text-foreground"
                  >
                    <Link href={item.href}>{item.label}</Link>
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage
                    className={cn(
                      "truncate",
                      isLast
                        ? "font-medium text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {item.label}
                  </BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function BackLink({
  href,
  label = "Kembali",
  className,
}: {
  href: string;
  label?: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        // ml-auto keeps the back link on the right even when the row wraps
        // or the parent is not justify-between.
        "ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      <ArrowLeftIcon className="h-4 w-4" />
      {label}
    </Link>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <ShadcnCard
      className={cn(
        "block gap-0 overflow-visible py-0 text-inherit shadow-xs ring-1 ring-border",
        className,
      )}
    >
      {children}
    </ShadcnCard>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <ShadcnSkeleton className={cn("rounded-md bg-muted", className)} />;
}

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="flex gap-2">{children}</div>}
    </div>
  );
}

/**
 * Standard feature-card header: title + short description on the left,
 * optional actions / counters on the right, separated from the body by a
 * bottom border. Pair it with a plain `<Card>` (no outer padding) and pad
 * the body yourself, e.g. `<div className="p-4">`.
 */
export function PanelHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

const badgeToneVariant = {
  green: "success",
  amber: "warning",
  red: "destructive",
  blue: "info",
  gray: "secondary",
} as const;

export type BadgeTone = keyof typeof badgeToneVariant;

export function Badge({
  tone = "gray",
  children,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
}) {
  return (
    <ShadcnBadge
      variant={badgeToneVariant[tone]}
      className="h-auto rounded-full px-2.5 py-0.5 ring-1 ring-inset"
    >
      {children}
    </ShadcnBadge>
  );
}

const bookingStatusMap: Record<BookingStatus, { label: string; tone: BadgeTone }> =
  {
    pending: { label: "Menunggu", tone: "amber" },
    confirmed: { label: "Dikonfirmasi", tone: "green" },
    done: { label: "Selesai", tone: "blue" },
    cancelled: { label: "Dibatalkan", tone: "red" },
  };

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const s = bookingStatusMap[status] ?? { label: status, tone: "gray" as BadgeTone };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const projectStatusMap: Record<ProjectStatus, { label: string; tone: BadgeTone }> = {
  not_started: { label: "Belum Mulai", tone: "gray" },
  preparing: { label: "Persiapan", tone: "amber" },
  ready: { label: "Siap", tone: "blue" },
  in_progress: { label: "Berlangsung", tone: "green" },
  returning: { label: "Pengembalian", tone: "amber" },
  completed: { label: "Proyek Selesai", tone: "blue" },
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const s = projectStatusMap[status] ?? { label: status, tone: "gray" as BadgeTone };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const rentalStatusMap: Record<RentalStatus, { label: string; tone: BadgeTone }> = {
  reserved: { label: "Direservasi", tone: "gray" },
  checked_out: { label: "Sedang Keluar", tone: "amber" },
  returned: { label: "Sudah Kembali", tone: "green" },
};

export function RentalStatusBadge({ status }: { status: RentalStatus }) {
  const s = rentalStatusMap[status] ?? { label: status, tone: "gray" as BadgeTone };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const invoiceStatusMap: Record<InvoiceStatus, { label: string; tone: BadgeTone }> =
  {
    draft: { label: "Draf", tone: "gray" },
    issued: { label: "Terbit", tone: "blue" },
    paid: { label: "Lunas", tone: "green" },
    void: { label: "Dibatalkan", tone: "red" },
  };

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const s = invoiceStatusMap[status] ?? { label: status, tone: "gray" as BadgeTone };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const planStatusMap: Record<PlanStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draf", tone: "gray" },
  approved: { label: "Disetujui", tone: "blue" },
  in_progress: { label: "Berjalan", tone: "amber" },
  done: { label: "Selesai", tone: "green" },
  cancelled: { label: "Dibatalkan", tone: "red" },
};

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  const s = planStatusMap[status] ?? { label: status, tone: "gray" as BadgeTone };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

const planTypeLabels: Record<PlanType, string> = {
  buy: "Beli Barang",
  create: "Buat Baru",
  fix: "Perbaikan",
  rnd: "Riset",
  upgrade: "Peningkatan",
};

export function PlanTypeBadge({ type }: { type: PlanType }) {
  return <Badge tone="gray">{planTypeLabels[type] ?? type}</Badge>;
}

const orderStatusMap: Record<PurchaseOrderStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draf", tone: "gray" },
  ordered: { label: "Dipesan", tone: "blue" },
  partially_received: { label: "Sebagian", tone: "amber" },
  received: { label: "Diterima", tone: "green" },
  cancelled: { label: "Dibatalkan", tone: "red" },
};

export function OrderStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  const s = orderStatusMap[status] ?? { label: status, tone: "gray" as BadgeTone };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function EmptyState({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <Empty className="py-14">
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="mb-0 size-12 rounded-full bg-muted text-muted-foreground"
        >
          <InboxIcon className="h-6 w-6" />
        </EmptyMedia>
        <EmptyTitle className="text-sm font-medium text-foreground">
          {title}
        </EmptyTitle>
        {subtitle && (
          <EmptyDescription className="text-sm text-muted-foreground">
            {subtitle}
          </EmptyDescription>
        )}
      </EmptyHeader>
      {children && <EmptyContent>{children}</EmptyContent>}
    </Empty>
  );
}

export function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatTime(time: string | null | undefined) {
  if (!time) return "";
  return time.slice(0, 5);
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRupiah(amount: number) {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}
