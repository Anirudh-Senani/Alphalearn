import type { Page } from "playwright";

export const STAGE_ROLE_ATTRIBUTE = "data-alphalearn-role";
export const STAGE_SCENE_ROLE = "scene";
export const STAGE_READOUTS_ROLE = "readouts";

/**
 * Shared layout contract for model-rendered SVG stages in games and explain
 * instruments. The model draws the scene and the readout band into separate
 * groups on a fixed viewBox; the host verifier checks geometry in Chromium.
 */
export const STAGE_LAYOUT_PROMPT = [
  "STAGE LAYOUT CONTRACT (checked geometrically by the host verifier)",
  "- Draw one responsive inline SVG with `viewBox=\"0 0 640 380\"` and `width=\"100%\"`.",
  "- Inside the SVG, create exactly two labelled top-level groups:",
  `  - a scene group with attribute \`${STAGE_ROLE_ATTRIBUTE}="${STAGE_SCENE_ROLE}"\` containing one background panel rect (for example x=16 y=16 width=608 height=240 rx=12 fill #1f1e23 stroke #2e2d33) and every element of the main diagram.`,
  `  - a readouts group with attribute \`${STAGE_ROLE_ATTRIBUTE}="${STAGE_READOUTS_ROLE}"\` containing gauges, bars, legends or readout labels in a separate band below the scene (for example y=272 to 364).`,
  "- Every scene element, including text and strokes, must stay inside the scene panel with at least 10px padding on all sides. Do not let a path, curve or marker dip below the panel.",
  "- Readouts must never overlap the scene group's bounding box. Place the readout band entirely below or above the scene, never on top of the main diagram. Prefer below.",
  "- Use only the scene panel and the readout band inside the SVG. Do not draw controls; the host owns all inputs and buttons.",
].join("\n");

export async function inspectStageLayout(page: Page, stageSelector: string): Promise<string[]> {
  return page.evaluate(
    ({ selector, roleAttribute, sceneRole, readoutsRole }) => {
      const failures: string[] = [];
      const stage = document.querySelector(selector);
      if (!stage) return [`The stage element (${selector}) is missing.`];
      const svg = stage.querySelector("svg");
      if (!svg) return ["The stage did not render an SVG diagram."];

      const scene = stage.querySelector(`[${roleAttribute}="${sceneRole}"]`);
      const readouts = stage.querySelector(`[${roleAttribute}="${readoutsRole}"]`);
      if (!scene) {
        failures.push(`The stage has no scene group marked ${roleAttribute}="${sceneRole}".`);
      }
      if (!readouts) {
        failures.push(
          `The stage has no readouts group marked ${roleAttribute}="${readoutsRole}".`,
        );
      }
      if (!scene || !readouts) return failures;

      const rectOf = (element: Element) => element.getBoundingClientRect();
      const svgRect = rectOf(svg);
      const sceneRect = rectOf(scene);
      const readoutsRect = rectOf(readouts);
      const hasSize = (rect: DOMRect) => rect.width > 0.5 && rect.height > 0.5;
      if (!hasSize(sceneRect)) failures.push("The scene group rendered with no visible size.");
      if (!hasSize(readoutsRect)) failures.push("The readouts group rendered with no visible size.");
      if (!hasSize(svgRect)) return [...failures, "The SVG stage rendered with no visible size."];

      const contains = (outer: DOMRect, inner: DOMRect, tolerance: number) =>
        inner.left >= outer.left - tolerance &&
        inner.right <= outer.right + tolerance &&
        inner.top >= outer.top - tolerance &&
        inner.bottom <= outer.bottom + tolerance;

      if (!contains(svgRect, sceneRect, 2)) {
        failures.push("The scene drawing extends outside the SVG viewBox and would be clipped.");
      }
      if (!contains(svgRect, readoutsRect, 2)) {
        failures.push("The readout band extends outside the SVG viewBox and would be clipped.");
      }

      const overlapWidth =
        Math.min(sceneRect.right, readoutsRect.right) - Math.max(sceneRect.left, readoutsRect.left);
      const overlapHeight =
        Math.min(sceneRect.bottom, readoutsRect.bottom) - Math.max(sceneRect.top, readoutsRect.top);
      if (overlapWidth > 1 && overlapHeight > 1) {
        failures.push(
          "The readout band overlaps the scene drawing; place readouts in a separate band above or below the scene.",
        );
      }

      const ignoredTags = new Set([
        "defs",
        "clippath",
        "mask",
        "pattern",
        "marker",
        "lineargradient",
        "radialgradient",
        "title",
        "desc",
        "stop",
      ]);
      const visibleDescendants = (root: Element) => {
        const visible: Element[] = [];
        for (const element of Array.from(root.querySelectorAll("*"))) {
          if (element.closest("defs, clipPath, mask, pattern, marker, title, desc")) continue;
          if (ignoredTags.has(element.tagName.toLowerCase())) continue;
          const style = getComputedStyle(element);
          if (style.display === "none" || style.visibility === "hidden") continue;
          const rect = rectOf(element);
          if (!hasSize(rect)) continue;
          visible.push(element);
        }
        return visible;
      };

      for (const [label, root] of [
        ["scene", scene],
        ["readout band", readouts],
      ] as const) {
        for (const element of visibleDescendants(root)) {
          const rect = rectOf(element);
          if (!contains(svgRect, rect, 4)) {
            failures.push(
              `A ${label} element (<${element.tagName.toLowerCase()}>) extends outside the SVG viewBox and would be clipped.`,
            );
            break;
          }
        }
      }

      if (readouts.children.length === 0) {
        failures.push("The readout band group is empty.");
      }

      const panelCandidates = Array.from(scene.querySelectorAll("rect"))
        .map((rect) => ({ rect, box: rectOf(rect) }))
        .filter(
          ({ box }) =>
            box.width >= svgRect.width * 0.7 && box.height >= svgRect.height * 0.45,
        )
        .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
      const panel = panelCandidates[0]?.box;
      if (!panel) {
        failures.push("The scene has no background panel to contain its drawing.");
      } else {
        for (const element of visibleDescendants(scene)) {
          if (element.tagName.toLowerCase() === "rect" && rectOf(element) === panel) continue;
          const rect = rectOf(element);
          if (rect.width === panel.width && rect.height === panel.height && Math.abs(rect.x - panel.x) < 1 && Math.abs(rect.y - panel.y) < 1) {
            continue;
          }
          if (!contains(panel, rect, 4)) {
            failures.push(
              `A scene element (<${element.tagName.toLowerCase()}>) spills outside the scene background panel; adjust the viewBox, panel height or drawing so it fits.`,
            );
            break;
          }
        }
      }

      return failures;
    },
    {
      selector: stageSelector,
      roleAttribute: STAGE_ROLE_ATTRIBUTE,
      sceneRole: STAGE_SCENE_ROLE,
      readoutsRole: STAGE_READOUTS_ROLE,
    },
  );
}
