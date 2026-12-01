import { handle, json } from "@/lib/http";
import { requireAdmin } from "@/lib/auth";
import { ApiError } from "@/lib/errors";
import { deleteInvoice, updateInvoice } from "@/services/invoice.service";

export const dynamic = "force-dynamic";

// PUT /api/invoice/:id  (multipart/form-data; "file" is optional and replaces the bill)
export const PUT = handle(async (request, { params }) => {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new ApiError(400, "Upload could not be read (is the file too large?)");
  }
  const body = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  const data = await updateInvoice(supabase, id, body, form.get("file"));
  return json({ status: true, message: "Invoice updated successfully", data });
});

// DELETE /api/invoice/:id
export const DELETE = handle(async (_request, { params }) => {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  await deleteInvoice(supabase, id);
  return json({ status: true, message: "Invoice deleted successfully" });
});
