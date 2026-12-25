import Link from "next/link";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { ExternalLinkIcon } from "./icons";
import ThemeToggle from "./ThemeToggle";

export default function AdminHeader() {
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-border bg-background/95 px-4 backdrop-blur md:px-6">
      <SidebarTrigger aria-label="Buka menu" />
      <Separator orientation="vertical" className="h-4" />
      <span className="text-sm font-medium text-muted-foreground">
        Panel Admin
      </span>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <Link
          href="/"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <ExternalLinkIcon className="h-4 w-4" />
          Lihat Situs
        </Link>
      </div>
    </header>
  );
}
