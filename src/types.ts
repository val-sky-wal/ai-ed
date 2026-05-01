export interface FigmaNode {
  id: string;
  name: string;
  type: string;
  characters?: string;
  children?: FigmaNode[];
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  componentId?: string;
  description?: string;
  prototypeNodeID?: string;
}

export interface FigmaFile {
  name: string;
  lastModified: string;
  thumbnailUrl?: string;
  document: FigmaNode;
}

export interface DesignElement {
  name: string;
  type: string;
  text?: string;
  frame: string;
  depth: number;
  description?: string;
}

export interface AnalysisResult {
  summary: string;
  screens: ScreenAnalysis[];
  apiMappings: ApiMapping[];
  missingElements: MissingElement[];
  overallAssessment: string;
}

export interface ScreenAnalysis {
  name: string;
  purpose: string;
  elements: string[];
}

export interface ApiMapping {
  uiElement: string;
  screen: string;
  apiField: string;
  apiEndpoint: string;
  required: boolean;
  present: boolean;
  notes: string;
}

export interface MissingElement {
  apiField: string;
  apiEndpoint: string;
  required: boolean;
  description: string;
  suggestion: string;
}

export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'High-level summary of what the design represents and its overall purpose',
    },
    screens: {
      type: 'array',
      description: 'Analysis of each screen or frame in the design',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          purpose: { type: 'string', description: 'What this screen is for' },
          elements: {
            type: 'array',
            items: { type: 'string' },
            description: 'Key UI elements present on this screen',
          },
        },
        required: ['name', 'purpose', 'elements'],
        additionalProperties: false,
      },
    },
    apiMappings: {
      type: 'array',
      description: 'Mappings between UI elements and API fields/endpoints',
      items: {
        type: 'object',
        properties: {
          uiElement: { type: 'string', description: 'Name of the UI element in the design' },
          screen: { type: 'string', description: 'Which screen this element is on' },
          apiField: { type: 'string', description: 'The API field or parameter this element maps to' },
          apiEndpoint: { type: 'string', description: 'The API endpoint this element relates to' },
          required: { type: 'boolean', description: 'Whether this API field is required' },
          present: { type: 'boolean', description: 'Whether the UI element is present in the design' },
          notes: { type: 'string', description: 'Any relevant notes about this mapping' },
        },
        required: ['uiElement', 'screen', 'apiField', 'apiEndpoint', 'required', 'present', 'notes'],
        additionalProperties: false,
      },
    },
    missingElements: {
      type: 'array',
      description: 'API fields or actions that are missing from the UI design',
      items: {
        type: 'object',
        properties: {
          apiField: { type: 'string', description: 'The missing API field or action' },
          apiEndpoint: { type: 'string', description: 'Which API endpoint this belongs to' },
          required: { type: 'boolean', description: 'Whether this is a required field' },
          description: { type: 'string', description: 'What this field does and why it matters' },
          suggestion: { type: 'string', description: 'Suggested UI element or placement to add it' },
        },
        required: ['apiField', 'apiEndpoint', 'required', 'description', 'suggestion'],
        additionalProperties: false,
      },
    },
    overallAssessment: {
      type: 'string',
      description: 'Overall assessment of how well the design covers the API requirements, including completeness score and key gaps',
    },
  },
  required: ['summary', 'screens', 'apiMappings', 'missingElements', 'overallAssessment'],
  additionalProperties: false,
} as const;
