/**
 * How a layout's content continues through a change: each child's content
 * kept as it was laid out when a drag starts or a change is about to
 * animate (`holdContent`), and whether it slides through the change in
 * progress (`withSliding`). The actions in `layout-model.ts` and the
 * controller build on these.
 */
import { type SlidingPart, recordSliding } from "../foundation/clip.js";
import { heldOf, holdsContent } from "../foundation/held-content.js";
import { own, setOwn } from "../foundation/own.js";
import {
  holdsWhileAnimating,
  laidOutContentSize,
} from "../foundation/props.js";
import { ZERO } from "../foundation/stops.js";
import type { LayoutState } from "./layout-config.js";
import {
  getLayoutContentRendering,
  getLayoutRendering,
} from "./layout-rendering.js";
import { indexTree } from "./tree.js";

/**
 * `after`, with whether each child's content slides through the change in
 * progress (see `recordSliding`). `shown`, as for `holdContent`.
 */
export function withSliding(
  before: LayoutState,
  after: LayoutState,
  begins: boolean,
  shown?: ReadonlyMap<string, number>,
): LayoutState {
  return withAnchors(
    before,
    recordSliding(before, after, begins, (was, now) =>
      slidingParts(was, now, shown),
    ),
    shown,
  );
}

/**
 * `after`, with the edge each child's clip pins its content to by default
 * through the change in progress (`anchors`), decided as `sliding` is: as
 * a drag or an animated change begins. A child keeps the edge its content
 * is pinned to then (where one under way had it, or by where it sat), so
 * what's showing doesn't move; one at 0, showing nothing, takes the edge
 * for where it sits now. It stays until the change ends, whatever's added
 * or moved meanwhile. `null` at rest. `shown`, as for `holdContent`.
 */
function withAnchors(
  before: LayoutState,
  after: LayoutState,
  shown?: ReadonlyMap<string, number>,
): LayoutState {
  if (after.sliding === null) {
    return after.anchors === null ? after : { ...after, anchors: null };
  }
  // Not decided again: the change under way goes on.
  if (after.sliding === before.sliding && after.anchors !== null) return after;
  const was = defaultAnchors(before);
  const sizes = laidOutContent(before, shown);
  const anchors: Record<string, "start" | "end"> = {};
  for (const [id, anchor] of Object.entries(defaultAnchors(after))) {
    const size = sizes.get(id)?.size;
    const showing = size != null && size >= ZERO;
    setOwn(
      anchors,
      id,
      showing ? (own(before.anchors, id) ?? own(was, id) ?? anchor) : anchor,
    );
  }
  return { ...after, anchors };
}

/**
 * Each group's children's default clip edge, by id: the last one's (after
 * a first) its end, the others' their start.
 */
function defaultAnchors(state: LayoutState): Record<string, "start" | "end"> {
  const anchors: Record<string, "start" | "end"> = {};
  for (const group of indexTree(state.config.root).groups) {
    group.children.forEach((child, index) => {
      setOwn(anchors, child.id, defaultAnchor(index, group.children.length));
    });
  }
  return anchors;
}

/** A group's child's default clip edge, by where it sits among `count`. */
export function defaultAnchor(index: number, count: number): "start" | "end" {
  return index > 0 && index === count - 1 ? "end" : "start";
}

/** Each child, for `recordSliding`. */
function slidingParts(
  before: LayoutState,
  after: LayoutState,
  shown?: ReadonlyMap<string, number>,
): Record<string, SlidingPart> {
  const was = laidOutContent(before, shown);
  // As the change begins, the children are still where they were.
  const now = laidOutContent(
    after,
    new Map(
      [...was].flatMap(([id, { size }]) => (size === null ? [] : [[id, size]])),
    ),
  );
  const { nodes } = indexTree(after.config.root);
  const parts: Record<string, SlidingPart> = {};
  for (const [id, rendering] of getLayoutRendering(after).nodes) {
    const node = nodes.get(id);
    setOwn(parts, id, {
      // A cell has no stops: its tracks have.
      config: node && "stops" in node ? node : null,
      stop: rendering.stop,
      size: was.get(id)?.size ?? null,
      content: was.get(id)?.content ?? null,
      contentAfter: now.get(id)?.content ?? null,
    });
  }
  return parts;
}

/**
 * `after`, keeping each child's content as `before` had it (see
 * `heldContent`): for a drag starting, or a change about to animate.
 * `shown` is the sizes children are shown at, mid-animation (see
 * `shownSizes`: their rendering is where they're going), so content is
 * kept as it's laid out there, not as it would be.
 */
export function holdContent(
  before: LayoutState,
  after: LayoutState,
  shown?: ReadonlyMap<string, number>,
): LayoutState {
  const laidOut = laidOutContent(before, shown);
  const interrupted = before.animating && before.drag === null;
  const heldContent = new Map(
    [...getLayoutContentRendering(before).nodes].map(([id, node]) => [
      id,
      {
        ...heldOf(node),
        contentSize: laidOut.get(id)?.content ?? node.contentSize,
        interrupted,
      },
    ]),
  );
  return { ...after, heldContent };
}

/**
 * Each child's size as shown in `state` (`shown`, measured, or its
 * rendering), and its content wrapper's then, along its group's direction
 * (see `laidOutContentSize`); `null` before measuring.
 */
function laidOutContent(
  state: LayoutState,
  shown?: ReadonlyMap<string, number>,
): Map<string, { size: number | null; content: number | null }> {
  const holding = holdsContent(state);
  const animating = state.animating && state.drag === null;
  const result = new Map<
    string,
    { size: number | null; content: number | null }
  >();
  for (const [id, node] of getLayoutContentRendering(state).nodes) {
    const size = shown?.get(id) ?? node.drawn;
    const holds =
      holding ||
      holdsWhileAnimating(animating, own(state.fromStops, id), node.stop);
    result.set(id, {
      size,
      content:
        size === null
          ? node.contentSize
          : laidOutContentSize(
              node.contentSize,
              node.drawn,
              size,
              holds,
              holding,
            ),
    });
  }
  return result;
}
