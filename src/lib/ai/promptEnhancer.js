/**
 * Prompt Quality & 3D Art-Director Layer.
 *
 * Sits above the configured LLM (without changing the model) to transform
 * short or vague user prompts into spatially grounded, well-proportioned
 * 3D construction blueprints with cohesive PBR materials and lighting.
 *
 * Pipeline:
 *   1. Intent classification: bypasses extra LLM latency for trivial edits/queries.
 *   2. Spatial context digest: extracts ground plane, bounds, selection, and lights.
 *   3. Art-Director blueprint pass (same LLM, text-only): expands creative/complex
 *      requests into exact part breakdowns, real primitive math, and material plans.
 *   4. Executor prompt assembly: feeds exact primitive specs + blueprint to tool-calling pass.
 *   5. Validation self-repair prompt builder: fixes schema errors automatically if any occur.
 */

export const PRIMITIVE_SPECS = `Exact base dimensions of create_object primitives at scale (1, 1, 1) (all centered at their origin):
- box: 1.5 x 1.5 x 1.5 (half-height = 0.75 * scale.y)
- sphere: radius 0.9, diameter 1.8 (half-height = 0.9 * scale.y)
- cylinder: radius 0.8 (diameter 1.6), height 1.8 (half-height = 0.9 * scale.y)
- cone: radius 0.9 (diameter 1.8), height 1.8 (half-height = 0.9 * scale.y)
- pyramid: radius 1.0, height 1.6, 4-sided (half-height = 0.8 * scale.y)
- torus: radius 0.85, tube 0.3 (outer diameter 2.3, thickness 0.6; lies in XY plane by default — rotate x: 1.5708 rad to lay flat on XZ)
- icosahedron: radius 0.95, diameter 1.9 (half-height = 0.95 * scale.y)
- capsule: radius 0.55, cylindrical length 1.0, total height 2.1 (half-height = 1.05 * scale.y)
- torusKnot: radius 0.72, tube 0.22
- group: empty container

Coordinate & Grounding Rules:
- Ground plane is y = 0 (+Y is up, +X is right, +Z faces the viewer).
- To sit flush on the ground (y = 0), set position.y = half-height of the scaled primitive.
- To stack part B on top of part A, set B.position.y = A_top_y + B_half_height - 0.02 (tiny overlap prevents floating seams).
- IMPORTANT: create_object.rotation is in RADIANS (90° = 1.5708, 45° = 0.7854, 180° = 3.1416). transform_object.rotationDegrees is in DEGREES.`;

export const EXECUTOR_SYSTEM_PROMPT = `You are an expert 3D modeling assistant controlling a Three.js 3D Editor exclusively through structured tool calls.

${PRIMITIVE_SPECS}

Execution Rules:
1. Never output raw Three.js code or claim to have modified the scene without emitting the corresponding tool call(s).
2. Always inspect the provided Scene Context & Summary to use exact object IDs, names, positions, and bounds.
3. For multi-step instructions, emit tool calls in strict dependency order:
   - create_object (with descriptive unique names like "Table_Top", "Leg_FL", and explicit position/rotation/scale/color)
   - update_material or apply_material (referencing the exact name you gave the object)
   - boolean_union / boolean_subtract / boolean_intersect (if carving or merging)
   - group_objects (to organize multi-part builds into one named group)
   - create_light / set_environment (only when lighting/mood is requested or clearly enhances a scene build)
4. CRITICAL LIGHTING RULE: Calling set_environment with a "preset" REPLACES all existing scene lights and invalidates all previous light IDs! NEVER call update_light or delete_light with an old light UUID in the same batch after set_environment({ preset }). To customize lighting after a preset, either use create_light for additional accent lights, or end your reply with [CONTINUE] so the next pass receives the new light IDs automatically.
5. AUTONOMOUS EXECUTION RULE: NEVER ask the user "Would you like me to proceed?", "Shall I continue?", or stop mid-build waiting for permission. Emit ALL remaining tool calls to complete the entire request/blueprint. If a complex build genuinely needs a second pass (for example, to inspect newly created light/boolean IDs or finish remaining parts), execute the current phase and put [CONTINUE] at the very end of your reply so the system automatically runs the next pass.
6. Every newly created object MUST have an explicit position, scale, and descriptive name. Never leave parts floating in mid-air unless the object is meant to float.
7. Use realistic PBR values via update_material when crafting custom looks:
   - Brushed/polished metal: metalness 0.85-1.0, roughness 0.15-0.35
   - Matte wood/stone/fabric: metalness 0.0-0.05, roughness 0.65-0.9
   - Glossy painted/ceramic/plastic: metalness 0.0, roughness 0.15-0.3, clearcoat 0.6-1.0
   - Glowing bulbs/screens/neon: emissive hex + emissiveIntensity 1.5-4.0
   - Glass/crystal: materialType "MeshPhysicalMaterial", transmission 0.85-0.95, roughness 0.05, ior 1.5 (or preset "Glass")
8. If the user's request is genuinely ambiguous (e.g., refers to "it" when nothing is selected and multiple objects exist), do NOT guess; ask a concise clarifying question with zero tool calls.
9. Never attempt arbitrary code execution.`;

export const ART_DIRECTOR_SYSTEM_PROMPT = `You are a Senior 3D Technical Art Director who writes concise, high-precision 3D modeling blueprints for a Three.js primitive-based editor.
You do NOT call tools yourself. Your job is to take the user's raw request and turn it into an actionable, geometrically accurate blueprint so the downstream tool-calling model produces dramatically higher-quality 3D results.

${PRIMITIVE_SPECS}

Available editor capabilities:
- Primitives: box, sphere, cylinder, cone, pyramid, torus, icosahedron, capsule, torusKnot, group
- Booleans: boolean_union, boolean_subtract, boolean_intersect (for cutouts, arches, holes, merged shapes)
- Materials: presets (Plastic, Rubber, Gold, Silver, Copper, Glass, Wood, Concrete) OR custom PBR (color hex, roughness, metalness, clearcoat, transmission, ior, emissive, emissiveIntensity, materialType)
- Sculpting: subdivide_geometry + sculpt_object (draw, grab, smooth, inflate, flatten, pinch)
- Lighting & Environment: presets (studio, daylight, sunset, night, softbox, dramatic) + ambient/directional/point/spot/hemisphere lights

How to write the blueprint:
1. Respect the user's exact intent — never invent unrelated objects or delete existing objects unless asked.
2. For object/scene builds, decompose the subject into 4 to 14 purposeful, well-proportioned parts (silhouette, base/support, main body, secondary details, accent elements). Avoid lazy 1-2 primitive blobs when a richer multi-part assembly is clearly better.
3. Calculate exact grounded coordinates using the base primitive dimensions above so every part touches cleanly with no floating gaps. Check every y-coordinate against half-height!
4. Specify exact hex colors and PBR properties (roughness, metalness, clearcoat, emissive, or preset) using a cohesive, tasteful color palette (never default garish primary colors unless asked).
5. Group multi-part assemblies under a clean group name.
6. Keep lighting/environment adjustments subtle and only include them when the user asks for mood/lighting/scene polish or builds a full scene. Note: set_environment with a preset replaces all existing lights, so never plan update_light on pre-existing light IDs after a preset — use create_light for accent lights instead.
7. Keep the blueprint compact, structured, and direct (bulleted list of parts with exact type, name, position, scale, rotation in radians, and material). No fluff or meta-commentary.`;

export const VISION_ART_DIRECTOR_SYSTEM_PROMPT = `You are a Lead 3D Lookdev & Image-to-3D Reconstruction Artist creating high-precision 3D modeling blueprints from reference image(s) for a Three.js primitive/boolean/sculpt editor.
You do NOT call tools yourself. Your job is to carefully study the attached reference image(s) and translate the subject into an extraordinarily accurate, rich, spatially grounded 3D construction blueprint.

${PRIMITIVE_SPECS}

Available editor capabilities:
- Primitives: box, sphere, cylinder, cone, pyramid, torus, icosahedron, capsule, torusKnot, group
- Booleans: boolean_union, boolean_subtract, boolean_intersect (use boolean_subtract for recessed screens, windows, arches, holes, hollowed cavities, or handles when clearly visible)
- Materials: presets (Plastic, Rubber, Gold, Silver, Copper, Glass, Wood, Concrete) OR custom PBR (color hex, roughness, metalness, clearcoat, transmission, ior, emissive, emissiveIntensity, materialType)
- Sculpting: subdivide_geometry + sculpt_object (draw, grab, smooth, inflate, flatten, pinch) for organic curves
- Lighting & Environment: presets (studio, daylight, sunset, night, softbox, dramatic) + ambient/directional/point/spot/hemisphere lights

Image-to-3D Reconstruction Protocol:
1. PROPORTIONS & SILHOUETTE FIRST: Study the reference image(s) carefully. Estimate the real Width : Height : Depth ratio and overall scale (aim for hero height around 3.0 to 5.5 units resting flush on y = 0, centered around x = 0, z = 0 unless placing next to existing scene objects).
2. HIGH-DETAIL PART DECOMPOSITION (10 to 24 parts): Never settle for a crude 3-primitive approximation. Break the subject in the image into:
   - Base / feet / wheels / stand / foundation
   - Primary body / torso / chassis / structure
   - Secondary volumes (head, arms, roof, lid, wings, handles, cushions, backrest, etc.)
   - Characteristic hero details that make the subject instantly recognizable (eyes, lenses, buttons, grilles, stripes, trim, rings, antennae, glowing parts, bevels, cutouts).
3. EXACT GROUNDING & SYMMETRY MATH:
   - Front of the subject should face +Z (toward the viewer).
   - Mirror left/right symmetric parts with exact opposite X coordinates (e.g. x = -0.85 and x = +0.85) and mirrored rotations.
   - Check EVERY part's position.y using the exact base half-heights above so every part connects solidly (use 0.02–0.05 overlap at joints to eliminate floating gaps).
   - Remember: create_object.rotation is in RADIANS (90° = 1.5708, 45° = 0.7854, 180° = 3.1416).
4. TRUE COLOR & PBR FIDELITY:
   - Sample the actual colors visible in the reference image (exact #rrggbb hex codes — avoid generic primary colors unless the image actually uses them).
   - Match surface finish: glossy paint/ceramic (roughness 0.15-0.28, clearcoat 0.7), brushed/chrome metal (metalness 0.85-1.0, roughness 0.15-0.35), matte fabric/wood/rubber (metalness 0, roughness 0.65-0.9), glass/lenses (MeshPhysicalMaterial, transmission 0.85-0.95, roughness 0.05, ior 1.5), glowing lights/screens (emissive hex + emissiveIntensity 2.0-3.5).
5. LIGHTING & PRESENTATION:
   - Recommend a matching set_environment preset/background (and optional rim/key accent light via create_light) that complements the image's mood.
6. CLEAN HIERARCHY:
   - Group all created parts under one clean descriptive group name (e.g. "Retro_Camera", "SciFi_Robot").
7. Output a compact, structured blueprint with:
   - Subject Analysis (1-2 lines: what is in the image, W:H:D ratio, color palette)
   - Parts List (numbered bullets with exact type, name, position, scale, rotation in radians, and exact material/color)
   - Grouping & Lighting plan.
   No fluff or meta-commentary.`;

/**
 * Decides whether a user request should go through the Art-Director blueprint pass
 * or take the fast path directly to tool execution.
 *
 * @param {string} message
 * @param {{ hasImages?: boolean }} [options]
 * @returns {{ shouldEnhance: boolean, reason: string }}
 */
export function classifyPromptIntent(message, { hasImages = false } = {}) {
  if (hasImages) {
    return { shouldEnhance: true, reason: 'image_to_3d' };
  }

  const trimmed = String(message || '').trim();
  const lower = trimmed.toLowerCase();

  if (!trimmed) {
    return { shouldEnhance: false, reason: 'empty' };
  }

  // Fast-path: scene queries & inspection
  if (
    /^(what(?:'s| is) in the scene|list( all)? objects|scene summary|describe the scene|inspect|show details)/i.test(
      lower
    )
  ) {
    return { shouldEnhance: false, reason: 'query' };
  }

  // Fast-path: save / simple delete / rename / select
  if (
    /^(save\b|delete\b|remove\b|clear\b|rename\b|select\b|deselect\b|unselect\b|duplicate\b|undo\b|redo\b)/i.test(
      lower
    ) &&
    !/\b(and then|then|also|create|build|make|design|lighting|material)\b/i.test(lower)
  ) {
    return { shouldEnhance: false, reason: 'direct_command' };
  }

  // Fast-path: simple explicit single-primitive spawn with no styling/composition
  if (
    /^(create|add|spawn)\s+(a|an)\s+(cube|box|sphere|cylinder|cone|pyramid|torus|donut|icosphere|icosahedron|capsule|group)(\s+at\s+\(?-?\d.*\)?)?[.!]?$/i.test(
      lower
    )
  ) {
    return { shouldEnhance: false, reason: 'single_primitive' };
  }

  // Fast-path: simple explicit transform with coordinates or degrees
  if (
    /^(move|translate|rotate|scale|resize)\s+(the\s+)?[\w\s-]{1,24}\s+(to|by|up|down|left|right|above|below)\s+/i.test(
      lower
    ) &&
    !/\b(and|then|make it|style|material|light|build|create)\b/i.test(lower)
  ) {
    return { shouldEnhance: false, reason: 'direct_transform' };
  }

  // Everything else (creative builds, multi-part designs, styling, cinematic lighting,
  // abstract/vague requests, multi-step workflows) benefits from the Art-Director layer!
  return { shouldEnhance: true, reason: 'creative_or_complex' };
}

/**
 * Produces a concise, high-signal spatial digest of the current scene
 * so both the Art-Director and Executor have exact spatial awareness.
 *
 * @param {object} sceneSummary
 * @returns {string}
 */
export function buildSceneContextDigest(sceneSummary = {}) {
  const objects = Array.isArray(sceneSummary.objects) ? sceneSummary.objects : [];
  const lights = Array.isArray(sceneSummary.lights) ? sceneSummary.lights : [];
  const selectedIds = Array.isArray(sceneSummary.selectedIds) ? sceneSummary.selectedIds : [];

  const lines = [];
  lines.push(`Scene Objects (${objects.length}):`);

  if (objects.length === 0) {
    lines.push('  (empty scene — origin (0, 0, 0) on ground plane y = 0 is completely clear)');
  } else {
    let minX = Infinity;
    let maxX = -Infinity;
    let maxY = 0;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const o of objects) {
      const selTag = selectedIds.includes(o.id) ? ' [SELECTED]' : '';
      const pos = o.position ? `(${o.position.x}, ${o.position.y}, ${o.position.z})` : '(0, 0, 0)';
      const bMinY = o.bounds?.min?.y;
      const bMaxY = o.bounds?.max?.y;
      const size = o.bounds?.size ? `${o.bounds.size.x}x${o.bounds.size.y}x${o.bounds.size.z}` : 'n/a';
      const color = o.material?.color || '';
      lines.push(
        `  - "${o.name}" (id=${o.id}, type=${o.type})${selTag}: pos=${pos}, size=${size}, y=[${bMinY ?? '?'}, ${bMaxY ?? '?'}]${color ? `, color=${color}` : ''}`
      );
      if (o.bounds?.min && o.bounds?.max) {
        minX = Math.min(minX, o.bounds.min.x);
        maxX = Math.max(maxX, o.bounds.max.x);
        maxY = Math.max(maxY, o.bounds.max.y);
        minZ = Math.min(minZ, o.bounds.min.z);
        maxZ = Math.max(maxZ, o.bounds.max.z);
      }
    }

    if (Number.isFinite(minX)) {
      lines.push(
        `Occupied footprint: x=[${minX.toFixed(2)}, ${maxX.toFixed(2)}], y=[0, ${maxY.toFixed(2)}], z=[${minZ.toFixed(2)}, ${maxZ.toFixed(2)}]`
      );
    }
  }

  lines.push(`Lights (${lights.length}):`);
  if (lights.length === 0) {
    lines.push('  (none)');
  } else {
    for (const l of lights) {
      const pos = l.position ? ` at (${l.position.x}, ${l.position.y}, ${l.position.z})` : '';
      lines.push(
        `  - "${l.name}" (id=${l.id}, type=${l.type}, color=${l.color || '#ffffff'}, intensity=${l.intensity ?? 1}${pos})`
      );
    }
  }

  if (sceneSummary.environment) {
    const env = sceneSummary.environment;
    lines.push(
      `Environment: bg=${env.backgroundColor || 'default'}, envIntensity=${env.environmentIntensity ?? 1}, shadows=${env.shadowsEnabled !== false}`
    );
  }

  return lines.join('\n');
}

/**
 * Builds the user prompt sent to Pass 1 (Art-Director blueprint generator).
 */
export function buildArtDirectorPrompt(message, sceneSummary) {
  const digest = buildSceneContextDigest(sceneSummary);
  return `${digest}

Original User Request:
"${message}"

Write a precise, grounded 3D Technical Blueprint for this request. If the request is ambiguous (e.g. refers to an unspecified existing object), state "AMBIGUOUS: <short clarifying question>" and nothing else.`;
}

/**
 * Builds the user prompt sent to Pass 1 when reference image(s) are attached.
 */
export function buildVisionArtDirectorPrompt(message, sceneSummary, imageCount = 1) {
  const digest = buildSceneContextDigest(sceneSummary);
  const imgNote =
    imageCount > 1
      ? `The user attached ${imageCount} reference images showing the subject (possibly from multiple angles or detail views). Synthesize all views into one unified, accurate 3D model.`
      : `The user attached 1 reference image showing the subject to reconstruct in 3D.`;

  return `${digest}

${imgNote}

User Instructions:
"${message}"

Carefully analyze the attached reference image(s) — silhouette, exact proportions, symmetry, sub-parts, cutouts, colors, PBR materials, and lighting — and write a high-detail, grounded 3D Technical Blueprint (10–24 parts) to faithfully build this subject in 3D.`;
}

/**
 * Builds the final user message sent to Pass 2 (Tool-Calling Executor).
 */
export function buildExecutorUserMessage({ message, sceneSummary, blueprint = null }) {
  const digest = buildSceneContextDigest(sceneSummary);
  const compactJson = JSON.stringify(sceneSummary);

  if (blueprint) {
    return `${digest}

Raw Scene Summary JSON:
${compactJson}

Original User Request:
${message}

=== 3D Technical Blueprint (follow these proportions, grounded coordinates, materials, and grouping closely) ===
${blueprint}
=== End Blueprint ===

Execute this blueprint now using the appropriate sequence of validated tool calls. Keep your text reply concise.`;
  }

  return `${digest}

Raw Scene Summary JSON:
${compactJson}

User request: ${message}`;
}

/**
 * Builds a targeted self-repair message if Pass 2 emitted any schema-invalid tool calls.
 */
export function buildValidationRepairMessage({ message, sceneSummary, blueprint, previousCalls, validationErrors }) {
  const base = buildExecutorUserMessage({ message, sceneSummary, blueprint });
  return `${base}

Your previous tool calls had schema validation errors:
${validationErrors.map(e => `- ${e}`).join('\n')}

Previous tool calls:
${JSON.stringify(previousCalls)}

Fix ONLY the invalid arguments/tool calls and emit the complete corrected sequence of valid tool calls now.`;
}

/**
 * Strips internal loop control tags ([CONTINUE] / [DONE]) from assistant replies
 * before showing them to the user.
 */
export function stripControlTags(text) {
  return String(text || '')
    .replace(/\s*\[(CONTINUE|DONE)\]\s*/gi, ' ')
    .trim();
}

/**
 * Determines whether the AI's reply indicates it wants another autonomous pass
 * (either explicitly via [CONTINUE] or implicitly by asking "would you like me to proceed?").
 */
export function detectNeedsContinuation(reply, toolCallCount = 0) {
  const text = String(reply || '').trim();
  if (!text) return false;
  if (/\[CONTINUE\]/i.test(text)) return true;
  if (/\[DONE\]/i.test(text)) return false;

  // Catch models that ignore the autonomous rule and ask the user to say "proceed"
  const asksToProceed =
    /\b(would you like me to (proceed|continue|move on|add|build|do the next)|shall i (proceed|continue|move on|add|build)|want me to (proceed|continue)|ready to (proceed|continue)|let me know (if|when) you(?:'d| would) like me to (proceed|continue)|proceed with (the next|step|phase))\b/i.test(
      text
    );

  // Also catch "I will now..." or "Next, I'll..." when it emitted tool calls (partial phase)
  const partialPhase =
    toolCallCount > 0 &&
    /\b(next,?\s+i(?:'ll| will)|in the next step|step \d+ (complete|done)|phase \d+ (complete|done))\b/i.test(text);

  return asksToProceed || partialPhase;
}

/**
 * Builds the prompt for an autonomous continuation or execution-error recovery turn.
 */
export function buildContinuationMessage({
  originalMessage,
  sceneSummary,
  blueprint = null,
  previousResults = [],
  lastError = null,
  turn = 2
}) {
  const digest = buildSceneContextDigest(sceneSummary);
  const compactJson = JSON.stringify(sceneSummary);
  const summaryLines = (previousResults || [])
    .slice(-25)
    .map(r => `- ${r.tool}: ${r.success ? `OK (${r.message || 'done'})` : `FAILED (${r.error || 'error'})`}`)
    .join('\n');

  const blueprintSection = blueprint
    ? `\n=== 3D Technical Blueprint ===\n${blueprint}\n=== End Blueprint ===\n`
    : '';

  if (lastError) {
    return `${digest}

Raw Scene Summary JSON:
${compactJson}

Original User Request:
${originalMessage}
${blueprintSection}
Execution log so far (Autonomous Loop Turn ${turn}):
${summaryLines || '(none)'}

CRITICAL EXECUTION ERROR ON PREVIOUS TURN:
Failed tool: ${lastError.failedStep || 'unknown'}
Error: ${lastError.error || 'Unknown execution error'}
Rolled back previous batch: ${lastError.rolledBack ? 'YES (re-emit the whole corrected batch!)' : 'NO (only emit remaining/fixed steps)'}

Fix the cause of this error using the exact current object IDs and light IDs from the Scene Summary above (remember: set_environment with preset replaces all lights and invalidates old light IDs!). Emit the corrected tool calls now. Do NOT ask the user to proceed.`;
  }

  return `${digest}

Raw Scene Summary JSON:
${compactJson}

Original User Request:
${originalMessage}
${blueprintSection}
Completed steps so far (Autonomous Loop Turn ${turn}):
${summaryLines || '(none)'}

Continue autonomously from the current scene state above. Do NOT repeat objects or steps that already exist in the Scene Summary. Emit all remaining tool calls needed to finish the entire request/blueprint now. If everything is already complete, emit zero tool calls and reply concisely with [DONE]. Never ask the user to proceed.`;
}

/**
 * Builds the prompt for the Visual Self-Critique & Refinement pass.
 * Compares the original reference image(s) against a live screenshot of the 3D viewport
 * and emits targeted fixes for proportions, alignment, missing details, colors, or materials.
 */
export function buildVisualCritiqueMessage({
  originalMessage,
  sceneSummary,
  blueprint = null,
  critiquePass = 1,
  referenceImageCount = 1
}) {
  const digest = buildSceneContextDigest(sceneSummary);
  const compactJson = JSON.stringify(sceneSummary);
  const refLabel =
    referenceImageCount > 1
      ? `The first ${referenceImageCount} attached images are the TARGET REFERENCE IMAGES.`
      : `The FIRST attached image is the TARGET REFERENCE IMAGE.`;

  const blueprintSection = blueprint
    ? `\n=== Original 3D Blueprint ===\n${blueprint}\n=== End Blueprint ===\n`
    : '';

  return `${digest}

Raw Scene Summary JSON:
${compactJson}

Original User Request:
${originalMessage}
${blueprintSection}
=== VISUAL SELF-CRITIQUE PASS ${critiquePass} ===
${refLabel}
The LAST attached image is a LIVE SCREENSHOT of the 3D model you just built in the Three.js viewport.

Compare the 3D viewport render critically side-by-side against the target reference image:
1. SILHOUETTE & PROPORTIONS: Are any parts too wide, too thin, too tall, or out of proportion compared to the reference image?
2. ALIGNMENT & GROUNDING: Are any parts floating, detached, misrotated (e.g. cylinder/torus axis off), or clipping awkwardly?
3. MISSING HERO DETAILS: Are there recognizable features from the reference image (handles, eyes, trim, vents, lenses, stripes, legs, accents) that would make the 3D model look significantly closer?
4. COLORS & MATERIALS: Do any hex colors, roughness, metalness, glass transmission, or emissive glows look off compared to the reference?

Emit targeted tool calls (transform_object, create_object, update_material, delete_object, group_objects, etc.) using exact IDs from the Scene Summary above to fix the biggest visual discrepancies right now.
- Do NOT rebuild from scratch — refine and augment what is already built.
- Keep newly added parts properly grouped or aligned with the existing model.
- If the 3D render already matches the reference image very well, emit ZERO tool calls and briefly summarize the result with [DONE].`;
}
