import { ApiHandler } from "../api-handler";
import {
  toCompactTextStyles,
  type CompactTextStyleSegment,
} from "../compact-node";
import { serializeExportResult } from "./operations/result";

type NodeInspectTreeParams = {
  id?: string;
  maxDepth?: number;
  includeHidden?: boolean;
  includeScreenshot?: boolean;
};

type InspectPaint = {
  type: string;
  color?: string;
  hex?: string;
  opacity?: number;
  gradientType?: string;
  stops?: Array<{ position: string; color: string }>;
  cssGradient?: string;
  scaleMode?: string;
  imageRef?: string;
};

type InspectEffect = {
  type: string;
  color?: string;
  offsetX?: number;
  offsetY?: number;
  blur?: number;
  spread?: number;
  css?: string;
};

type InspectAutoLayout = {
  direction: string;
  flexDirection: "row" | "column";
  gap: number;
  padding: { top: number; right: number; bottom: number; left: number };
  justifyContent: string;
  alignItems: string;
  flexWrap?: "wrap" | "nowrap";
  cssSnippet: string;
};

export type InspectNode = {
  id: string;
  name: string;
  type: NodeType;
  parentId: string | null;
  visible?: boolean;
  opacity?: number;
  rotation?: number;
  blendMode?: string;
  clipsContent?: boolean;
  layout: {
    x: number;
    y: number;
    absoluteX: number;
    absoluteY: number;
    width: number;
    height: number;
  };
  fills?: InspectPaint[];
  strokes?: {
    paints: InspectPaint[];
    weight?: number;
    align?: string;
    dashes?: number[];
  };
  borderRadius?:
    | number
    | { topLeft: number; topRight: number; bottomRight: number; bottomLeft: number };
  effects?: InspectEffect[];
  autoLayout?: InspectAutoLayout;
  constraints?: { horizontal: string; vertical: string };
  characters?: string;
  hasMissingFont?: boolean;
  textAlignHorizontal?: string;
  textAlignVertical?: string;
  textAutoResize?: string;
  paragraphSpacing?: number;
  textStyles?: CompactTextStyleSegment[];
  children?: InspectNode[];
  truncatedChildCount?: number;
};

type InspectScreenshot = {
  id: string;
  name: string;
  mimeType: "image/png";
  byteLength: number;
  encoding: "base64";
  data: string;
};

export type InspectTreeResult = {
  pageName: string;
  totalNodes: number;
  nodes: InspectNode[];
  screenshots?: InspectScreenshot[];
};

const DEFAULT_MAX_DEPTH = 10;

class NodeInspectTreeHandler extends ApiHandler<NodeInspectTreeParams, InspectTreeResult> {
  constructor() {
    super("node.inspectTree");
  }

  async call(params?: NodeInspectTreeParams): Promise<InspectTreeResult> {
    const page = mg.document.currentPage;
    const pageName = readString(page, "name", "未命名页面");
    const maxDepth =
      typeof params?.maxDepth === "number" && Number.isFinite(params.maxDepth)
        ? Math.max(0, Math.min(20, Math.floor(params.maxDepth)))
        : DEFAULT_MAX_DEPTH;
    const includeHidden = params?.includeHidden ?? true;
    const includeScreenshot = params?.includeScreenshot ?? false;

    const targets: SceneNode[] = [];
    if (params?.id) {
      const node = mg.getNodeById(params.id);
      if (!node) {
        throw new Error(`Scene node not found: ${params.id}`);
      }
      targets.push(node);
    } else {
      const selection = page.selection;
      if (!selection || selection.length === 0) {
        throw new Error("No node selected and no params.id provided.");
      }
      targets.push(...selection);
    }

    const nodes = targets
      .map((target) => extractInspectNode(target, 0, 0, 0, maxDepth, includeHidden))
      .filter((item): item is InspectNode => item !== null);

    const result: InspectTreeResult = {
      pageName,
      totalNodes: countNodes(nodes),
      nodes,
    };

    if (includeScreenshot) {
      const screenshots = await Promise.all(
        targets.map(async (target): Promise<InspectScreenshot | null> => {
          if (!("exportAsync" in target) || typeof target.exportAsync !== "function") {
            return null;
          }
          try {
            const bytes = await target.exportAsync({
              format: "PNG",
              constraint: { type: "SCALE", value: 1 },
            });
            const serialized = serializeExportResult(bytes);
            if (typeof serialized === "string") {
              return null;
            }
            return {
              id: target.id,
              name: target.name || "未命名",
              mimeType: "image/png",
              byteLength: serialized.byteLength as number,
              encoding: "base64",
              data: serialized.data as string,
            };
          } catch {
            return null;
          }
        }),
      );
      result.screenshots = screenshots.filter(
        (item): item is InspectScreenshot => item !== null,
      );
    }

    return result;
  }
}

export const nodeInspectTreeHandler = new NodeInspectTreeHandler();

function countNodes(nodes: InspectNode[]): number {
  let count = 0;
  for (const node of nodes) {
    count += 1;
    if (node.children) {
      count += countNodes(node.children);
    }
  }
  return count;
}

function extractInspectNode(
  node: SceneNode,
  parentAbsX: number,
  parentAbsY: number,
  depth: number,
  maxDepth: number,
  includeHidden: boolean,
): InspectNode | null {
  const isVisible = readProp<boolean>(node, "isVisible", true);
  if (!includeHidden && isVisible === false) {
    return null;
  }

  const rawX = readNumber(node, "x", 0);
  const rawY = readNumber(node, "y", 0);
  const width = readNumber(node, "width", 0);
  const height = readNumber(node, "height", 0);
  const absX = parentAbsX + rawX;
  const absY = parentAbsY + rawY;

  const result: InspectNode = {
    id: node.id,
    name: node.name || "未命名",
    type: node.type,
    parentId: node.parent?.id ?? null,
    layout: {
      x: Math.round(rawX),
      y: Math.round(rawY),
      absoluteX: Math.round(absX),
      absoluteY: Math.round(absY),
      width: Math.round(width),
      height: Math.round(height),
    },
  };

  if (isVisible === false) {
    result.visible = false;
  }

  const opacity = readProp<number>(node, "opacity", 1);
  if (typeof opacity === "number" && opacity !== 1) {
    result.opacity = round2(opacity);
  }

  const rotation = readProp<number>(node, "rotation", 0);
  if (typeof rotation === "number" && rotation !== 0) {
    result.rotation = round2(rotation);
  }

  const blendMode = readProp<string>(node, "blendMode", "NORMAL");
  if (blendMode && blendMode !== "NORMAL") {
    result.blendMode = blendMode;
  }

  const clipsContent = readProp<boolean | undefined>(node, "clipsContent", undefined);
  if (typeof clipsContent === "boolean") {
    result.clipsContent = clipsContent;
  }

  const fills = extractPaints(readProp<unknown>(node, "fills", []), width, height);
  if (fills.length > 0) {
    result.fills = fills;
  }

  const strokePaints = extractPaints(readProp<unknown>(node, "strokes", []), width, height);
  if (strokePaints.length > 0) {
    const dashesRaw = readProp<unknown>(node, "strokeDashes", []);
    const dashes = Array.isArray(dashesRaw)
      ? dashesRaw.filter((v): v is number => typeof v === "number")
      : [];
    result.strokes = {
      paints: strokePaints,
      weight: readNumber(node, "strokeWeight", 0),
      align: readString(node, "strokeAlign", "INSIDE"),
      ...(dashes.length > 0 ? { dashes } : {}),
    };
  }

  const borderRadius = extractBorderRadius(node);
  if (borderRadius !== undefined) {
    result.borderRadius = borderRadius;
  }

  const effects = extractEffects(readProp<unknown>(node, "effects", []));
  if (effects.length > 0) {
    result.effects = effects;
  }

  const flexMode = readString(node, "flexMode", "NONE");
  if (flexMode && flexMode !== "NONE") {
    result.autoLayout = extractAutoLayout(node, flexMode);
  }

  const constraints = readProp<Record<string, unknown> | null>(node, "constraints", null);
  if (constraints && typeof constraints === "object") {
    result.constraints = {
      horizontal: readString(constraints, "horizontal", ""),
      vertical: readString(constraints, "vertical", ""),
    };
  }

  if (node.type === "TEXT") {
    result.characters = node.characters;
    result.hasMissingFont = node.hasMissingFont;
    result.textAlignHorizontal = node.textAlignHorizontal;
    result.textAlignVertical = node.textAlignVertical;
    result.textAutoResize = node.textAutoResize;
    result.paragraphSpacing = node.paragraphSpacing;
    if (Array.isArray(node.textStyles) && node.textStyles.length > 0) {
      result.textStyles = toCompactTextStyles(node.textStyles);
    }
  }

  if ("children" in node && Array.isArray(node.children) && node.children.length > 0) {
    if (depth < maxDepth) {
      const children = node.children
        .map((child) =>
          extractInspectNode(child, absX, absY, depth + 1, maxDepth, includeHidden),
        )
        .filter((item): item is InspectNode => item !== null);
      if (children.length > 0) {
        result.children = children;
      }
    } else {
      result.truncatedChildCount = node.children.length;
    }
  }

  return result;
}

function extractPaints(raw: unknown, width: number, height: number): InspectPaint[] {
  if (!Array.isArray(raw) || isMixed(raw)) {
    return [];
  }

  const paints: InspectPaint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const paint = item as Record<string, unknown>;
    if (readProp<boolean>(paint, "visible", true) === false) {
      continue;
    }

    const type = readString(paint, "type", "SOLID");
    const entry: InspectPaint = { type };

    if (type === "SOLID") {
      const colorObj = readProp<Record<string, unknown> | null>(paint, "color", null);
      const opacityRaw = readProp<number | undefined>(paint, "opacity", undefined);
      const alpha = opacityRaw !== undefined ? opacityRaw : readNumber(colorObj, "a", 1);
      entry.color = formatRgba(colorObj, alpha);
      entry.hex = formatHex(colorObj);
      if (alpha !== 1) {
        entry.opacity = round2(alpha);
      }
    } else if (
      type === "GRADIENT_LINEAR" ||
      type === "GRADIENT_RADIAL" ||
      type === "GRADIENT_ANGULAR" ||
      type === "GRADIENT_DIAMOND"
    ) {
      entry.gradientType = type.replace("GRADIENT_", "").toLowerCase();
      const stopsRaw = readProp<unknown>(paint, "gradientStops", []);
      if (Array.isArray(stopsRaw)) {
        entry.stops = stopsRaw.map((stopItem) => {
          const stop = (stopItem ?? {}) as Record<string, unknown>;
          const colorObj = readProp<Record<string, unknown> | null>(stop, "color", null);
          const pos = Math.trunc(round2(readNumber(stop, "position", 0) * 100));
          return {
            position: `${pos}%`,
            color: formatRgba(colorObj, readNumber(colorObj, "a", 1)),
          };
        });
      }
      entry.cssGradient = formatCssGradient(paint, width, height);
    } else if (type === "IMAGE") {
      entry.scaleMode = readString(paint, "scaleMode", "");
      const imageRef = readString(paint, "imageRef", "");
      if (imageRef) {
        entry.imageRef = imageRef;
      }
    }

    paints.push(entry);
  }

  return paints;
}

function formatCssGradient(
  paint: Record<string, unknown>,
  width: number,
  height: number,
): string {
  const type = readString(paint, "type", "");
  const handles = readProp<unknown>(paint, "gradientHandlePositions", []);
  const stopsRaw = readProp<unknown>(paint, "gradientStops", []);
  const stopsList = Array.isArray(stopsRaw) ? stopsRaw : [];

  if (type === "GRADIENT_LINEAR" && Array.isArray(handles) && handles.length >= 2) {
    const p0 = (handles[0] ?? {}) as Record<string, unknown>;
    const p1 = (handles[1] ?? {}) as Record<string, unknown>;
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const dx = (readNumber(p1, "x", 0) - readNumber(p0, "x", 0)) * w;
    const dy = (readNumber(p1, "y", 0) - readNumber(p0, "y", 0)) * h;
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      let angle = Math.atan2(dx, -dy) * (180 / Math.PI);
      if (angle < 0) {
        angle += 360;
      }
      const ux = dx / len;
      const uy = dy / len;
      const span = Math.abs(w * ux) + Math.abs(h * uy);
      if (span > 0) {
        const cx = w / 2 - (ux * span) / 2;
        const cy = h / 2 - (uy * span) / 2;
        const rx = readNumber(p1, "x", 0) - readNumber(p0, "x", 0);
        const ry = readNumber(p1, "y", 0) - readNumber(p0, "y", 0);
        const formattedStops = stopsList
          .map((stopItem) => {
            const stop = (stopItem ?? {}) as Record<string, unknown>;
            const pos = readNumber(stop, "position", 0);
            const sx = (readNumber(p0, "x", 0) + rx * pos) * w;
            const sy = (readNumber(p0, "y", 0) + ry * pos) * h;
            const proj = ((sx - cx) * ux + (sy - cy) * uy) / span;
            const colorObj = readProp<Record<string, unknown> | null>(stop, "color", null);
            return `${formatHexWithAlpha(colorObj)} ${Math.trunc(round2(proj * 100))}%`;
          })
          .join(", ");
        return `linear-gradient(${Math.round(angle)}deg, ${formattedStops})`;
      }
    }
  }

  const fallbackStops = stopsList
    .map((stopItem) => {
      const stop = (stopItem ?? {}) as Record<string, unknown>;
      const colorObj = readProp<Record<string, unknown> | null>(stop, "color", null);
      const pos = Math.trunc(round2(readNumber(stop, "position", 0) * 100));
      return `${formatHexWithAlpha(colorObj)} ${pos}%`;
    })
    .join(", ");

  return type === "GRADIENT_RADIAL"
    ? `radial-gradient(circle, ${fallbackStops})`
    : `linear-gradient(to bottom, ${fallbackStops})`;
}

function extractEffects(raw: unknown): InspectEffect[] {
  if (!Array.isArray(raw) || isMixed(raw)) {
    return [];
  }

  const effects: InspectEffect[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const effect = item as Record<string, unknown>;
    if (readProp<boolean>(effect, "visible", true) === false) {
      continue;
    }

    const type = readString(effect, "type", "");
    const entry: InspectEffect = { type };

    if (type === "DROP_SHADOW" || type === "INNER_SHADOW") {
      const colorObj = readProp<Record<string, unknown> | null>(effect, "color", null);
      const offset = readProp<Record<string, unknown> | null>(effect, "offset", null);
      entry.color = formatRgba(colorObj, readNumber(colorObj, "a", 1));
      entry.offsetX = readNumber(offset, "x", 0);
      entry.offsetY = readNumber(offset, "y", 0);
      entry.blur = readNumber(effect, "radius", 0);
      entry.spread = readNumber(effect, "spread", 0);
      const inset = type === "INNER_SHADOW" ? "inset " : "";
      entry.css = `${inset}${entry.offsetX}px ${entry.offsetY}px ${entry.blur}px ${entry.spread}px ${entry.color}`;
    } else if (type === "LAYER_BLUR" || type === "BACKGROUND_BLUR") {
      entry.blur = readNumber(effect, "radius", 0);
      entry.css = `blur(${entry.blur}px)`;
    }

    effects.push(entry);
  }

  return effects;
}

function extractBorderRadius(
  node: object,
): number | { topLeft: number; topRight: number; bottomRight: number; bottomLeft: number } | undefined {
  const uniform = readProp<number | null>(node, "cornerRadius", null);
  if (typeof uniform === "number") {
    return uniform > 0 ? uniform : undefined;
  }

  const topLeft = readNumber(node, "topLeftRadius", 0);
  const topRight = readNumber(node, "topRightRadius", 0);
  const bottomRight = readNumber(node, "bottomRightRadius", 0);
  const bottomLeft = readNumber(node, "bottomLeftRadius", 0);

  if (topLeft || topRight || bottomRight || bottomLeft) {
    return { topLeft, topRight, bottomRight, bottomLeft };
  }

  return undefined;
}

function extractAutoLayout(node: object, direction: string): InspectAutoLayout {
  const justifyMap: Record<string, string> = {
    FLEX_START: "flex-start",
    FLEX_END: "flex-end",
    CENTER: "center",
    SPACING_BETWEEN: "space-between",
  };
  const alignMap: Record<string, string> = {
    FLEX_START: "flex-start",
    FLEX_END: "flex-end",
    CENTER: "center",
    STRETCH: "stretch",
  };

  const flexDirection = direction === "HORIZONTAL" ? "row" : "column";
  const gap = readNumber(node, "itemSpacing", 0);
  const padding = {
    top: readNumber(node, "paddingTop", 0),
    right: readNumber(node, "paddingRight", 0),
    bottom: readNumber(node, "paddingBottom", 0),
    left: readNumber(node, "paddingLeft", 0),
  };
  const justifyContent =
    justifyMap[readString(node, "mainAxisAlignItems", "FLEX_START")] ?? "flex-start";
  const alignItems =
    alignMap[readString(node, "crossAxisAlignItems", "FLEX_START")] ?? "flex-start";
  const rawWrap = readString(node, "flexWrap", "");

  let cssSnippet = `display: flex; flex-direction: ${flexDirection}; justify-content: ${justifyContent}; align-items: ${alignItems}`;
  if (gap > 0) {
    cssSnippet += `; gap: ${gap}px`;
  }
  if (padding.top || padding.right || padding.bottom || padding.left) {
    cssSnippet += `; padding: ${padding.top}px ${padding.right}px ${padding.bottom}px ${padding.left}px`;
  }

  return {
    direction,
    flexDirection,
    gap,
    padding,
    justifyContent,
    alignItems,
    ...(rawWrap ? { flexWrap: rawWrap === "WRAP" ? "wrap" : "nowrap" } : {}),
    cssSnippet,
  };
}

function isMixed(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === "symbol") {
    return true;
  }
  try {
    return value === mg.mixed;
  } catch {
    return false;
  }
}

function readProp<T>(target: object | null | undefined, key: string, fallback: T): T {
  if (!target) {
    return fallback;
  }
  try {
    const val = (target as Record<string, unknown>)[key];
    if (isMixed(val) || val === null || val === undefined) {
      return fallback;
    }
    return val as T;
  } catch {
    return fallback;
  }
}

function readNumber(target: object | null | undefined, key: string, fallback: number): number {
  const val = readProp<unknown>(target, key, fallback);
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function readString(target: object | null | undefined, key: string, fallback: string): string {
  const val = readProp<unknown>(target, key, fallback);
  return typeof val === "string" ? val : fallback;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatHex(color: Record<string, unknown> | null): string {
  if (!color || isMixed(color)) {
    return "#000000";
  }
  const r = Math.round(readNumber(color, "r", 0) * 255);
  const g = Math.round(readNumber(color, "g", 0) * 255);
  const b = Math.round(readNumber(color, "b", 0) * 255);
  return (
    "#" +
    [r, g, b]
      .map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0"))
      .join("")
  );
}

function formatRgba(color: Record<string, unknown> | null, alpha?: number): string {
  if (!color || isMixed(color)) {
    return "transparent";
  }
  const a = alpha !== undefined ? alpha : readNumber(color, "a", 1);
  if (a >= 1) {
    return formatHex(color);
  }
  const r = Math.round(readNumber(color, "r", 0) * 255);
  const g = Math.round(readNumber(color, "g", 0) * 255);
  const b = Math.round(readNumber(color, "b", 0) * 255);
  return `rgba(${r}, ${g}, ${b}, ${round2(a)})`;
}

function formatHexWithAlpha(color: Record<string, unknown> | null): string {
  if (!color || isMixed(color)) {
    return "transparent";
  }
  const hex = formatHex(color);
  const a = readNumber(color, "a", 1);
  if (a >= 1) {
    return hex;
  }
  const alphaHex = Math.round(Math.max(0, Math.min(1, a)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex}${alphaHex}`;
}
