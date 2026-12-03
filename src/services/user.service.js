import "server-only";
import { ApiError } from "@/lib/errors";
import {
  isBlank,
  isUuid,
  isValidEmail,
  isValidMobile,
  isValidStatus,
  USER_STATUSES,
} from "@/lib/validations";

export const TRACK_TYPES = ["student", "facilitator", "outsider"];
export const DEPARTMENTS = ["Robotics", "IoT and Embedded", "Software"];

const SELECT = "*, user_components(*)";

const toUser = (r) => {
  const components = (r.user_components || [])
    .slice()
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map((c) => {
      const returnedGood = c.returned_good ?? 0;
      const returnedDamaged = c.returned_damaged ?? 0;
      return {
        id: c.id,
        productId: c.product_id,
        productName: c.product_name,
        quantity: c.quantity,
        issueAt: c.issue_at,
        returnDate: c.return_date,
        returnedGood,
        returnedDamaged,
        outstanding: c.quantity - returnedGood - returnedDamaged,
        returnedAt: c.returned_at ?? null,
      };
    });
  return {
    id: r.id,
    name: r.name,
    email: r.email || "",
    mobile: r.mobile || "",
    trackType: r.track_type || "student",
    branch: r.branch || "",
    designation: r.designation || "",
    department: r.department || "",
    company: r.company || "",
    purpose: r.purpose || "",
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    components,
    outstanding: components.reduce((sum, c) => sum + c.outstanding, 0),
  };
};

/** Validates + converts the components of a NEW user into the JSON the SQL function expects. */
function normalizeComponents(components) {
  return components.map((c) => {
    const quantity = Number(c?.quantity);
    if ((isBlank(c?.productId) && isBlank(c?.productName)) || !Number.isInteger(quantity) || quantity <= 0)
      throw new ApiError(400, "Please enter component name and a quantity greater than 0");
    return {
      product_id: isBlank(c.productId) ? null : c.productId,
      product_name: isBlank(c.productName) ? null : c.productName,
      quantity,
      issue_at: isBlank(c.issueAt) ? null : c.issueAt,
      return_date: isBlank(c.returnDate) ? null : c.returnDate,
    };
  });
}

/**
 * Components sent when editing a person: lines WITH an id are edits of already issued components (quantity,
 * dates, or a different component); lines WITHOUT an id are NEW components issued to the person now.
 */
function normalizeEditedComponents(components) {
  return components.map((c) => {
    const quantity = isBlank(c?.quantity) ? null : Number(c.quantity);
    if (quantity !== null && (!Number.isInteger(quantity) || quantity <= 0))
      throw new ApiError(400, "Quantity must be a whole number greater than 0");
    if (!isBlank(c?.productId) && !isUuid(c.productId)) throw new ApiError(400, "Choose a valid component");
    if (isBlank(c?.id)) {
      // a new component line
      if (isBlank(c?.productId) && isBlank(c?.productName)) throw new ApiError(400, "Choose the component to add");
      if (quantity === null) throw new ApiError(400, "Enter a quantity for the component you are adding");
      return {
        product_id: isBlank(c.productId) ? null : c.productId,
        product_name: isBlank(c.productName) ? null : c.productName,
        quantity,
        issue_at: isBlank(c.issueAt) ? null : c.issueAt,
        return_date: isBlank(c.returnDate) ? null : c.returnDate,
      };
    }
    if (!isUuid(c.id)) throw new ApiError(400, "Component id is not valid");
    return {
      component_id: c.id,
      product_id: isBlank(c.productId) ? null : c.productId,
      quantity,
      issue_at: isBlank(c.issueAt) ? null : c.issueAt,
      return_date: isBlank(c.returnDate) ? null : c.returnDate,
    };
  });
}

/** Checks the fields that belong to the track type and returns them cleaned (the others are null). */
function validateTypeFields(trackType, body) {
  const text = (v, label, max = 150) => {
    if (isBlank(v)) throw new ApiError(400, `${label} is required`);
    if (String(v).trim().length > max) throw new ApiError(400, `${label} must be ${max} characters or fewer`);
    return String(v).trim();
  };
  const out = { email: null, mobile: null, branch: null, designation: null, department: null, company: null, purpose: null };
  if (trackType === "student") {
    if (!isBlank(body.email) && !isValidEmail(String(body.email).trim())) throw new ApiError(400, "Invalid Email"); // optional
    if (isBlank(body.mobile)) throw new ApiError(400, "mobile is required");
    if (!isValidMobile(body.mobile)) throw new ApiError(400, "Enter the valid mobile");
    out.email = isBlank(body.email) ? null : String(body.email).trim().toLowerCase();
    out.mobile = String(body.mobile).trim();
    out.branch = text(body.branch, "Branch", 100);
  } else if (trackType === "facilitator") {
    out.designation = text(body.designation, "Designation");
    if (!DEPARTMENTS.includes(body.department)) throw new ApiError(400, "Choose the department: Robotics, IoT and Embedded or Software");
    out.department = body.department;
  } else {
    out.company = text(body.company, "Company");
    out.purpose = text(body.purpose, "Purpose", 300);
  }
  return out;
}

/** Maps errors raised by the SQL functions ('CODE:detail') and unique violations to API errors. */
function mapDbError(error) {
  const message = error?.message || "";
  const detail = message.split(":").slice(1).join(":");
  if (error?.code === "23505") {
    if (/email/.test(message)) return new ApiError(400, "this email already exist");
    if (/mobile/.test(message)) return new ApiError(400, "this mobile already exist");
    return new ApiError(400, "Duplicate value");
  }
  if (message.startsWith("INSUFFICIENT_STOCK:")) return new ApiError(400, `Insufficient stock for "${detail}"`);
  if (message.startsWith("PRODUCT_NOT_FOUND:")) return new ApiError(404, `Product not found: ${detail}`);
  if (message.startsWith("ALREADY_RETURNED:")) return new ApiError(400, `"${detail}" has already been returned`);
  if (message.startsWith("HAS_OUTSTANDING:"))
    return new ApiError(
      400,
      `This user still has ${detail} unreturned component(s). Process the return first, then delete the user.`
    );
  if (message.startsWith("INVALID:")) return new ApiError(400, message.slice("INVALID:".length));
  if (message.startsWith("UNAUTHORIZED:")) return new ApiError(401, "Unauthorized access");
  if (message.startsWith("NOT_FOUND:component")) return new ApiError(404, "Component not found");
  if (message.startsWith("NOT_FOUND:")) return new ApiError(404, "User not found");
  // the database setup of the stock ledger (0006) has not been run yet
  if (error?.code === "PGRST202" || error?.code === "42883" || /return_components/.test(message) && /schema cache|does not exist/.test(message))
    return new ApiError(
      503,
      "The database needs the latest update. Run supabase/migrations/0009_change_component_any_line.sql in the Supabase SQL Editor (and 0006 first if you have not run it)."
    );
  return error;
}

async function assertUnique(supabase, { email, mobile }, excludeId) {
  const checks = [
    ["email", email, "this email already exist", (q, v) => q.eq("email", v.toLowerCase())],
    ["mobile", mobile, "this mobile already exist", (q, v) => q.eq("mobile", v)],
  ];
  for (const [, value, message, apply] of checks) {
    if (isBlank(value)) continue;
    let query = apply(supabase.from("tracked_users").select("id"), String(value).trim());
    if (excludeId) query = query.neq("id", excludeId);
    const { data, error } = await query.limit(1);
    if (error) throw error;
    if (data.length > 0) throw new ApiError(400, message);
  }
}

export async function listUsers(supabase) {
  const { data, error } = await supabase
    .from("tracked_users")
    .select(SELECT)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data.map(toUser);
}

export async function getUserById(supabase, id) {
  if (!isUuid(id)) throw new ApiError(404, "User not found");
  const { data, error } = await supabase
    .from("tracked_users")
    .select(SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(404, "User not found");
  return toUser(data);
}

/**
 * Creates the user, their components and deducts stock atomically (SQL function
 * `create_tracked_user`); every issued component is also written to the stock ledger.
 */
export async function createUser(supabase, body) {
  const { name, components } = body;
  const status = body.status;
  const trackType = body.trackType || "student";
  if (!TRACK_TYPES.includes(trackType)) throw new ApiError(400, "Choose Student, Facilitator or Outsider");

  if (isBlank(name)) throw new ApiError(400, "name is required");
  const typeFields = validateTypeFields(trackType, body);
  if (!Array.isArray(components) || components.length === 0)
    throw new ApiError(400, "Component details are required and cannot be empty");
  if (!isValidStatus(status))
    throw new ApiError(400, `Status must be one of ${USER_STATUSES.map((s) => `'${s}'`).join(", ")}`);
  if (status === "returned") throw new ApiError(400, "A new user cannot be created as returned");

  const cleaned = { name: String(name).trim(), ...typeFields };
  const normalized = normalizeComponents(components);

  // Only an email that was given must be unique; the same mobile number may be used for several users.
  await assertUnique(supabase, { email: cleaned.email });

  const { data: id, error } = await supabase.rpc("create_tracked_user", {
    p_name: cleaned.name,
    p_email: cleaned.email,
    p_mobile: cleaned.mobile,
    p_branch: cleaned.branch,
    p_status: status,
    p_components: normalized,
    p_track_type: trackType,
    p_designation: cleaned.designation,
    p_department: cleaned.department,
    p_company: cleaned.company,
    p_purpose: cleaned.purpose,
  });
  if (error) throw mapDbError(error);

  return getUserById(supabase, id);
}

async function assertExists(supabase, id) {
  if (!isUuid(id)) throw new ApiError(404, "User not found");
  const { data, error } = await supabase
    .from("tracked_users")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(404, "User not found");
}

export async function updateUser(supabase, id, body) {
  await assertExists(supabase, id);
  const current = await getUserById(supabase, id);
  const trackType = current.trackType; // the type of a person is fixed once added

  if (body.name !== undefined && isBlank(body.name)) throw new ApiError(400, "name is required");
  // validate the fields of this type (a field that was not sent keeps its current value)
  validateTypeFields(trackType, {
    email: body.email ?? current.email,
    mobile: body.mobile ?? current.mobile,
    branch: body.branch ?? current.branch,
    designation: body.designation ?? current.designation,
    department: body.department ?? current.department,
    company: body.company ?? current.company,
    purpose: body.purpose ?? current.purpose,
  });
  if (body.status !== undefined && !isValidStatus(body.status))
    throw new ApiError(400, `Status must be one of ${USER_STATUSES.map((s) => `'${s}'`).join(", ")}`);
  if (body.components !== undefined && (!Array.isArray(body.components) || body.components.length === 0))
    throw new ApiError(400, "Component details are required and cannot be empty");

  const fields = {
    name: body.name === undefined ? null : String(body.name).trim(),
    // undefined = leave as it is; empty = remove the email
    email: body.email === undefined ? null : isBlank(body.email) ? "" : String(body.email).trim().toLowerCase(),
    mobile: body.mobile === undefined ? null : String(body.mobile).trim(),
    branch: body.branch === undefined ? null : String(body.branch).trim(),
  };
  const only = (key) => (trackType !== "student" && ["email", "mobile", "branch"].includes(key) ? null : undefined);
  const textOrNull = (v) => (v === undefined ? null : String(v).trim());
  const extra = {
    designation: trackType === "facilitator" ? textOrNull(body.designation) : null,
    department: trackType === "facilitator" ? textOrNull(body.department) : null,
    company: trackType === "outsider" ? textOrNull(body.company) : null,
    purpose: trackType === "outsider" ? textOrNull(body.purpose) : null,
  };
  if (only("email") === null) {
    fields.email = null;
    fields.mobile = null;
    fields.branch = null;
  }
  await assertUnique(supabase, { email: fields.email }, id);

  const { error } = await supabase.rpc("update_tracked_user", {
    p_id: id,
    p_name: fields.name,
    p_email: fields.email,
    p_mobile: fields.mobile,
    p_branch: fields.branch,
    p_status: body.status ?? null,
    p_components: body.components === undefined ? null : normalizeEditedComponents(body.components),
    p_designation: extra.designation,
    p_department: extra.department,
    p_company: extra.company,
    p_purpose: extra.purpose,
  });
  if (error) throw mapDbError(error);

  const updated = await getUserById(supabase, id);

  // An older database ignores a changed component without any error - make that visible instead of saying "updated".
  for (const sent of body.components ?? []) {
    if (isBlank(sent.productId)) continue;
    const now = updated.components.find((c) => c.id === sent.id);
    if (now && now.productId !== sent.productId)
      throw new ApiError(
        503,
        "Changing a component needs the latest database update. Run supabase/migrations/0009_change_component_any_line.sql in the Supabase SQL Editor."
      );
  }
  return updated;
}

/**
 * Processes a return: body = { items: [{ componentId, quantity, condition: "good" | "damaged" }] }.
 * Good items go back into the inventory; damaged items do not, and are recorded as scrap.
 */
export async function returnComponents(supabase, id, body) {
  await assertExists(supabase, id);
  const items = body?.items;
  if (!Array.isArray(items) || items.length === 0) throw new ApiError(400, "Choose at least one component to return");

  const normalized = items.map((it) => {
    const quantity = Number(it?.quantity);
    if (!isUuid(it?.componentId)) throw new ApiError(400, "Component id is required");
    if (!Number.isInteger(quantity) || quantity <= 0) throw new ApiError(400, "Return quantity must be a whole number greater than 0");
    if (it.condition !== "good" && it.condition !== "damaged")
      throw new ApiError(400, "Select the condition of the returned component: Good or Damaged");
    return { component_id: it.componentId, quantity, condition: it.condition };
  });

  const { error } = await supabase.rpc("return_components", { p_user_id: id, p_items: normalized });
  if (error) throw mapDbError(error);

  return getUserById(supabase, id);
}

export async function deleteUser(supabase, id) {
  await assertExists(supabase, id);
  const { error } = await supabase.from("tracked_users").delete().eq("id", id);
  if (error) throw mapDbError(error);
}
