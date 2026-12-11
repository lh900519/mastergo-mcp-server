import { z } from "zod";

import { MasterGoApiStrategy } from "../../api-strategy.js";

const paramsSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Optional scene node id to inspect. If omitted, inspects the current page selection.",
      ),
    maxDepth: z
      .number()
      .int()
      .min(0)
      .max(20)
      .optional()
      .describe("Maximum child recursion depth (0-20, default 10)."),
    includeHidden: z
      .boolean()
      .optional()
      .describe("Whether to include hidden nodes (isVisible === false). Default true."),
    includeScreenshot: z
      .boolean()
      .optional()
      .describe("Whether to also export 1x PNG base64 screenshots for root nodes. Default false."),
  })
  .strict();

class NodeInspectTreeStrategy extends MasterGoApiStrategy {
  protected readonly paramsSchema = paramsSchema;

  constructor() {
    super({
      method: "node.inspectTree",
      title: "Inspect node tree with styles",
      description:
        "Recursively inspect the current selection or a specific node by id, returning full layout, fills, strokes, borderRadius, effects, autoLayout, and textStyles.",
      resultDescription:
        "InspectTreeResult containing pageName, totalNodes, recursive nodes with normalized colors/styles, and optional 1x PNG screenshots.",
      readOnly: true,
    });
  }
}

export const nodeInspectTreeStrategy = new NodeInspectTreeStrategy();
