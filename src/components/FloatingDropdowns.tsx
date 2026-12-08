"use client";

import { useEffect } from "react";

// 2026-12-08, user report: the Machine make dropdown opened behind / was cut off by the frame of the card it sat in, and the search
// dropdowns (Machine make, Customer, Supplier, Apply job kit, link a PEX job...) were hard to read. Every such list (.selector-results)
// is drawn with absolute positioning inside its own card, so any card or window around it that scrolls or clips (the .drawer-fields
// boxes, the Edit window, the scrolling parts table) cuts it off. This one watcher, mounted once in the app shell, lifts every open list
// out of that clipping: it is placed with fixed coordinates taken from its own input box, above everything else, and it opens upward
// when there is no room below. (The NamedPicker list is already drawn that way and is left alone.)
export function FloatingDropdowns() {
  useEffect(() => {
    function place(list: HTMLElement) {
      const anchor = list.closest<HTMLElement>(".party-selector");
      if (!anchor) return;
      const box = Array.from(anchor.children).find((child): child is HTMLElement => child instanceof HTMLElement && child.tagName === "DIV" && !child.classList.contains("selector-results")) ?? anchor;
      const rect = box.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const width = Math.min(Math.max(rect.width, 260), window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const below = window.innerHeight - rect.bottom - 10;
      const above = rect.top - 10;
      const up = below < 200 && above > below;
      const maxHeight = Math.max(160, Math.min(380, up ? above : below));
      const s = list.style;
      s.position = "fixed";
      s.zIndex = "3000";
      s.width = `${width}px`;
      s.maxHeight = `${maxHeight}px`;
      s.bottom = "auto";
      // Inside a window that is moved with a CSS transform (the Edit window, the small dialogs) "fixed" is measured from that window, not
      // the screen: put the list at 0,0, read where that really is, and shift by the difference.
      s.left = "0px";
      s.top = "0px";
      const origin = list.getBoundingClientRect();
      const height = Math.min(list.scrollHeight, maxHeight);
      const top = up ? rect.top - 2 - height : rect.bottom + 2;
      s.left = `${left - origin.left}px`;
      s.top = `${top - origin.top}px`;
    }
    function run() {
      document.querySelectorAll<HTMLElement>(".selector-results:not(.npk-list)").forEach(place);
    }
    const observer = new MutationObserver(run);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", run, true);
    window.addEventListener("resize", run);
    return () => { observer.disconnect(); window.removeEventListener("scroll", run, true); window.removeEventListener("resize", run); };
  }, []);
  return null;
}
