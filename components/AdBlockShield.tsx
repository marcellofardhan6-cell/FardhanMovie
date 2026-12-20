"use client";

import { useEffect } from "react";

const BLOCKED_AD_HOST_PATTERN =
  /(doubleclick\.net|googlesyndication\.com|popads\.net|popcash\.net|propellerads\.com|adsterra\.com|highperformanceformat\.com|profitablegatecpm\.com|predictivdisplay\.com|yamaexchange\.com|cdn4ads\.com|luugy\.com|gussiessmutchy\.com|adsco\.re|histats\.com|dtscout\.com|tynt\.com|accountut\.com|ozlinedsp\.com|newshinyd\.com|exoclick\.com|juicyads\.com|clickadu\.com|monetag\.com|hilltopads\.net)/i;

function isAdUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url, window.location.href);
    if (parsed.origin === window.location.origin) return false;
    return BLOCKED_AD_HOST_PATTERN.test(parsed.hostname);
  } catch {
    return BLOCKED_AD_HOST_PATTERN.test(url);
  }
}

export default function AdBlockShield() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Block parent-window popups/popunders from known ad networks
    const nativeOpen = window.open.bind(window);
    window.open = function (url?: string | URL, target?: string, features?: string) {
      const urlStr = url ? String(url) : "";
      if (!urlStr || isAdUrl(urlStr)) {
        return null;
      }
      return nativeOpen(url, target, features);
    };

    // 2. Block top-level clicks routed to known ad/popup hosts
    const onClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (anchor && isAdUrl(anchor.href)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("auxclick", onClickCapture, true);

    // 3. Remove any third-party ad scripts injected into the parent DOM
    const removeInjectedAdNode = (node: Node) => {
      if (!(node instanceof HTMLElement)) return;
      if (node.tagName === "SCRIPT") {
        const src = (node as HTMLScriptElement).src;
        if (src && isAdUrl(src)) {
          node.remove();
        }
      } else if (node.tagName === "IFRAME") {
        const src = (node as HTMLIFrameElement).src;
        if (src && isAdUrl(src)) {
          node.remove();
        }
      }
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          removeInjectedAdNode(node);
        }
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });

    return () => {
      window.open = nativeOpen;
      document.removeEventListener("click", onClickCapture, true);
      document.removeEventListener("auxclick", onClickCapture, true);
      observer.disconnect();
    };
  }, []);

  return null;
}
