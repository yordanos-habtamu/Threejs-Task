/**
 * Shared Tool Schemas and Strict Argument Validator for Milestone 9.
 * Used identically by:
 *   1. Browser EditorAPI (runtime safety & validation)
 *   2. Node.js AI Backend (LLM tool definitions & post-LLM argument validation)
 *   3. Standalone MCP Server (tools/list & tools/call validation)
 */

const VECTOR3_SCHEMA = {
  type: 'object',
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
    z: { type: 'number' }
  },
  additionalProperties: false
};

export const TOOL_DEFINITIONS = [
  // =========================================================================
  // Object Tools
  // =========================================================================
  {
    name: 'create_object',
    category: 'object',
    destructive: false,
    description: 'Create a 3D primitive mesh (box, sphere, cylinder, cone, pyramid, torus, icosahedron, capsule, torusKnot) or empty group in the scene.',
    parameters: {
      type: 'object',
      required: ['type'],
      properties: {
        type: {
          type: 'string',
          enum: [
            'box',
            'sphere',
            'cylinder',
            'cone',
            'pyramid',
            'torus',
            'icosahedron',
            'capsule',
            'torusKnot',
            'group'
          ]
        },
        name: { type: 'string', maxLength: 80 },
        color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        position: VECTOR3_SCHEMA,
        rotation: VECTOR3_SCHEMA,
        scale: VECTOR3_SCHEMA
      },
      additionalProperties: false
    }
  },
  {
    name: 'delete_object',
    category: 'object',
    destructive: true,
    description: 'Delete one or more unlocked objects by ID or name. Bulk deletions require user confirmation.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        ids: { type: 'array', items: { type: 'string' } },
        all: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'duplicate_object',
    category: 'object',
    destructive: false,
    description: 'Duplicate an existing mesh or group with an optional position offset.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        name: { type: 'string', maxLength: 80 },
        offset: VECTOR3_SCHEMA
      },
      additionalProperties: false
    }
  },
  {
    name: 'rename_object',
    category: 'object',
    destructive: false,
    description: 'Rename an existing object without changing its ID.',
    parameters: {
      type: 'object',
      required: ['id', 'name'],
      properties: {
        id: { type: 'string' },
        name: { type: 'string', minLength: 1, maxLength: 80 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'select_objects',
    category: 'object',
    destructive: false,
    description: 'Select one or more objects by ID/name, select all, or clear selection.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
        all: { type: 'boolean' },
        clear: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'transform_object',
    category: 'object',
    destructive: false,
    description: 'Move, rotate (in degrees or radians), or scale an object by ID or name. Supports relative placement above/below/beside another object.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        position: VECTOR3_SCHEMA,
        rotation: VECTOR3_SCHEMA,
        rotationDegrees: VECTOR3_SCHEMA,
        scale: VECTOR3_SCHEMA,
        relative: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'group_objects',
    category: 'object',
    destructive: false,
    description: 'Create a new group and move the specified objects into it while preserving world transforms.',
    parameters: {
      type: 'object',
      required: ['ids'],
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 1 },
        name: { type: 'string', maxLength: 80 }
      },
      additionalProperties: false
    }
  },

  // =========================================================================
  // Geometry Tools
  // =========================================================================
  {
    name: 'boolean_union',
    category: 'geometry',
    destructive: false,
    description: 'Combine two or more overlapping mesh objects into one merged mesh using Boolean Union.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 2 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'boolean_subtract',
    category: 'geometry',
    destructive: false,
    description: 'Subtract one or more cutter meshes from a target mesh using Boolean Subtraction.',
    parameters: {
      type: 'object',
      required: ['targetId', 'cutterIds'],
      properties: {
        targetId: { type: 'string' },
        cutterIds: { type: 'array', items: { type: 'string' }, minItems: 1 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'boolean_intersect',
    category: 'geometry',
    destructive: false,
    description: 'Keep only the overlapping volume of two or more meshes using Boolean Intersection.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, minItems: 2 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'subdivide_object',
    category: 'geometry',
    destructive: false,
    description: 'Subdivide a mesh (1-to-4 midpoint triangle subdivision) to increase geometric density.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' }
      },
      additionalProperties: false
    }
  },

  // =========================================================================
  // Material Tools
  // =========================================================================
  {
    name: 'apply_material',
    category: 'material',
    destructive: false,
    description: 'Apply one of the built-in material library presets (Plastic, Rubber, Gold, Silver, Copper, Glass, Wood, Concrete) to one or more objects. For custom metallic/color looks, use update_material instead.',
    parameters: {
      type: 'object',
      required: ['preset'],
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
        id: { type: 'string' },
        preset: {
          type: 'string',
          enum: ['Plastic', 'Rubber', 'Gold', 'Silver', 'Copper', 'Glass', 'Wood', 'Concrete']
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'update_material',
    category: 'material',
    destructive: false,
    description: 'Update material properties (color, roughness, metalness, opacity, transparent, emissive, emissiveIntensity, materialType, clearcoat, transmission, ior) on target objects.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        ids: { type: 'array', items: { type: 'string' } },
        materialType: {
          type: 'string',
          enum: ['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshBasicMaterial']
        },
        color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        roughness: { type: 'number', minimum: 0, maximum: 1 },
        metalness: { type: 'number', minimum: 0, maximum: 1 },
        opacity: { type: 'number', minimum: 0, maximum: 1 },
        transparent: { type: 'boolean' },
        emissive: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        emissiveIntensity: { type: 'number', minimum: 0, maximum: 10 },
        clearcoat: { type: 'number', minimum: 0, maximum: 1 },
        transmission: { type: 'number', minimum: 0, maximum: 1 },
        ior: { type: 'number', minimum: 1, maximum: 2.5 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'change_object_color',
    category: 'material',
    destructive: false,
    description: 'Change the base color (hex string like #ff0000) of one or more objects.',
    parameters: {
      type: 'object',
      required: ['color'],
      properties: {
        id: { type: 'string' },
        ids: { type: 'array', items: { type: 'string' } },
        color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }
      },
      additionalProperties: false
    }
  },

  // =========================================================================
  // Lighting Tools
  // =========================================================================
  {
    name: 'create_light',
    category: 'lighting',
    destructive: false,
    description: 'Create a new scene light (ambient, directional, point, spot, hemisphere).',
    parameters: {
      type: 'object',
      required: ['type'],
      properties: {
        type: { type: 'string', enum: ['ambient', 'directional', 'point', 'spot', 'hemisphere'] },
        name: { type: 'string', maxLength: 80 },
        color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        groundColor: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        intensity: { type: 'number', minimum: 0, maximum: 50 },
        position: VECTOR3_SCHEMA,
        target: VECTOR3_SCHEMA,
        castShadow: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'update_light',
    category: 'lighting',
    destructive: false,
    description: 'Update properties of an existing light by ID or name.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        groundColor: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        intensity: { type: 'number', minimum: 0, maximum: 50 },
        position: VECTOR3_SCHEMA,
        target: VECTOR3_SCHEMA,
        castShadow: { type: 'boolean' },
        distance: { type: 'number', minimum: 0, maximum: 500 },
        decay: { type: 'number', minimum: 0, maximum: 10 },
        angle: { type: 'number', minimum: 0.05, maximum: 1.57 },
        penumbra: { type: 'number', minimum: 0, maximum: 1 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'delete_light',
    category: 'lighting',
    destructive: false,
    description: 'Delete a light by ID or name.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'set_environment',
    category: 'lighting',
    destructive: false,
    description: 'Apply a lighting preset (studio, daylight, sunset, night, softbox, dramatic) or update background/environment/shadow settings.',
    parameters: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: ['studio', 'daylight', 'sunset', 'night', 'softbox', 'dramatic']
        },
        backgroundColor: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
        environmentIntensity: { type: 'number', minimum: 0, maximum: 5 },
        environmentRotation: { type: 'number', minimum: 0, maximum: 360 },
        shadowsEnabled: { type: 'boolean' },
        shadowQuality: { type: 'string', enum: ['low', 'medium', 'high'] }
      },
      additionalProperties: false
    }
  },

  // =========================================================================
  // Sculpting Tools
  // =========================================================================
  {
    name: 'sculpt_object',
    category: 'sculpt',
    destructive: false,
    description: 'Apply a sculpting brush stroke to a mesh at a world point or surface side (top, bottom, front, back, left, right).',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        brush: { type: 'string', enum: ['draw', 'grab', 'smooth', 'inflate', 'flatten', 'pinch'] },
        surface: { type: 'string', enum: ['top', 'bottom', 'front', 'back', 'left', 'right'] },
        point: VECTOR3_SCHEMA,
        normal: VECTOR3_SCHEMA,
        grabDelta: VECTOR3_SCHEMA,
        radius: { type: 'number', minimum: 0.05, maximum: 6.0 },
        strength: { type: 'number', minimum: 0.01, maximum: 1.0 },
        direction: { type: 'number', enum: [1, -1] },
        steps: { type: 'number', minimum: 1, maximum: 10 },
        symmetryX: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'set_sculpt_brush',
    category: 'sculpt',
    destructive: false,
    description: 'Configure active sculpting brush settings (brush, radius, strength, falloff, direction, symmetry).',
    parameters: {
      type: 'object',
      properties: {
        brush: { type: 'string', enum: ['draw', 'grab', 'smooth', 'inflate', 'flatten', 'pinch'] },
        radius: { type: 'number', minimum: 0.05, maximum: 6.0 },
        strength: { type: 'number', minimum: 0.01, maximum: 1.0 },
        falloff: { type: 'string', enum: ['smooth', 'linear', 'sharp', 'constant'] },
        direction: { type: 'number', enum: [1, -1] },
        smoothIterations: { type: 'number', minimum: 1, maximum: 6 },
        symmetryX: { type: 'boolean' },
        symmetryY: { type: 'boolean' },
        symmetryZ: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'subdivide_geometry',
    category: 'sculpt',
    destructive: false,
    description: 'Subdivide the geometry of a mesh object to increase vertex/triangle density for sculpting.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' }
      },
      additionalProperties: false
    }
  },

  // =========================================================================
  // Project & Query Tools
  // =========================================================================
  {
    name: 'save_project',
    category: 'project',
    destructive: false,
    description: 'Save the current 3D project with an optional name.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 80 }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_scene_summary',
    category: 'project',
    destructive: false,
    description: 'Get a compact structured summary of all objects, materials, selection, lights, and environment in the scene.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: 'get_object_details',
    category: 'project',
    destructive: false,
    description: 'Get detailed geometry stats, bounding box, transform, and material details for a specific object by ID or name.',
    parameters: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' }
      },
      additionalProperties: false
    }
  }
];

export const TOOL_MAP = new Map(TOOL_DEFINITIONS.map(t => [t.name, t]));

/**
 * Validates a value against a JSON-Schema subset (object, array, string, number, boolean, enum, bounds, regex).
 * @param {*} value
 * @param {object} schema
 * @param {string} path
 * @param {string[]} errors
 */
function validateValue(value, schema, path, errors) {
  if (!schema) return;

  if (schema.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (value[reqKey] === undefined || value[reqKey] === null) {
          errors.push(`Missing required parameter "${reqKey}".`);
        }
      }
    }
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      if (!Object.prototype.hasOwnProperty.call(props, k)) {
        if (schema.additionalProperties === false) {
          errors.push(`Unexpected parameter "${path ? `${path}.${k}` : k}".`);
        }
        continue;
      }
      validateValue(v, props[k], path ? `${path}.${k}` : k, errors);
    }
    return;
  }

  if (schema.type === 'array') {
    if (!Array.isArray(value)) {
      errors.push(`${path} must be an array.`);
      return;
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path} must contain at least ${schema.minItems} item(s).`);
    }
    if (schema.items) {
      value.forEach((item, idx) => validateValue(item, schema.items, `${path}[${idx}]`, errors));
    }
    return;
  }

  if (schema.type === 'string') {
    if (typeof value !== 'string') {
      errors.push(`${path} must be a string.`);
      return;
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path} must be at least ${schema.minLength} character(s).`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path} must be at most ${schema.maxLength} characters.`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${path} does not match expected format (${schema.pattern}).`);
    }
  } else if (schema.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push(`${path} must be a finite number.`);
      return;
    }
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${path} must be >= ${schema.minimum}.`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${path} must be <= ${schema.maximum}.`);
    }
  } else if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') {
      errors.push(`${path} must be a boolean.`);
      return;
    }
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${path} must be one of: ${schema.enum.join(', ')}.`);
  }
}

/**
 * Validates tool name and arguments against TOOL_DEFINITIONS.
 * @param {string} toolName
 * @param {object} args
 * @returns {{ valid: boolean, errors: string[], tool?: object }}
 */
export function validateToolArgs(toolName, args = {}) {
  const tool = TOOL_MAP.get(toolName);
  if (!tool) {
    return {
      valid: false,
      errors: [`Unknown tool "${toolName}".`]
    };
  }
  const errors = [];
  validateValue(args ?? {}, tool.parameters, '', errors);
  return {
    valid: errors.length === 0,
    errors,
    tool
  };
}
