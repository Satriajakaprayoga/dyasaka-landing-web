"use client";

import { useEffect } from "react";
import { applyStoredAdminTheme } from "./useAdminTheme";

// Re-applies the saved theme when the admin panel mounts and removes the
// dark class when it unmounts, so public pages and the login page stay
// light after client-side navigation.
export default function AdminThemeSync() {
  useEffect(() => {
    applyStoredAdminTheme();
    return () => {
      document.documentElement.classList.remove("dark");
    };
  }, []);

  return null;
}
