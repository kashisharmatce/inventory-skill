"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Col, Container, Form, Modal, Row } from "react-bootstrap";
import { toast } from "react-toastify";
import { BiSolidMessageSquareAdd } from "react-icons/bi";
import { FaEye } from "react-icons/fa";
import { FaTrashCan } from "react-icons/fa6";
import { LuBot, LuClipboardPen, LuCode, LuCpu, LuDownload, LuFileText, LuWallet } from "react-icons/lu";
import { TiArrowUnsorted } from "react-icons/ti";
import { api, apiUpload } from "@/lib/api";
import { formatBytes } from "@/lib/attachments";
import { formatDate } from "@/lib/format";
import Field from "@/components/ui/Field";
import ConfirmModal from "@/components/ui/ConfirmModal";
import SummaryCards from "@/components/ui/SummaryCards";
import { clearDraft, readDraft, useDraftSaver } from "@/lib/draft";
import DraftBar from "@/components/ui/DraftBar";


const DEPARTMENTS = ["Robotics", "IoT and Embedded", "Software"];
const MAX_BILL_BYTES = 3 * 1024 * 1024;
const BILL_EXT = ["pdf", "png", "jpg", "jpeg", "webp", "gif"];
const today = () => new Date().toISOString().slice(0, 10);
const rupees = (v) => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const extOf = (name = "") => (name.includes(".") ? name.split(".").pop().toLowerCase() : "");
const isPdf = (mime) => mime === "application/pdf";
const billUrl = (id, download) => `/api/invoice/${id}/bill${download ? "?download=1" : ""}`;
const emptyForm = () => ({ date: today(), facilitatorName: "", department: "", amount: "" });

function validate(form, file, { needFile }) {
  const errors = {};
  if (!form.date) errors.date = "Choose the invoice date";
  if (!form.facilitatorName.trim()) errors.facilitatorName = "Enter the facilitator name";
  if (!DEPARTMENTS.includes(form.department)) errors.department = "Choose the department";
  const amount = Number(form.amount);
  if (form.amount === "" || !Number.isFinite(amount) || amount <= 0) errors.amount = "Enter the amount (more than 0)";
  if (file) {
    if (!BILL_EXT.includes(extOf(file.name))) errors.file = "The bill must be a PDF or an image (PNG, JPG, WEBP, GIF)";
    else if (file.size > MAX_BILL_BYTES) errors.file = "The bill is too large (maximum 3 MB)";
  } else if (needFile) {
    errors.file = "Upload the bill (PDF or image)";
  }
  return errors;
}

const DRAFT_KEY = "invoice-add";

export default function InvoicePage() {
  const [invoices, setInvoices] = useState([]);
  const [facilitators, setFacilitators] = useState([]); // from the Tracking page
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [fDept, setFDept] = useState("");
  const [fFacilitator, setFFacilitator] = useState("");
  const [fMonth, setFMonth] = useState(""); // YYYY-MM

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [viewing, setViewing] = useState(null);
  const [confirm, setConfirm] = useState(null); // { type: "save" } | { type: "delete", invoice }
  const [working, setWorking] = useState(false);
  const fileInput = useRef(null);
  const emptyJson = JSON.stringify(emptyForm());
  useDraftSaver(DRAFT_KEY, form, showForm && !editing, emptyJson);

  const load = useCallback(async () => {
    try {
      const [inv, users] = await Promise.all([api("/invoice"), api("/user")]);
      setInvoices(inv.data);
      setFacilitators(users.data.filter((u) => u.trackType === "facilitator"));
      setLoadError("");
    } catch (error) {
      setLoadError(error.message || "Error loading the invoices");
      toast.error(error.message || "Error loading the invoices");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ---- department-wise totals (they follow the facilitator and month filters, and always list every department) ----
  const baseFiltered = useMemo(
    () =>
      invoices.filter(
        (i) => (!fFacilitator || i.facilitatorName === fFacilitator) && (!fMonth || String(i.date).startsWith(fMonth))
      ),
    [invoices, fFacilitator, fMonth]
  );
  const totals = useMemo(() => {
    const t = Object.fromEntries(DEPARTMENTS.map((d) => [d, { sum: 0, count: 0 }]));
    for (const i of baseFiltered) if (t[i.department]) {
      t[i.department].sum += i.amount;
      t[i.department].count += 1;
    }
    return t;
  }, [baseFiltered]);
  const grand = DEPARTMENTS.reduce((s, d) => s + totals[d].sum, 0);
  const count = (d) => `${totals[d].count} invoice${totals[d].count === 1 ? "" : "s"}`;
  const show = (v) => (loading ? "…" : v);
  const cards = [
    { key: "robotics", Icon: LuBot, badge: "Department", title: "Robotics", value: show(rupees(totals.Robotics.sum)), note: count("Robotics") },
    { key: "iot", Icon: LuCpu, badge: "Department", title: "IoT and Embedded", value: show(rupees(totals["IoT and Embedded"].sum)), note: count("IoT and Embedded") },
    { key: "software", Icon: LuCode, badge: "Department", title: "Software", value: show(rupees(totals.Software.sum)), note: count("Software") },
    { key: "total", Icon: LuWallet, badge: "Total", title: "Total Expenditure", value: show(rupees(grand)), note: `${baseFiltered.length} invoice${baseFiltered.length === 1 ? "" : "s"} in all departments` },
  ];

  const visible = useMemo(() => baseFiltered.filter((i) => !fDept || i.department === fDept), [baseFiltered, fDept]);
  const facilitatorFilterNames = useMemo(() => [...new Set(invoices.map((i) => i.facilitatorName))].sort((a, b) => a.localeCompare(b)), [invoices]);
  const filtersOn = fDept || fFacilitator || fMonth;

  // ---- add / edit ----
  const formFacilitatorNames = useMemo(() => {
    // suggestions while typing: the facilitators of the Tracking page
    const names = new Set(facilitators.map((f) => f.name));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [facilitators]);

  const resetFile = () => {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const openAdd = () => {
    setEditing(null);
    const draft = readDraft(DRAFT_KEY);
    setForm(draft ? { ...emptyForm(), ...draft } : emptyForm());
    resetFile();
    if (draft) toast.info("Your unsaved draft was restored (choose the bill file again)");
    setErrors({});
    setShowForm(true);
  };

  const openEdit = (inv) => {
    setEditing(inv);
    setForm({ date: inv.date, facilitatorName: inv.facilitatorName, department: inv.department, amount: String(inv.amount) });
    resetFile();
    setErrors({});
    setShowForm(true);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === "facilitatorName") {
        const f = facilitators.find((x) => x.name.toLowerCase() === value.trim().toLowerCase());
        if (f?.department) next.department = f.department; // the facilitator's own department (can still be changed)
      }
      return next;
    });
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const requestSave = () => {
    const found = validate(form, file, { needFile: !editing });
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error(Object.values(found)[0]);
      return;
    }
    setConfirm({ type: "save" });
  };

  const performSave = async () => {
    const data = new FormData();
    data.append("date", form.date);
    data.append("facilitatorName", form.facilitatorName.trim());
    data.append("facilitatorId", facilitators.find((f) => f.name.toLowerCase() === form.facilitatorName.trim().toLowerCase())?.id ?? "");
    data.append("department", form.department);
    data.append("amount", form.amount);
    if (file) data.append("file", file);
    if (editing) {
      await apiUpload(`/invoice/${editing.id}`, data, "PUT");
      toast.success("Invoice updated successfully");
    } else {
      await apiUpload("/invoice", data);
      toast.success("Invoice added successfully");
    }
    if (!editing) clearDraft(DRAFT_KEY);
    setShowForm(false);
  };

  const performDelete = async (inv) => {
    await api(`/invoice/${inv.id}`, { method: "DELETE" });
    toast.success("Invoice deleted successfully");
  };

  const handleConfirm = async () => {
    setWorking(true);
    try {
      if (confirm.type === "save") await performSave();
      else if (confirm.type === "delete") await performDelete(confirm.invoice);
      await load();
    } catch (error) {
      toast.error(error.message || "Something went wrong");
    } finally {
      setConfirm(null);
      setWorking(false);
    }
  };

  const confirmText = () => {
    if (confirm?.type === "delete")
      return {
        title: "Delete this invoice?",
        message: `Delete the invoice of "${confirm.invoice.facilitatorName}" dated ${formatDate(confirm.invoice.date)} (${rupees(confirm.invoice.amount)}) and its uploaded bill? This cannot be undone.`,
        label: "Yes, delete", busy: "Deleting...", danger: true,
      };
    return editing
      ? { title: "Save changes?", message: `Save the changes to this invoice of "${editing.facilitatorName}"?`, label: "Yes, save", busy: "Saving...", danger: false }
      : { title: "Add invoice?", message: `Add an invoice of ${rupees(form.amount)} for "${form.facilitatorName}" (${form.department})?`, label: "Yes, add", busy: "Saving...", danger: false };
  };
  const ct = confirmText();

  return (
    <>
      {/* Add / edit an invoice */}
      <Modal show={showForm} onHide={() => !working && setShowForm(false)} backdrop="static" keyboard={false}>
        <Modal.Header closeButton>
          <Modal.Title>{editing ? "Update Invoice" : "Add Invoice"}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {!editing && <DraftBar show={JSON.stringify(form) !== emptyJson} onClear={() => { setForm(emptyForm()); resetFile(); }} />}
          <Form noValidate onSubmit={(e) => e.preventDefault()}>
            <Field id="invDate" label="Date" type="date" name="date" value={form.date} onChange={handleChange} error={errors.date} />
            <Field id="invFacilitator" label="Facilitator Name" error={errors.facilitatorName}>
              <Form.Control type="text" name="facilitatorName" list="invFacilitatorList" autoComplete="off" maxLength={150}
                placeholder="Type the facilitator name" value={form.facilitatorName} onChange={handleChange} isInvalid={!!errors.facilitatorName} />
              <datalist id="invFacilitatorList">
                {formFacilitatorNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </Field>
            <Field id="invDepartment" label="Department" error={errors.department}>
              <Form.Control as="select" name="department" value={form.department} onChange={handleChange} isInvalid={!!errors.department}>
                <option value="">Select department</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </Form.Control>
            </Field>
            <Field id="invAmount" label="Amount" type="number" min="0" step="0.01" name="amount" placeholder="Enter the invoice amount"
              value={form.amount} onChange={handleChange} error={errors.amount} />
            <Field id="invBill" label={editing ? "Upload Bill (PDF/Image) - optional, replaces the current bill" : "Upload Bill (PDF/Image)"} error={errors.file}>
              <Form.Control
                ref={fileInput}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,application/pdf,image/*"
                isInvalid={!!errors.file}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setErrors((prev) => ({ ...prev, file: undefined }));
                }}
              />
            </Field>
            {editing && !file && (
              <Form.Text muted className="d-block">
                Current bill: {editing.billName} ({formatBytes(editing.billSize)}). Leave the file empty to keep it.
              </Form.Text>
            )}
            {file && <Form.Text muted className="d-block">{file.name} ({formatBytes(file.size)})</Form.Text>}
            <Form.Text muted className="d-block">PDF or image, up to 3 MB.</Form.Text>
          </Form>
        </Modal.Body>
        <Modal.Footer>
          <Button className="cancel" onClick={() => setShowForm(false)} disabled={working}>Cancel</Button>
          <Button className="save" onClick={requestSave} disabled={working}>Save</Button>
        </Modal.Footer>
      </Modal>

      {/* View an invoice and preview its bill */}
      <Modal show={!!viewing} onHide={() => setViewing(null)} size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Invoice Details</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {viewing && (
            <>
              <div className="pay-details">
                <div><span>Date</span><strong>{formatDate(viewing.date)}</strong></div>
                <div><span>Amount</span><strong>{rupees(viewing.amount)}</strong></div>
                <div><span>Facilitator</span><strong>{viewing.facilitatorName}</strong></div>
                <div><span>Department</span><strong>{viewing.department}</strong></div>
                <div className="pay-details__wide"><span>Bill</span><strong>{viewing.billName} ({formatBytes(viewing.billSize)})</strong></div>
              </div>
              <div className="invoice-preview">
                {isPdf(viewing.billMime) ? (
                  <iframe title="Bill preview" src={billUrl(viewing.id)} />
                ) : (
                  <img src={billUrl(viewing.id)} alt={`Bill of ${viewing.facilitatorName}`} />
                )}
              </div>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          {viewing && (
            <a className="btn save" href={billUrl(viewing.id, true)} download={viewing.billName}>
              <LuDownload /> Download Bill
            </a>
          )}
          <Button className="cancel" onClick={() => setViewing(null)}>Close</Button>
        </Modal.Footer>
      </Modal>

      <Container fluid className="flex-grow-1">
        <SummaryCards cards={cards} />

        <Row className="mb-3 g-2">
          <Col xs={12} md={3}>
            <Form.Control as="select" aria-label="Filter by department" value={fDept} onChange={(e) => setFDept(e.target.value)}>
              <option value="">Filter by department</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </Form.Control>
          </Col>
          <Col xs={12} md={3}>
            <Form.Control as="select" aria-label="Filter by facilitator name" value={fFacilitator} onChange={(e) => setFFacilitator(e.target.value)}>
              <option value="">Filter by facilitator name</option>
              {facilitatorFilterNames.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Form.Control>
          </Col>
          <Col xs={8} md={3}>
            <Form.Control type="month" aria-label="Filter by invoice month" title="Invoice month" value={fMonth} onChange={(e) => setFMonth(e.target.value)} />
          </Col>
          <Col xs={4} md={3} className="d-flex justify-content-end gap-2">
            {filtersOn && (
              <Button className="cancel" onClick={() => { setFDept(""); setFFacilitator(""); setFMonth(""); }}>Clear</Button>
            )}
            <Button onClick={openAdd} className="button-add-product">
              <BiSolidMessageSquareAdd size={20} /> Add
            </Button>
          </Col>
        </Row>

        <Row>
          <Col xs={12}>
            <Card>
              <Card.Body>
                <Card.Title>Invoices</Card.Title>
                <div className="audit-count">{loading ? "Loading..." : `${visible.length} invoice${visible.length === 1 ? "" : "s"}`}</div>
                <div className="table table-scroll">
                  <table className="table table-striped table-bordered table-hover admin-table pay-table">
                    <thead>
                      <tr>
                        <th>Sl.No</th>
                        <th>Date <TiArrowUnsorted /></th>
                        <th className="cell-start">Facilitator Name <TiArrowUnsorted /></th>
                        <th>Department</th>
                        <th>Amount</th>
                        <th>Bill</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.length === 0 && (
                        <tr>
                          <td colSpan={7} className={loadError ? "text-danger" : ""}>
                            {loading
                              ? "Loading..."
                              : loadError
                                ? loadError
                                : invoices.length === 0
                                  ? "No invoices yet. Click Add to add the first one."
                                  : "No invoices match the filters"}
                          </td>
                        </tr>
                      )}
                      {visible.map((inv, i) => (
                        <tr key={inv.id}>
                          <td>{i + 1}</td>
                          <td>{formatDate(inv.date)}</td>
                          <td className="cell-start">{inv.facilitatorName}</td>
                          <td>{inv.department}</td>
                          <td><strong>{rupees(inv.amount)}</strong></td>
                          <td>
                            <button type="button" className="invoice-bill" onClick={() => setViewing(inv)} title={inv.billName}>
                              <LuFileText aria-hidden="true" /> {isPdf(inv.billMime) ? "PDF" : "Image"}
                            </button>
                          </td>
                          <td>
                            <Button className="button-add-product1" onClick={() => setViewing(inv)} aria-label="View invoice" title="View invoice">
                              <FaEye size={20} />
                            </Button>
                            <a className="btn button-add-product1" href={billUrl(inv.id, true)} download={inv.billName} aria-label="Download bill" title="Download bill">
                              <LuDownload size={20} />
                            </a>
                            <Button className="button-add-product3" onClick={() => openEdit(inv)} aria-label="Edit invoice" title="Edit invoice">
                              <LuClipboardPen size={20} />
                            </Button>
                            <Button className="button-add-product1" onClick={() => setConfirm({ type: "delete", invoice: inv })} aria-label="Delete invoice" title="Delete invoice">
                              <FaTrashCan size={20} />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="audit-note audit-note--footer">
                  Invoices are separate records - they are not linked to inventory items or stock. The department totals above follow the facilitator and month filters.
                </p>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>

      <ConfirmModal
        show={!!confirm}
        danger={ct.danger}
        busy={working}
        title={ct.title}
        message={ct.message}
        confirmLabel={ct.label}
        busyLabel={ct.busy}
        onConfirm={handleConfirm}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
