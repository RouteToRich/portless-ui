import type { KeyboardEvent } from "react";

/** A card or table row that opens something: by mouse, and by Enter or Space when the keyboard is on it.
 *  Keys pressed on a button inside it belong to that button. */
export const openable = (open: () => void) => ({
  tabIndex: 0,
  onClick: open,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    open();
  },
});
