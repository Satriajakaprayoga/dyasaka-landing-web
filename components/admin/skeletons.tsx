import { Card, Skeleton } from "./ui";

// Table-area fallback: toolbar + rows (shell above it is already rendered).
export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-10 w-full rounded-lg sm:w-64" />
        <Skeleton className="h-10 w-full rounded-lg sm:w-40" />
        <Skeleton className="h-10 w-full rounded-lg sm:w-36" />
      </div>
      <Card className="overflow-hidden">
        <div className="space-y-4 p-4">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="hidden h-4 w-24 sm:block" />
              <Skeleton className="hidden h-4 w-16 md:block" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function StatsGridSkeleton() {
  return (
    <div aria-busy="true" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="p-5">
          <Skeleton className="h-9 w-9 rounded-lg" />
          <Skeleton className="mt-4 h-8 w-14" />
          <Skeleton className="mt-2 h-4 w-24" />
          <Skeleton className="mt-1 h-3 w-20" />
        </Card>
      ))}
    </div>
  );
}

export function UpcomingBookingsSkeleton() {
  return (
    <Card>
      <div aria-busy="true">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border p-4 last:border-0">
            <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <Skeleton className="hidden h-5 w-16 rounded-full sm:block" />
          </div>
        ))}
      </div>
    </Card>
  );
}

export function VariantsPanelSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="flex justify-end">
        <Skeleton className="h-10 w-36 rounded-lg" />
      </div>
      <Card>
        <div className="space-y-4 p-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="space-y-3 border-b border-gray-100 pb-4 last:border-0 last:pb-0"
            >
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-4 w-1/2" />
              <div className="flex gap-2">
                <Skeleton className="h-8 w-20 rounded-lg" />
                <Skeleton className="h-8 w-28 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// Dashboard operational-section fallback: card with icon + two text lines.
export function DashboardSectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Card aria-busy="true">
      <div>
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b border-border p-4 last:border-0"
          >
            <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// Booking detail fallback: the two side-by-side panels (items + checklist).
export function BookingPanelsSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-6 lg:grid-cols-2">
      {[0, 1].map((panel) => (
        <Card key={panel}>
          <div className="space-y-3 p-4">
            <Skeleton className="h-5 w-32" />
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

// ---------- Products list ----------

// Table-area fallback without the toolbar (ProductsView renders its own
// live toolbar above it while the first batch is loading).
export function ProductTableRowsSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Card aria-busy="true" className="overflow-hidden">
      <div>
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b border-border p-4 last:border-0"
          >
            <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="hidden h-4 w-20 sm:block" />
            <Skeleton className="hidden h-4 w-16 md:block" />
          </div>
        ))}
      </div>
    </Card>
  );
}

export function ProductCardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      aria-busy="true"
      className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 shadow-xs"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
            <Skeleton className="h-4 min-w-0 flex-1" />
            <Skeleton className="h-5 w-14 shrink-0 rounded-full" />
          </div>
          <Skeleton className="mt-2 h-3 w-4/5" />
          <Skeleton className="mt-2 h-5 w-20 rounded-full" />
          <Skeleton className="mt-3 h-5 w-28" />
          <div className="mt-3 flex gap-2 border-t border-gray-100 pt-3 md:justify-end">
            <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
            <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------- ul-list pages (ledger, categories, staff, vendors, suppliers) ----------

// Card of icon + name/sub rows — the shell Suspense fallback above
// each View's own live skeleton.
export function ListRowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Card aria-busy="true">
      <div className="space-y-4 p-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
