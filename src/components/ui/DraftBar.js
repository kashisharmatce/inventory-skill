"use client";

/** Small note at the top of an Add form: shows when something is typed (saved as a draft) and lets the user discard it. */
export default function DraftBar({ show, onClear }) {
  if (!show) return null;
  return (
    <div className="draft-bar" role="status">
      <span>Draft saved - it stays here if you close this form.</span>
      <button type="button" onClick={onClear}>Clear draft</button>
    </div>
  );
}
