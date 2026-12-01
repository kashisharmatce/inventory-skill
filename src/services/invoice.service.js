import "server-only";
import { ApiError } from "@/lib/errors";
import { isBlank, isUuid } from "@/lib/validations";

export const DEPARTMENTS = ["Robotics", "IoT and Embedded", "Software"];
export const MAX_BILL_BYTES = 3 * 1024 * 1024; // 3 MB keeps requests within hosting limits

// A bill is a PDF or an image. The content type comes from this list, never from the client.
const BILL_TYPES = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const META = "id, invoice_date, facilitator_id, facilitator_name, department, amount, bill_name, bill_mime, bill_size, created_at, updated_at";
const isoDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const extensionOf = (name = "") => (String(name).includes(".") ? String(name).split(".").pop().toLowerCase() : "");

const cleanName = (name) =>
  String(name || "bill")
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f"<>|:*?]/g, "_")
    .slice(0, 150) || "bill";

function mapDbError(error) {
  const message = error?.message || "";
  const missing =
    error?.code === "PGRST205" ||
    error?.code === "42P01" ||
    (/invoices/.test(message) && /schema cache|does not exist/.test(message));
  if (missing)
    return new ApiError(503, "The Invoice page is not set up yet. Run supabase/migrations/0011_invoices.sql in the Supabase SQL Editor.");
  if (error?.code === "23514") return new ApiError(400, "Please check the date, department and amount");
  if (error?.code === "42501") return new ApiError(401, "Unauthorized access");
  return error;
}

const toInvoice = (r) => ({
  id: r.id,
  date: r.invoice_date,
  facilitatorId: r.facilitator_id,
  facilitatorName: r.facilitator_name,
  department: r.department,
  amount: Number(r.amount),
  billName: r.bill_name,
  billMime: r.bill_mime,
  billSize: r.bill_size,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Validates the text fields (all of them when `partial` is false). */
function readFields(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.date !== undefined) {
    if (!isoDate(String(body.date ?? ""))) throw new ApiError(400, "Choose the invoice date");
    out.invoice_date = String(body.date);
  }
  if (!partial || body.facilitatorName !== undefined) {
    if (isBlank(body.facilitatorName)) throw new ApiError(400, "Enter the facilitator name");
    if (String(body.facilitatorName).trim().length > 150) throw new ApiError(400, "Facilitator name must be 150 characters or fewer");
    out.facilitator_name = String(body.facilitatorName).trim();
  }
  if (body.facilitatorId !== undefined) {
    if (!isBlank(body.facilitatorId) && !isUuid(body.facilitatorId)) throw new ApiError(400, "Choose a valid facilitator");
    out.facilitator_id = isBlank(body.facilitatorId) ? null : String(body.facilitatorId);
  }
  if (!partial || body.department !== undefined) {
    if (!DEPARTMENTS.includes(body.department)) throw new ApiError(400, "Choose the department: Robotics, IoT and Embedded or Software");
    out.department = body.department;
  }
  if (!partial || body.amount !== undefined) {
    const amount = Number(body.amount);
    if (isBlank(body.amount) || !Number.isFinite(amount) || amount <= 0) throw new ApiError(400, "Enter the amount (more than 0)");
    if (amount >= 1e10) throw new ApiError(400, "The amount is too large");
    out.amount = Math.round(amount * 100) / 100;
  }
  return out;
}

/** Turns an uploaded web File into the bill columns, or throws a clear message. */
async function readBill(file) {
  if (!file || typeof file.arrayBuffer !== "function") throw new ApiError(400, "Upload the bill (PDF or image)");
  const ext = extensionOf(file.name);
  if (!BILL_TYPES[ext]) throw new ApiError(400, `"${file.name}": the bill must be a PDF or an image (PNG, JPG, WEBP, GIF)`);
  if (!(file.size > 0)) throw new ApiError(400, `"${file.name}" is empty`);
  if (file.size > MAX_BILL_BYTES) throw new ApiError(400, `"${file.name}" is too large (maximum 3 MB)`);
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0 || buffer.length > MAX_BILL_BYTES) throw new ApiError(400, "The bill size is not allowed");
  return { bill_name: cleanName(file.name), bill_mime: BILL_TYPES[ext], bill_size: buffer.length, bill_base64: buffer.toString("base64") };
}

const hasFile = (file) => file && typeof file.arrayBuffer === "function" && file.size > 0;

/** All invoices, newest first. The bills themselves are not loaded here. */
export async function listInvoices(supabase) {
  const { data, error } = await supabase
    .from("invoices")
    .select(META)
    .order("invoice_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw mapDbError(error);
  return data.map(toInvoice);
}

export async function createInvoice(supabase, body, file) {
  const fields = readFields(body);
  const bill = await readBill(file);
  const { data, error } = await supabase.from("invoices").insert({ ...fields, ...bill }).select(META).single();
  if (error) throw mapDbError(error);
  return toInvoice(data);
}

/** Edits the details; the bill is only replaced when a new file is sent. */
export async function updateInvoice(supabase, id, body, file) {
  if (!isUuid(id)) throw new ApiError(404, "Invoice not found");
  const fields = readFields(body, { partial: true });
  const bill = hasFile(file) ? await readBill(file) : {};
  const changes = { ...fields, ...bill };
  if (Object.keys(changes).length === 0) throw new ApiError(400, "Nothing to update");
  const { data, error } = await supabase.from("invoices").update(changes).eq("id", id).select(META).maybeSingle();
  if (error) throw mapDbError(error);
  if (!data) throw new ApiError(404, "Invoice not found");
  return toInvoice(data);
}

export async function deleteInvoice(supabase, id) {
  if (!isUuid(id)) throw new ApiError(404, "Invoice not found");
  const { data: found, error: findError } = await supabase.from("invoices").select("id").eq("id", id).maybeSingle();
  if (findError) throw mapDbError(findError);
  if (!found) throw new ApiError(404, "Invoice not found");
  const { error } = await supabase.from("invoices").delete().eq("id", id);
  if (error) throw mapDbError(error);
}

/** { fileName, mimeType, buffer } of an invoice's bill, for viewing / downloading. */
export async function getBill(supabase, id) {
  if (!isUuid(id)) throw new ApiError(404, "Invoice not found");
  const { data, error } = await supabase.from("invoices").select("bill_name, bill_mime, bill_base64").eq("id", id).maybeSingle();
  if (error) throw mapDbError(error);
  if (!data) throw new ApiError(404, "Invoice not found");
  return { fileName: data.bill_name, mimeType: data.bill_mime, buffer: Buffer.from(data.bill_base64, "base64") };
}
