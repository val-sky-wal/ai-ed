import { FigmaFile, FigmaNode, DesignElement } from './types.js';

// Node types worth extracting for UI analysis
const RELEVANT_TYPES = new Set([
  'FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE',
  'GROUP', 'TEXT', 'RECTANGLE', 'VECTOR', 'ELLIPSE',
]);

// Names suggesting interactive/form elements
const INTERACTIVE_KEYWORDS = [
  'button', 'btn', 'input', 'field', 'form', 'submit', 'search',
  'checkbox', 'radio', 'select', 'dropdown', 'toggle', 'switch',
  'link', 'tab', 'nav', 'menu', 'modal', 'dialog', 'alert',
  'upload', 'download', 'save', 'cancel', 'confirm', 'delete',
  'edit', 'create', 'add', 'remove', 'login', 'signup', 'logout',
  'password', 'email', 'username', 'phone', 'address', 'card',
];

function isInteractive(name: string): boolean {
  const lower = name.toLowerCase();
  return INTERACTIVE_KEYWORDS.some((kw) => lower.includes(kw));
}

export class FigmaClient {
  private token: string;
  private baseUrl = 'https://api.figma.com/v1';

  constructor(token: string) {
    this.token = token;
  }

  extractFileKey(urlOrKey: string): string {
    // Handle https://www.figma.com/file/KEY/... and https://www.figma.com/design/KEY/...
    const match = urlOrKey.match(/figma\.com\/(?:file|design)\/([a-zA-Z0-9]+)/);
    if (match) return match[1];
    // Treat bare input as a file key
    return urlOrKey.trim();
  }

  async getFile(fileKey: string): Promise<FigmaFile> {
    const response = await fetch(`${this.baseUrl}/files/${fileKey}`, {
      headers: { 'X-Figma-Token': this.token },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Figma API ${response.status}: ${body || response.statusText}`);
    }

    return response.json() as Promise<FigmaFile>;
  }

  extractDesignElements(root: FigmaNode): DesignElement[] {
    const elements: DesignElement[] = [];

    // Top-level children of document are pages (CANVAS nodes)
    const pages = root.children ?? [];
    for (const page of pages) {
      // Each page's children are top-level frames (screens)
      const frames = page.children ?? [];
      for (const frame of frames) {
        if (frame.type === 'FRAME' || frame.type === 'COMPONENT') {
          this.collectElements(frame, frame.name, 0, elements);
        }
      }
    }

    return elements;
  }

  private collectElements(
    node: FigmaNode,
    frameName: string,
    depth: number,
    out: DesignElement[],
    maxDepth = 6,
  ): void {
    if (depth > maxDepth) return;

    const shouldInclude =
      RELEVANT_TYPES.has(node.type) &&
      (depth === 0 || // always include the frame itself
        node.type === 'TEXT' ||
        node.type === 'COMPONENT' ||
        node.type === 'INSTANCE' ||
        isInteractive(node.name));

    if (shouldInclude) {
      const el: DesignElement = {
        name: node.name,
        type: node.type,
        frame: frameName,
        depth,
      };
      if (node.type === 'TEXT' && node.characters) {
        el.text = node.characters.slice(0, 200); // cap text length
      }
      if (node.description) {
        el.description = node.description;
      }
      out.push(el);
    }

    for (const child of node.children ?? []) {
      this.collectElements(child, frameName, depth + 1, out, maxDepth);
    }
  }

  formatElementsForPrompt(elements: DesignElement[]): string {
    // Group by frame
    const byFrame = new Map<string, DesignElement[]>();
    for (const el of elements) {
      if (!byFrame.has(el.frame)) byFrame.set(el.frame, []);
      byFrame.get(el.frame)!.push(el);
    }

    const lines: string[] = [];
    for (const [frame, els] of byFrame) {
      lines.push(`### Screen: "${frame}"`);

      // Frame-level element (depth 0) is the screen container — skip duplicate
      const children = els.filter((e) => e.depth > 0);

      if (children.length === 0) {
        lines.push('  (no child elements extracted)');
      } else {
        for (const el of children) {
          const indent = '  '.repeat(Math.max(1, el.depth - 1));
          if (el.type === 'TEXT' && el.text) {
            lines.push(`${indent}• [TEXT] "${el.text}"${el.name !== el.text ? ` (layer: ${el.name})` : ''}`);
          } else {
            const extra = el.description ? ` — ${el.description}` : '';
            lines.push(`${indent}• [${el.type}] ${el.name}${extra}`);
          }
        }
      }
      lines.push('');
    }

    return lines.join('\n') || 'No elements extracted from design.';
  }
}
