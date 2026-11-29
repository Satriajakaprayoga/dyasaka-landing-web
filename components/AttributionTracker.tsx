"use client";

import { useEffect } from "react";
import {
  chooseAttribution,
  parseAttribution,
  readAttribution,
  saveAttribution,
} from "@/lib/attribution";

/**
 * First meaningful touch: UTM source, external referrer, then direct.
 * A stored `direct` may upgrade to a later real channel; a real channel
 * is never overwritten. No cookies and no PII.
 */
export default function AttributionTracker() {
  useEffect(() => {
    const next = parseAttribution(
      window.location.search,
      document.referrer,
      window.location.hostname,
    );
    saveAttribution(chooseAttribution(readAttribution(), next));
  }, []);

  return null;
}
