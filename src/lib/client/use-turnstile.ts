"use client";

import { useCallback, useEffect, useRef } from "react";
import { getClientEnv } from "@/env";

/**
 * Cloudflare Turnstile, invisible mode. `getToken` runs the check and resolves
 * with a one-time token, or undefined if the widget could not run. The server
 * decides what to do with a missing token (a real deployment refuses it).
 * Docs: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/
 */

/**
 * Cloudflare's official invisible test key (always passes). Used only when no
 * site key is configured. Real deployments are required to have a real key
 * (src/env.ts refuses to start without one), so this never runs in production.
 */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000BB";

const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const TOKEN_TIMEOUT_MS = 15_000;

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      size: "invisible";
      execution: "execute";
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
    },
  ): string;
  execute(widgetId: string): void;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi | undefined> | undefined;

function loadScript(): Promise<TurnstileApi | undefined> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      scriptPromise = undefined;
      resolve(undefined);
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function useTurnstile() {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const pending = useRef<((token: string | undefined) => void) | null>(null);

  useEffect(() => {
    return () => {
      if (widgetId.current && window.turnstile) {
        window.turnstile.remove(widgetId.current);
      }
      widgetId.current = null;
    };
  }, []);

  const getToken = useCallback(async (): Promise<string | undefined> => {
    const api = await loadScript();
    const container = containerRef.current;
    if (!api || !container) return undefined;

    const sitekey =
      getClientEnv().NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? TURNSTILE_TEST_SITE_KEY;

    return new Promise<string | undefined>((resolve) => {
      const finish = (token: string | undefined) => {
        window.clearTimeout(timer);
        pending.current = null;
        resolve(token);
      };
      const timer = window.setTimeout(
        () => finish(undefined),
        TOKEN_TIMEOUT_MS,
      );
      pending.current = finish;

      try {
        if (widgetId.current === null) {
          widgetId.current = api.render(container, {
            sitekey,
            size: "invisible",
            execution: "execute",
            callback: (token) => pending.current?.(token),
            "error-callback": () => pending.current?.(undefined),
            "expired-callback": () => pending.current?.(undefined),
          });
        } else {
          // A token works once. Start a fresh check for every request.
          api.reset(widgetId.current);
        }
        api.execute(widgetId.current);
      } catch {
        finish(undefined);
      }
    });
  }, []);

  return { containerRef, getToken };
}
