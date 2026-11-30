export const TRACK_TYPES = [
  { value: "student", label: "Student" },
  { value: "facilitator", label: "Facilitator" },
  { value: "outsider", label: "Outsider" },
];
export const DEPARTMENTS = ["Robotics", "IoT and Embedded", "Software"];
export const typeLabel = (value) => TRACK_TYPES.find((t) => t.value === value)?.label || "Student";

/** The details that belong to a person's type, as [label, value] pairs (for the table and the view popup). */
export function detailLines(u) {
  if (u.trackType === "facilitator")
    return [["Designation", u.designation || "-"], ["Department", u.department || "-"]];
  if (u.trackType === "outsider") return [["Company", u.company || "-"], ["Purpose", u.purpose || "-"]];
  return [["Branch", u.branch || "-"]];
}
