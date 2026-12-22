/**
 * While dragging, the pointer often leaves the handle. The handle has it
 * captured, so browsers go on showing the handle's cursor, whatever it's
 * over, and pressing it selects no text (see `startDragSession`): nothing
 * is needed on the page. All but WebKit (Safari, and every browser on iOS),
 * which shows the cursor of what's under the pointer
 * (https://webkit.org/b/232339). There, a lock forces the handle's
 * everywhere until it's released, and turns off text selection, which a
 * drag from an unselectable handle can start (https://webkit.org/b/208682).
 *
 * Only there, as it's a style sheet that names every element: each is
 * styled again as a drag starts and as it ends, which a big page shows.
 */

let styleElement: HTMLStyleElement | null = null;
// Stacked so that overlapping drags (e.g. two touches) restore correctly.
const activeCursors: (string | null)[] = [];

/**
 * Keeps showing the cursor of `handle`, which has captured the pointer,
 * wherever the pointer goes, until the returned function is called.
 */
export function holdCursor(handle: HTMLElement): () => void {
  const view = handle.ownerDocument.defaultView ?? window;
  // What it does with a captured pointer's cursor can't be asked, so the
  // browser is: WebKit's vendor is always Apple.
  if (!view.navigator.vendor.startsWith("Apple")) return () => {};
  // The handle's own, whether it's the library's or the app's CSS.
  const { cursor } = view.getComputedStyle(handle);
  return lockCursor(cursor === "auto" || cursor === "" ? null : cursor);
}

/**
 * Shows `cursor` everywhere (`null`: leaves cursors be) and blocks text
 * selection until the returned function is called.
 */
export function lockCursor(cursor: string | null): () => void {
  activeCursors.push(cursor);
  render();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeCursors.splice(activeCursors.lastIndexOf(cursor), 1);
    render();
  };
}

function render() {
  if (activeCursors.length === 0) {
    styleElement?.remove();
    styleElement = null;
    return;
  }

  styleElement ??= document.head.appendChild(document.createElement("style"));
  const cursor = activeCursors.at(-1);
  // `*` beats inherited cursors from elements that set their own.
  // (Safari knows `user-select` only by its prefix.)
  styleElement.textContent = `*, *::before, *::after { ${cursor === null ? "" : `cursor: ${cursor} !important; `}-webkit-user-select: none !important; user-select: none !important; }`;
}
