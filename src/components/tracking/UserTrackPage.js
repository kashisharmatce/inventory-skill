"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Card, Col, Container, Form, InputGroup, Modal, Row } from "react-bootstrap";
import { toast } from "react-toastify";
import { CiSearch } from "react-icons/ci";
import { BiSolidMessageSquareAdd } from "react-icons/bi";
import { api } from "@/lib/api";
import Field from "@/components/ui/Field";
import ConfirmModal from "@/components/ui/ConfirmModal";
import SummaryCards from "@/components/ui/SummaryCards";
import { LuBoxes, LuClock, LuTrendingUp, LuUsers } from "react-icons/lu";
import { mostIssuedItem } from "@/lib/stats";
import ComponentRows, { EMPTY_COMPONENT, validateComponents } from "./ComponentRows";
import UserTable from "./UserTable";
import TypeFields from "./TypeFields";
import { clearDraft, readDraft, useDraftSaver } from "@/lib/draft";
import DraftBar from "@/components/ui/DraftBar";

import { TRACK_TYPES, typeLabel } from "./trackTypes";

const EMPTY_USER = {
  trackType: "student", name: "", email: "", mobile: "", branch: "",
  designation: "", department: "", company: "", purpose: "", status: "active",
};

const DRAFT_KEY = "tracking-add";
const EMPTY_JSON = JSON.stringify({ form: EMPTY_USER, components: [] });

export default function UserTrackPage() {
  const [users, setUsers] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_USER);
  const [components, setComponents] = useState([]);
  const [saving, setSaving] = useState(false);
  const [confirmAdd, setConfirmAdd] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterType, setFilterType] = useState("");
  useDraftSaver(DRAFT_KEY, { form, components }, showModal, EMPTY_JSON);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await api("/user");
      setUsers(res.data);
    } catch (error) {
      toast.error(error.message || "Error fetching user data");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      const res = await api("/storage");
      setProducts(res.data);
    } catch (error) {
      toast.error(error.message || "Error fetching products");
    }
  }, []);

  useEffect(() => {
    fetchUsers();
    fetchProducts();
  }, [fetchUsers, fetchProducts]);

  const trackingCards = useMemo(() => {
    const show = (v) => (loading ? "…" : v);
    const item = mostIssuedItem(users);
    const units = products.reduce((sum, p) => sum + (Number(p.quantity) || 0), 0);
    return [
      { key: "total", Icon: LuUsers, badge: "Overview", title: "Total Users",
        value: show(users.length), note: "Users registered for tracking" },
      { key: "item", Icon: LuTrendingUp, badge: "Popular", title: "Most Issued Item",
        value: show(item ? item.name : "—"), note: item ? `${item.qty} units issued` : "No components issued yet" },
      { key: "pending", Icon: LuClock, badge: "Attention", title: "Pending Return",
        value: show(users.filter((u) => u.outstanding > 0).length), note: "Users who still hold components" },
      { key: "available", Icon: LuBoxes, badge: "Stock", title: "Available Components",
        value: show(units.toLocaleString("en-IN")), note: "Units available in stock" },
    ];
  }, [users, products, loading]);

  const filteredUsers = useMemo(
    () =>
      users.filter(
        (user) =>
          user.name.toLowerCase().includes(searchTerm.toLowerCase()) &&
          (filterStatus ? user.status === filterStatus : true) &&
          (filterType ? user.trackType === filterType : true)
      ),
    [users, searchTerm, filterStatus, filterType]
  );

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const openModal = () => {
    const draft = readDraft(DRAFT_KEY);
    setForm(draft?.form ? { ...EMPTY_USER, ...draft.form } : EMPTY_USER);
    setComponents(Array.isArray(draft?.components) ? draft.components : []);
    setShowModal(true);
    if (draft) toast.info("Your unsaved draft was restored");
    fetchProducts(); // always start from the latest stock (others may have issued items meanwhile)
  };

  // Check the components against the current stock before asking for confirmation
  const requestSave = () => {
    const problem = validateComponents(components, products);
    if (problem) {
      toast.error(problem);
      return;
    }
    setConfirmAdd(true);
  };

  const handleComponentChange = (index, patch) =>
    setComponents((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  const handleSave = async () => {
    setSaving(true);
    try {
      // The server creates the user and deducts stock in one transaction.
      await api("/user", { method: "POST", body: { ...form, components } });
      toast.success(`"${form.name}" added and stock updated`);
      clearDraft(DRAFT_KEY);
      setShowModal(false);
      await Promise.all([fetchUsers(), fetchProducts()]);
    } catch (error) {
      toast.error(error.message || "Error while saving user and updating stock");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal show={showModal} onHide={() => setShowModal(false)} backdrop="static" keyboard={false}>
        <Modal.Header closeButton>
          <Modal.Title>Fill User Details</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <DraftBar show={JSON.stringify({ form, components }) !== EMPTY_JSON} onClear={() => { setForm(EMPTY_USER); setComponents([]); }} />
          <Form>
            <Form.Group className="mb-2" controlId="formTrackType">
              <Form.Label>User Type</Form.Label>
              <Form.Control as="select" name="trackType" value={form.trackType} onChange={handleChange}>
                {TRACK_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </Form.Control>
            </Form.Group>
            <TypeFields type={form.trackType} values={form} onChange={handleChange} prefix="form" />

            {components.length === 0 && (
              <Button className="save" onClick={() => setComponents([{ ...EMPTY_COMPONENT }])}>
                +product
              </Button>
            )}
            <ComponentRows
              components={components}
              products={products}
              onChange={handleComponentChange}
              onAdd={() => setComponents((prev) => [...prev, { ...EMPTY_COMPONENT }])}
              onRemove={(index) => setComponents((prev) => prev.filter((_, i) => i !== index))}
            />

            <Form.Group controlId="formStatus">
              <Form.Label>Status</Form.Label>
              <Form.Control as="select" name="status" value={form.status} onChange={handleChange}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="pending">Pending</option>
              </Form.Control>
              <Form.Text muted>When the components come back, use the Return button in the table - it asks whether each one is in good or damaged condition.</Form.Text>
            </Form.Group>
          </Form>
        </Modal.Body>
        <Modal.Footer>
          <Button className="cancel" onClick={() => setShowModal(false)}>Cancel</Button>
          <Button className="save" onClick={requestSave} disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
        </Modal.Footer>
      </Modal>

      <Container fluid className="flex-grow-1">
        <SummaryCards cards={trackingCards} />

        <Row className="mb-3">
          <Col xs={12} md={4} className="mb-2 mb-md-0">
            <InputGroup>
              <Form.Control
                type="text"
                placeholder="Type here to search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <InputGroup.Text>
                <CiSearch />
              </InputGroup.Text>
            </InputGroup>
          </Col>
          <Col xs={6} md={2} className="mb-2 mb-md-0">
            <Form.Control as="select" aria-label="Filter by user type" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="">Filter by user type</option>
              {TRACK_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </Form.Control>
          </Col>
          <Col xs={6} md={3} className="mb-2 mb-md-0">
            <Form.Control as="select" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">Filter by status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="pending">Pending</option>
              <option value="returned">Returned</option>
            </Form.Control>
          </Col>
          <Col xs={12} md={3} className="d-flex justify-content-end">
            <Button onClick={openModal} className="button-add-product">
              <BiSolidMessageSquareAdd size={20} /> Add
            </Button>
          </Col>
        </Row>

        <Row>
          <Col xs={12}>
            <Card>
              <Card.Body>
                <Card.Title>User Details</Card.Title>
                <div className="table-container table-scroll">
                  <UserTable users={filteredUsers} products={products} loading={loading} onChanged={() => Promise.all([fetchUsers(), fetchProducts()])} />
                </div>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
      <ConfirmModal
        show={confirmAdd}
        busy={saving}
        title="Add user?"
        message={`Do you want to add the ${typeLabel(form.trackType).toLowerCase()} "${form.name}"?`}
        confirmLabel="Yes, add"
        busyLabel="Saving..."
        onConfirm={async () => {
          await handleSave();
          setConfirmAdd(false);
        }}
        onCancel={() => setConfirmAdd(false)}
      />
    </>
  );
}
