"use client";

import { useEffect } from "react";

export const MONETAG_ZONE_ID = "12436812";
export const MONETAG_SCRIPT_SRC = "https://nap5k.com/tag.min.js";

let monetagAttempted = false;

export function isMonetagEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_MONETAG_ENABLED;
  if (flag === "false") return false;
  if (flag === "true") return true;
  return process.env.NODE_ENV === "production";
}

/**
 * Global, single-injection Monetag loader mounted in RootLayout.
 * - Preserves exact zone ID (12436812) and script URL (https://nap5k.com/tag.min.js).
 * - Injects once per browser session across all routes and SPA navigations.
 * - Safe under React Strict Mode (module flag + DOM selector guard).
 * - Non-blocking (async) and fails gracefully if blocked by ad blockers or network errors.
 */
export function MonetagLoader() {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (!isMonetagEnabled()) return;
    if (monetagAttempted) return;
    if (document.querySelector(`script[data-zone="${MONETAG_ZONE_ID}"]`)) {
      monetagAttempted = true;
      return;
    }

    monetagAttempted = true;
    try {
      const target = [document.documentElement, document.body].filter(Boolean).pop();
      if (!target) return;

      const script = document.createElement("script");
      script.dataset.zone = MONETAG_ZONE_ID;
      script.src = MONETAG_SCRIPT_SRC;
      script.async = true;
      script.onerror = () => {
        // Gracefully ignore ad-blocker or provider load failures without retrying
      };
      target.appendChild(script);
    } catch {
      // Never allow ad script errors to disrupt the application
    }
  }, []);

  return null;
}
