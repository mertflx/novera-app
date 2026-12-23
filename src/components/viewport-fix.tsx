"use client";

import { useEffect } from "react";

/**
 * iOS'ta klavye kapalıyken de görünür alan CSS görünümünden kısa olabilir.
 * Kabuğu ve pencereleri bu sınıra sığdır, yakınlaştırma sırasında düzeni değiştirme.
 */
export function ViewportFix() {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    const apply = () => {
      const visible = vv && vv.scale <= 1.01 && vv.height > 0 ? vv : null;
      const keyboard = visible !== null && window.innerHeight - visible.height > 120;
      if (visible) {
        root.style.setProperty("--vv-height", `${visible.height}px`);
        root.style.setProperty("--vv-page-top", `${visible.pageTop}px`);
      } else {
        root.style.removeProperty("--vv-height");
        root.style.removeProperty("--vv-page-top");
      }

      if (keyboard) root.style.setProperty("--vv-top", `${Math.max(0, visible.offsetTop)}px`);
      else root.style.removeProperty("--vv-top");

      root.toggleAttribute("data-kb", keyboard);
    };
    apply();
    vv?.addEventListener("resize", apply);
    vv?.addEventListener("scroll", apply);
    window.addEventListener("scroll", apply, { passive: true });
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    window.addEventListener("pageshow", apply);
    return () => {
      vv?.removeEventListener("resize", apply);
      vv?.removeEventListener("scroll", apply);
      window.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
      window.removeEventListener("pageshow", apply);
    };
  }, []);
  return null;
}
