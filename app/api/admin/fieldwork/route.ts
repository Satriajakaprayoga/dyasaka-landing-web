import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase-server";
import { requireModule } from "@/lib/admin-auth";

function rpcFailure(error: { message?: string } | null) {
  const message = error?.message ?? "";
  if (message.includes("forbidden")) {
    return NextResponse.json(
      { error: "Kamu tidak ditugaskan pada acara ini." },
      { status: 403 },
    );
  }
  if (message.includes("not found")) {
    return NextResponse.json(
      { error: "Baris tidak ditemukan." },
      { status: 404 },
    );
  }
  if (message.includes("invalid status")) {
    return NextResponse.json(
      { error: "Status tidak valid." },
      { status: 400 },
    );
  }

  console.error("[api/admin/fieldwork]", error);
  return NextResponse.json(
    { error: "Gagal menyimpan perubahan lapangan." },
    { status: 500 },
  );
}

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();
  const caller = await requireModule(supabase, "fieldwork", true);
  if (caller instanceof NextResponse) return caller;

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Data tidak valid." }, { status: 400 });
  }

  if (body.action === "checklist-status") {
    const id = typeof body.id === "string" ? body.id : "";
    const status = typeof body.status === "string" ? body.status : "";
    const note =
      body.note === undefined || body.note === null
        ? null
        : String(body.note).slice(0, 500);

    if (!id) {
      return NextResponse.json(
        { error: "Baris checklist tidak ditemukan." },
        { status: 404 },
      );
    }

    const { error } = await supabase.rpc("staff_set_checklist_status", {
      p_id: id,
      p_status: status,
      p_note: note,
    });

    if (error) return rpcFailure(error);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "rental-status") {
    const id = typeof body.id === "string" ? body.id : "";
    const status = typeof body.status === "string" ? body.status : "";

    if (!id) {
      return NextResponse.json(
        { error: "Item booking tidak ditemukan." },
        { status: 404 },
      );
    }

    const { error } = await supabase.rpc("staff_set_rental_status", {
      p_booking_item_id: id,
      p_status: status,
    });

    if (error) return rpcFailure(error);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json(
    { error: "Aksi tidak dikenal." },
    { status: 400 },
  );
}
