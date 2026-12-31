"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  EllipsisVerticalIcon,
  PencilIcon,
  WhatsAppIcon,
} from "./icons";
import { buildWhatsAppLink, normalizePhoneToWa } from "@/lib/booking-helpers";

type Props = {
  bookingId: string;
  customerName: string;
  phone: string | null;
};

export default function BookingCardMenu({
  bookingId,
  customerName,
  phone,
}: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Aksi booking ${customerName}`}
          title="Aksi"
          className="-mr-2 -mt-1 h-8 w-8"
        >
          <EllipsisVerticalIcon className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem asChild>
          <Link href={`/admin/bookings/${bookingId}/edit`}>
            <PencilIcon className="h-4 w-4" />
            Ubah
          </Link>
        </DropdownMenuItem>
        {phone && (
          <DropdownMenuItem asChild>
            <a
              href={buildWhatsAppLink(
                normalizePhoneToWa(phone),
                `Halo ${customerName}, saya dari admin ingin menghubungi terkait booking Anda.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              <WhatsAppIcon className="h-4 w-4" />
              Hubungi WhatsApp
            </a>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
