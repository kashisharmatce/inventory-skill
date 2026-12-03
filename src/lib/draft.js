"use client";

import { useEffect } from "react";

// Unsaved form data ("drafts") is kept in the browser tab's session storage, so closing a form by accident
// (or reloading the page) does not lose what was typed. A draft is removed when the form is saved or cleared.

export function readDraft(key) {
  try {
    const raw = window.sessionStorage.getItem(`draft:${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearDraft(key) {
  try {
    window.sessionStorage.removeItem(`draft:${key}`);
  } catch {
    // storage unavailable: drafts just are not kept
  }
}

/** While the form is open (`active`), keeps `value` as the draft - or removes the draft when it equals the empty form. */
export function useDraftSaver(key, value, active, emptyJson) {
  const json = JSON.stringify(value);
  useEffect(() => {
    if (!active) return;
    try {
      if (json === emptyJson) window.sessionStorage.removeItem(`draft:${key}`);
      else window.sessionStorage.setItem(`draft:${key}`, json);
    } catch {
      // storage unavailable
    }
  }, [key, json, active, emptyJson]);
}
