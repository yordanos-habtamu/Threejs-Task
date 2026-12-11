/**
 * Built-in Procedural Texture Generator.
 * Renders crisp 512x512 canvas textures and returns PNG Data URLs so they integrate
 * directly with MaterialManager's texture slots, Undo/Redo, and JSON Save/Load.
 */

export const PROCEDURAL_TEXTURES = [
  { id: 'checker', label: 'Checker', defaultSlot: 'map' },
  { id: 'wood', label: 'Wood Grain', defaultSlot: 'map' },
  { id: 'marble', label: 'Marble', defaultSlot: 'map' },
  { id: 'brick', label: 'Brick', defaultSlot: 'map' },
  { id: 'carbon', label: 'Carbon Fiber', defaultSlot: 'map' },
  { id: 'brushed', label: 'Brushed Metal', defaultSlot: 'roughnessMap' },
  { id: 'hexgrid', label: 'Hex Grid', defaultSlot: 'map' },
  { id: 'concrete', label: 'Concrete', defaultSlot: 'map' }
];

// Deterministic hash for repeatable procedural patterns
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise(x * freq, y * freq);
    freq *= 2;
    amp *= 0.5;
  }
  return v;
}

const _cache = new Map();

/**
 * Generates (or retrieves cached) 512x512 PNG Data URL for a procedural texture ID.
 * @param {string} id
 * @returns {{ name: string, dataUrl: string }}
 */
export function generateProceduralTexture(id) {
  if (_cache.has(id)) return _cache.get(id);

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  switch (id) {
    case 'checker': {
      const cells = 8;
      const cell = size / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#e4e4e7' : '#27272a';
          ctx.fillRect(x * cell, y * cell, cell, cell);
        }
      }
      break;
    }

    case 'wood': {
      const img = ctx.createImageData(size, size);
      const d = img.data;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const v = y / size;
          const warp = fbm(u * 6, v * 3, 4) * 0.45;
          const rings = Math.sin((u * 14 + warp * 10) * Math.PI * 2) * 0.5 + 0.5;
          const grain = valueNoise(u * 40, v * 8) * 0.12;
          const t = Math.min(1, Math.max(0, rings * 0.78 + grain));
          const idx = (y * size + x) * 4;
          d[idx] = Math.round(92 + t * 88);
          d[idx + 1] = Math.round(56 + t * 58);
          d[idx + 2] = Math.round(30 + t * 34);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      break;
    }

    case 'marble': {
      const img = ctx.createImageData(size, size);
      const d = img.data;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = x / size;
          const v = y / size;
          const turb = fbm(u * 6, v * 6, 5);
          const vein = Math.abs(Math.sin((u * 3 + v * 2 + turb * 3.2) * Math.PI));
          const shade = Math.pow(vein, 0.35);
          const c = Math.round(70 + shade * 175);
          const idx = (y * size + x) * 4;
          d[idx] = c;
          d[idx + 1] = Math.min(255, c + 2);
          d[idx + 2] = Math.min(255, c + 6);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      break;
    }

    case 'brick': {
      ctx.fillStyle = '#a1a1aa';
      ctx.fillRect(0, 0, size, size);
      const rows = 8;
      const cols = 4;
      const bh = size / rows;
      const bw = size / cols;
      const mortar = 5;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (bw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const shade = 0.85 + hash2(c + 10, r + 20) * 0.3;
          const rr = Math.min(220, Math.round(165 * shade));
          const gg = Math.min(130, Math.round(68 * shade));
          const bb = Math.min(100, Math.round(52 * shade));
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(
            c * bw + offset + mortar * 0.5,
            r * bh + mortar * 0.5,
            bw - mortar,
            bh - mortar
          );
        }
      }
      break;
    }

    case 'carbon': {
      ctx.fillStyle = '#111114';
      ctx.fillRect(0, 0, size, size);
      const tile = 16;
      for (let y = 0; y < size; y += tile) {
        for (let x = 0; x < size; x += tile) {
          const phase = ((x / tile) + (y / tile)) % 2 === 0;
          const grad = ctx.createLinearGradient(x, y, x + tile, y + tile);
          if (phase) {
            grad.addColorStop(0, '#18181c');
            grad.addColorStop(0.5, '#34343c');
            grad.addColorStop(1, '#121216');
          } else {
            grad.addColorStop(0, '#2a2a32');
            grad.addColorStop(0.5, '#151519');
            grad.addColorStop(1, '#26262e');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(x, y, tile - 1, tile - 1);
        }
      }
      break;
    }

    case 'brushed': {
      const img = ctx.createImageData(size, size);
      const d = img.data;
      for (let y = 0; y < size; y++) {
        const rowTone = 145 + (hash2(1, y) - 0.5) * 42;
        for (let x = 0; x < size; x++) {
          const streak = (valueNoise(x * 0.04, y * 0.85) - 0.5) * 48;
          const c = Math.max(40, Math.min(245, Math.round(rowTone + streak)));
          const idx = (y * size + x) * 4;
          d[idx] = c;
          d[idx + 1] = c;
          d[idx + 2] = c;
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      break;
    }

    case 'hexgrid': {
      ctx.fillStyle = '#121216';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#e8833a';
      ctx.lineWidth = 2.5;
      const r = 28;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      for (let row = -1; row < size / dy + 2; row++) {
        for (let col = -1; col < size / dx + 2; col++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i;
            const px = cx + r * Math.cos(a);
            const py = cy + r * Math.sin(a);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = '#1c1c22';
          ctx.fill();
          ctx.stroke();
        }
      }
      break;
    }

    case 'concrete':
    default: {
      const img = ctx.createImageData(size, size);
      const d = img.data;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const n = fbm(x / 48, y / 48, 5);
          const speckle = (hash2(x, y) - 0.5) * 26;
          const c = Math.max(55, Math.min(220, Math.round(115 + n * 70 + speckle)));
          const idx = (y * size + x) * 4;
          d[idx] = c;
          d[idx + 1] = c;
          d[idx + 2] = Math.max(0, c - 3);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      break;
    }
  }

  const meta = PROCEDURAL_TEXTURES.find(t => t.id === id);
  const result = {
    name: `${meta?.label || id}.png`,
    dataUrl: canvas.toDataURL('image/png')
  };
  _cache.set(id, result);
  return result;
}
