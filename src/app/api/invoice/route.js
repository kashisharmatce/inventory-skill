import { handle, json } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { createInvoice, listInvoices } from "@/services/invoice.service";

export const dynamic = "force-dynamic";

// GET /api/invoice  -> all invoices (without the bill contents)
export const GET = handle(async () => {
  const { supabase } = await requireAdmin();
  return json({ status: true, msg: "Invoices", data: await listInvoices(supabase) });
});

// POST /api/invoice  (multipart/form-data: date, facilitatorId, facilitatorName, department, amount, file)
export const POST = handle(async (request) => {
  const { supabase } = await requireAdmin();
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, "Upload could not be read (is the file too large?)");
  }
  const body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  const data = await createInvoice(supabase, body, form.get("file"));
  return json({ status: true, message: "Invoice added successfully", data }, 201);
});
