"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export const MONETAG_ZONE_ID = "12436812";
export const MONETAG_SCRIPT_SRC = "https://nap5k.com/tag.min.js";

const PROTECTED_PREFIXES = ["/auction", "/multiplayer/room", "/multiplayer/join"];
const ALLOWED_EXACT = new Set(["/", "/mode", "/select-franchise", "/confirm-franchise", "/multiplayer"]);
const ALLOWED_PREFIXES = ["/results"];

let monetagAttempted = false;

export function isMonetagAllowedPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return false;
  }
  if (ALLOWED_EXACT.has(pathname)) return true;
  return ALLOWED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function isMonetagEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_MONETAG_ENABLED;
  if (flag === "false") return false;
  if (flag === "true") return true;
  return process.env.NODE_ENV === "production";
}

/**
 * Centralized, single-injection Monetag loader.
 * - Preserves exact zone ID (12436812) and script URL (https://nap5k.com/tag.min.js).
 * - Injects at most once per page session, safe under React Strict Mode and navigation.
 * - Never injects on live auction floors (/auction, /multiplayer/room/*) or invite auto-join (/multiplayer/join).
 * - Fails silently if blocked by ad blockers or network errors.
 */
export function MonetagLoader() {
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (!isMonetagEnabled()) return;
    if (!isMonetagAllowedPath(pathname)) return;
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
  }, [pathname]);

  return null;
}
