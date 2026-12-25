"use client";

import { useSyncExternalStore } from "react";

// Theme preference lives in the browser only (admin panel). The class sits
// on <html> so portalled dialogs and menus inherit the dark palette too.
export const ADMIN_THEME_KEY = "admin-theme";
const THEME_CHANGE_EVENT = "admin-theme-change";

function subscribe(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange);
}

function getSnapshot() {
  return document.documentElement.classList.contains("dark");
}

function getServerSnapshot() {
  return false;
}

export function applyAdminTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
}

export function applyStoredAdminTheme() {
  let dark = false;
  try {
    dark = localStorage.getItem(ADMIN_THEME_KEY) === "dark";
  } catch {
    // Storage can be unavailable (private mode); stay light.
    dark = false;
  }
  applyAdminTheme(dark);
}

export function useAdminTheme() {
  const dark = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function setDark(next: boolean) {
    applyAdminTheme(next);
    try {
      localStorage.setItem(ADMIN_THEME_KEY, next ? "dark" : "light");
    } catch {
      // The theme still changes for this visit if storage is unavailable.
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  return { dark, setDark };
}
