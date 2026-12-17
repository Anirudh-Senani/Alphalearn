"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const SELECTOR = "[data-reveal], [data-reveal-group]";

/**
 * Reveal-on-scroll observer (IntersectionObserver only, no scroll listeners).
 *
 * Server components opt in with `data-reveal` on a section or `data-reveal-group`
 * on a container whose direct children should stagger in. Elements stay visible
 * without JavaScript; the hidden transition state only applies once this client
 * observer has mounted, and is disabled under `prefers-reduced-motion`.
 */
export function MotionObserver() {
  const pathname = usePathname();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = new WeakSet<Element>();
    const reveal = (el: Element) => {
      el.classList.add("visible");
    };

    let observer: IntersectionObserver | null = null;
    if (!reduced) {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            reveal(entry.target);
            observer?.unobserve(entry.target);
          }
        },
        { threshold: 0.25, rootMargin: "0px 0px -60px 0px" },
      );
      document.documentElement.dataset.motionReady = "true";
    }

    const register = (root: ParentNode) => {
      if (root instanceof Element && root.matches(SELECTOR)) {
        if (!seen.has(root)) {
          seen.add(root);
          if (reduced) reveal(root);
          else observer?.observe(root);
        }
      }
      root.querySelectorAll?.(SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (reduced) reveal(el);
        else observer?.observe(el);
      });
    };

    register(document);
    // Elements already scrolled past the observer margin (for example after a
    // router refresh) should not stay hidden.
    document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight * 1.5) return;
      if (rect.top < window.innerHeight) reveal(el);
    });

    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) register(node);
        }
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer?.disconnect();
      mutations.disconnect();
      delete document.documentElement.dataset.motionReady;
    };
  }, [pathname]);

  return null;
}
