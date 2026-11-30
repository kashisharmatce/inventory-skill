"use client";

import { Form } from "react-bootstrap";
import Field from "@/components/ui/Field";
import { DEPARTMENTS } from "./trackTypes";

/** The fields that belong to the chosen Track Type. `prefix` keeps element ids unique ("form" / "edit"). */
export default function TypeFields({ type, values, onChange, prefix }) {
  const v = (k) => values?.[k] ?? "";
  if (type === "facilitator")
    return (
      <>
        <Field id={`${prefix}Name`} label="Name" type="text" name="name" placeholder="Enter name" value={v("name")} onChange={onChange} required />
        <Field id={`${prefix}Designation`} label="Designation" type="text" name="designation" placeholder="Enter designation"
          value={v("designation")} onChange={onChange} required />
        <Form.Group className="mb-2" controlId={`${prefix}Department`}>
          <Form.Label>Department</Form.Label>
          <Form.Control as="select" name="department" value={v("department")} onChange={onChange}>
            <option value="">Select department</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </Form.Control>
        </Form.Group>
      </>
    );
  if (type === "outsider")
    return (
      <>
        <Field id={`${prefix}Name`} label="Name" type="text" name="name" placeholder="Enter name" value={v("name")} onChange={onChange} required />
        <Field id={`${prefix}Company`} label="Company" type="text" name="company" placeholder="Enter company" value={v("company")} onChange={onChange} required />
        <Field id={`${prefix}Purpose`} label="Purpose" type="text" name="purpose" placeholder="Enter purpose" value={v("purpose")} onChange={onChange} required />
      </>
    );
  // student: exactly the form that existed before
  return (
    <>
      <Field id={`${prefix}Name`} label="Name" type="text" name="name" placeholder="Enter User Name" value={v("name")} onChange={onChange} required />
      <Field id={`${prefix}Email`} label="Email (optional)" type="text" name="email" placeholder="Enter email (optional)" value={v("email")} onChange={onChange} />
      <Field id={`${prefix}Mobile`} label="Contact" type="text" name="mobile" placeholder="Enter mobile number" value={v("mobile")} onChange={onChange} required />
      <Field id={`${prefix}Branch`} label="Branch" type="text" name="branch" placeholder="Enter branch" value={v("branch")} onChange={onChange} required />
    </>
  );
}
