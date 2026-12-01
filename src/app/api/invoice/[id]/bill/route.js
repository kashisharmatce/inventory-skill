import { NextResponse } from "next/server";
import { handle } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { getBill } from "@/services/invoice.service";

export const dynamic = "force-dynamic";

// GET /api/invoice/:id/bill            -> the bill, shown in the browser (preview)
// GET /api/invoice/:id/bill?download=1 -> the bill as a download
export const GET = handle(async (request, { params }) => {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const { fileName, mimeType, buffer } = await getBill(supabase, id);
  const inline = new URL(request.url).searchParams.get("download") !== "1";
  const encoded = encodeURIComponent(fileName);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encoded}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-cache",
    },
  });
});
