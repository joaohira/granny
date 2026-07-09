const defaultPalette = [
  "#1A1A1C",
  "#AAB97D",
  "#658222",
  "#FF70AE",
  "#FFD500",
  "#2C396A",
  "#D3C8C3",
];

const controlsList = document.getElementById("controlsList");
const previewKnot = document.getElementById("previewKnot");
const paletteSummary = document.getElementById("paletteSummary");
const swatchGrid = document.getElementById("swatchGrid");
const statusMessage = document.getElementById("statusMessage");
const colorRowTemplate = document.getElementById("colorRowTemplate");
const addColorButton = document.getElementById("addColorButton");
const randomizeButton = document.getElementById("randomizeButton");
const previewModeButton = document.getElementById("previewModeButton");
const previewModeKicker = document.getElementById("previewModeKicker");
const previewModeTitle = document.getElementById("previewModeTitle");
const previewModeNote = document.getElementById("previewModeNote");
const sunburstVariantButton = document.getElementById("sunburstVariantButton");
const avoidRepetitionButton = document.getElementById("avoidRepetitionButton");
const copyPaletteButton = document.getElementById("copyPaletteButton");
const shareStateInput = document.getElementById("shareStateInput");
const applyShareStateButton = document.getElementById("applyShareStateButton");
const copyShareStateButton = document.getElementById("copyShareStateButton");
const storageKey = "granny-hex-studio-state-v2";

let palette = [...defaultPalette];
let previewSeed = Math.floor(Math.random() * 4294967295);
let previewMode = "mosaic";
let sunburstVariant = 5;
let avoidColorRepetition = true;
let backgroundIndex = 0;
const combinationHistory = new Map();
let isUpdatingShareStateField = false;

function buildShareState() {
  return [
    "granny-v1",
    previewSeed,
    palette.join(","),
    backgroundIndex,
    sunburstVariant,
    previewMode,
    avoidColorRepetition ? "1" : "0",
  ].join("|");
}

function updateShareStateField() {
  if (!shareStateInput) {
    return;
  }

  isUpdatingShareStateField = true;
  shareStateInput.value = buildShareState();
  isUpdatingShareStateField = false;
}

function parseShareState(raw) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const parts = trimmed.split("|");
  if (parts.length < 6 || parts[0] !== "granny-v1") {
    return null;
  }

  const seed = Number(parts[1]);
  const restoredPalette = parts[2]
    .split(",")
    .map((hex) => normalizeHex(hex.trim()))
    .filter(Boolean);
  const nextBackgroundIndex = Number(parts[3]);
  const nextVariant = Number(parts[4]);
  const nextMode = parts[5];
  const nextAvoidColorRepetition = parts.length >= 7 ? parts[6] !== "0" : true;

  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
    return null;
  }

  if (restoredPalette.length < 3) {
    return null;
  }

  if (!Number.isInteger(nextBackgroundIndex) || nextBackgroundIndex < 0 || nextBackgroundIndex >= restoredPalette.length) {
    return null;
  }

  if (nextVariant !== 5 && nextVariant !== 6) {
    return null;
  }

  if (nextMode !== "mosaic" && nextMode !== "sunburst") {
    return null;
  }

  return {
    seed,
    palette: restoredPalette,
    backgroundIndex: nextBackgroundIndex,
    sunburstVariant: nextVariant,
    previewMode: nextMode,
    avoidColorRepetition: nextAvoidColorRepetition,
  };
}

function applyShareState(raw, { silent = false } = {}) {
  const parsedState = parseShareState(raw);
  if (!parsedState) {
    if (!silent) {
      setStatus("Estado inválido. Use o formato seed + cores gerado pelo app.", "warn");
    }
    return false;
  }

  previewSeed = parsedState.seed;
  palette = [...parsedState.palette];
  backgroundIndex = parsedState.backgroundIndex;
  sunburstVariant = parsedState.sunburstVariant;
  previewMode = parsedState.previewMode;
  avoidColorRepetition = parsedState.avoidColorRepetition;
  saveState();
  updatePreviewModeUI();
  refresh();
  updateShareStateField();

  if (!silent) {
    setStatus("Estado restaurado a partir da seed.");
  }

  return true;
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function rotateColors(colors, offset) {
  if (!colors.length) {
    return [];
  }

  const normalizedOffset = offset % colors.length;
  return [...colors.slice(normalizedOffset), ...colors.slice(0, normalizedOffset)];
}

function pickColorSeries(colors, random, count = 6, { avoidRepetition = false, excludeColor = null } = {}) {
  let pool = colors.length ? [...colors] : [...defaultPalette];

  if (excludeColor) {
    pool = pool.filter((color) => color !== excludeColor);
  }

  if (!pool.length) {
    pool = colors.length ? [...colors] : [...defaultPalette];
  }

  const shuffled = [...pool].sort(() => random() - 0.5);

  if (avoidRepetition) {
    const unique = [];
    const seen = new Set();

    shuffled.forEach((color) => {
      if (!seen.has(color)) {
        seen.add(color);
        unique.push(color);
      }
    });

    while (unique.length < count) {
      unique.push(pool[unique.length % pool.length]);
    }

    return unique.slice(0, count);
  }

  while (shuffled.length < count) {
    shuffled.push(pool[shuffled.length % pool.length]);
  }

  return shuffled.slice(0, count);
}

function getPaletteKey(colors = palette) {
  return `${sunburstVariant}|${avoidColorRepetition ? 1 : 0}|${colors.join("|")}`;
}

const sunburstTileScale = 300 / 250;
const sixColorScale = 300 / 290;

const squareVariants = {
  5: {
    mosaicLayers: [
      { className: "tile-ring tile-ring-outermost", colorIndex: 0 },
      { className: "tile-ring tile-ring-outer", colorIndex: 1 },
      { className: "tile-ring tile-ring-middle", colorIndex: 2 },
      { className: "tile-core", colorIndex: 3 },
    ],
    viewBox: "0 0 300 300",
    cx: 150,
    cy: 150,
    squareSize: 300,
    petalRings: [
      { inner: 24 * sunburstTileScale, outer: 55 * sunburstTileScale, width: 12 * sunburstTileScale },
      { inner: 45 * sunburstTileScale, outer: 84 * sunburstTileScale, width: 15 * sunburstTileScale },
      { inner: 67 * sunburstTileScale, outer: 111 * sunburstTileScale, width: 17 * sunburstTileScale },
    ],
    mapColors(series, backgroundColor) {
      return {
        border: backgroundColor,
        center: series[3],
        petals: [
          { color: series[2], ...this.petalRings[0] },
          { color: series[1], ...this.petalRings[1] },
          { color: series[0], ...this.petalRings[2] },
        ],
      };
    },
  },
  6: {
    mosaicLayers: [
      { className: "tile-ring tile-ring-outermost", colorIndex: 0 },
      { className: "tile-ring tile-ring-outer", colorIndex: 1 },
      { className: "tile-ring tile-ring-middle", colorIndex: 2 },
      { className: "tile-ring tile-ring-inner", colorIndex: 3 },
      { className: "tile-core", colorIndex: 4 },
    ],
    viewBox: "0 0 300 300",
    cx: 150,
    cy: 150,
    squareSize: 300,
    petalRings: [
      { inner: 24 * sixColorScale, outer: 55 * sixColorScale, width: 12 * sixColorScale },
      { inner: 45 * sixColorScale, outer: 84 * sixColorScale, width: 17 * sixColorScale },
      { inner: 67 * sixColorScale, outer: 111 * sixColorScale, width: 17 * sixColorScale },
      { inner: 82 * sixColorScale, outer: 130 * sixColorScale, width: 18 * sixColorScale },
    ],
    mapColors(series, backgroundColor) {
      return {
        border: backgroundColor,
        center: series[4],
        petals: [
          { color: series[3], ...this.petalRings[0] },
          { color: series[2], ...this.petalRings[1] },
          { color: series[1], ...this.petalRings[2] },
          { color: series[0], ...this.petalRings[3] },
        ],
      };
    },
  },
};

function createSvgElement(name, attributes = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  Object.entries(attributes).forEach(([key, value]) => {
    node.setAttribute(key, value);
  });
  return node;
}

function createPetalPath(cx, cy, angle, rInner, rOuter, width) {
  const axisAngle = angle - Math.PI / 2;
  const ux = Math.cos(axisAngle);
  const uy = Math.sin(axisAngle);
  const px = -uy;
  const py = ux;

  const innerTipX = cx + ux * rInner;
  const innerTipY = cy + uy * rInner;
  const outerTipX = cx + ux * rOuter;
  const outerTipY = cy + uy * rOuter;
  const midRadius = (rInner + rOuter) / 2;
  const midX = cx + ux * midRadius;
  const midY = cy + uy * midRadius;

  return `
    M ${innerTipX} ${innerTipY}
    C ${cx + ux * (rInner + width * 0.35) + px * width * 1.05}
      ${cy + uy * (rInner + width * 0.35) + py * width * 1.05},
      ${midX + px * width * 1.2}
      ${midY + py * width * 1.2},
      ${outerTipX} ${outerTipY}
    C ${midX - px * width * 1.2}
      ${midY - py * width * 1.2},
      ${cx + ux * (rInner + width * 0.35) - px * width * 1.05}
      ${cy + uy * (rInner + width * 0.35) - py * width * 1.05},
      ${innerTipX} ${innerTipY}
    Z
  `;
}

function appendPetalRing(svg, cx, cy, count, rInner, rOuter, width, color, rotation = 0) {
  for (let index = 0; index < count; index += 1) {
    const angle = rotation + index * ((2 * Math.PI) / count);
    svg.appendChild(
      createSvgElement("path", {
        d: createPetalPath(cx, cy, angle, rInner, rOuter, width),
        fill: color,
        class: "sunburst-stitch",
      }),
    );
  }
}

function createSunburstSvg(series, variant, backgroundColor) {
  const layout = squareVariants[variant];
  const colors = layout.mapColors(series, backgroundColor);

  const svg = createSvgElement("svg", {
    class: "sunburst-svg",
    viewBox: layout.viewBox,
    preserveAspectRatio: "xMidYMid slice",
    role: "img",
    "aria-hidden": "true",
  });

  const { cx, cy, squareSize } = layout;
  const motifScale = squareSize / 250;

  svg.appendChild(
    createSvgElement("rect", {
      x: cx - squareSize / 2,
      y: cy - squareSize / 2,
      width: squareSize,
      height: squareSize,
      rx: 0,
      ry: 0,
      fill: colors.border,
      class: "sunburst-stitch",
    }),
  );

  svg.appendChild(
    createSvgElement("circle", {
      cx,
      cy,
      r: 27 * motifScale,
      fill: colors.center,
      class: "sunburst-stitch",
    }),
  );

  colors.petals.forEach((ring, index) => {
    appendPetalRing(svg, cx, cy, 16, ring.inner, ring.outer, ring.width, ring.color, index % 2 ? Math.PI / 16 : 0);
  });

  svg.appendChild(
    createSvgElement("circle", {
      cx,
      cy,
      r: 6 * motifScale,
      fill: "#3a2508",
    }),
  );

  return svg;
}

function createPreviewPlan(colors, seed) {
  const visualPalette = colors.length ? colors : [...defaultPalette];
  const backgroundColor = getBackgroundColor();
  const random = createSeededRandom(
    hashString(`${visualPalette.join("|")}|${avoidColorRepetition}|${seed}`),
  );
  const tileCount = 100;
  const tiles = [];

  for (let index = 0; index < tileCount; index += 1) {
    const series = pickColorSeries(rotateColors(visualPalette, index % visualPalette.length), random, 6, {
      avoidRepetition: avoidColorRepetition,
      excludeColor: backgroundColor,
    });
    const shuffledSeries = rotateColors(series, Math.floor(random() * series.length));
    tiles.push(shuffledSeries);
  }

  const signature = tiles.map((series) => series.join(",")).join("|");
  return { tiles, signature };
}

function normalizeTileSeries(series, backgroundColor) {
  const normalizedSeries = [...series];

  if (normalizedSeries[0] === backgroundColor) {
    const fallbackIndex = normalizedSeries.findIndex((color, index) => index > 0 && color !== backgroundColor);
    normalizedSeries[0] = fallbackIndex === -1 ? normalizedSeries[4] : normalizedSeries[fallbackIndex];
  }

  return normalizedSeries;
}

function createMosaicTile(series, variant) {
  const tile = document.createElement("article");
  tile.className = "preview-tile";
  tile.dataset.variant = String(variant);

  squareVariants[variant].mosaicLayers.forEach((layer) => {
    const ring = document.createElement("div");
    ring.className = layer.className;
    ring.style.background = series[layer.colorIndex];
    tile.appendChild(ring);
  });

  return tile;
}

function updatePreviewModeUI() {
  const modeCopy =
    previewMode === "sunburst"
      ? {
          kicker: "Sunburst",
          title: "Squares aleatórios",
          note: `Diagramas de ${sunburstVariant} cores inspirados em pétalas reais.`,
          button: "Modo: Sunburst",
        }
      : {
          kicker: "Mosaico",
          title: "Squares aleatórios",
          note: `Anéis concêntricos com ${sunburstVariant} cores por square.`,
          button: "Modo: Mosaico",
        };

  previewModeKicker.textContent = modeCopy.kicker;
  previewModeTitle.textContent = modeCopy.title;
  previewModeNote.textContent = modeCopy.note;
  previewModeButton.textContent = modeCopy.button;
  previewModeButton.setAttribute("aria-pressed", previewMode === "sunburst" ? "true" : "false");
  sunburstVariantButton.textContent = `${sunburstVariant} cores`;
  sunburstVariantButton.setAttribute("aria-pressed", sunburstVariant === 6 ? "true" : "false");
  avoidRepetitionButton.textContent = avoidColorRepetition ? "Sem repetir cores" : "Repetição livre";
  avoidRepetitionButton.setAttribute("aria-pressed", avoidColorRepetition ? "true" : "false");
}

function normalizeHex(value) {
  const trimmed = value.trim().replace(/^#/, "").toUpperCase();
  if (/^[0-9A-F]{3}$/.test(trimmed)) {
    return `#${trimmed
      .split("")
      .map((character) => character + character)
      .join("")}`;
  }

  if (/^[0-9A-F]{6}$/.test(trimmed)) {
    return `#${trimmed}`;
  }

  return null;
}

function loadSavedState() {
  try {
    const rawState = window.localStorage.getItem(storageKey);
    if (!rawState) {
      return;
    }

    const parsedState = JSON.parse(rawState);

    if (Array.isArray(parsedState.palette)) {
      const restoredPalette = parsedState.palette
        .map((hex) => normalizeHex(String(hex)))
        .filter(Boolean);

      if (restoredPalette.length >= 3) {
        palette = restoredPalette;
      }
    }

    if (parsedState.mode === "sunburst" || parsedState.mode === "mosaic") {
      previewMode = parsedState.mode;
    }

    if (Number.isInteger(parsedState.backgroundIndex)) {
      backgroundIndex = parsedState.backgroundIndex;
    }

    if (parsedState.sunburstVariant === 5 || parsedState.sunburstVariant === 6) {
      sunburstVariant = parsedState.sunburstVariant;
    }

    if (typeof parsedState.avoidColorRepetition === "boolean") {
      avoidColorRepetition = parsedState.avoidColorRepetition;
    }
  } catch {
    window.localStorage.removeItem(storageKey);
  }

  backgroundIndex = Math.min(Math.max(backgroundIndex, 0), Math.max(palette.length - 1, 0));
}

function saveState() {
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ palette, mode: previewMode, backgroundIndex, sunburstVariant, avoidColorRepetition }),
    );
  } catch {
    setStatus("Não foi possível salvar a paleta neste navegador.", "warn");
  }
}

function getBackgroundColor() {
  return palette[backgroundIndex] ?? palette[palette.length - 1] ?? defaultPalette[0];
}

function setBackgroundIndex(nextIndex) {
  if (!palette.length) {
    backgroundIndex = 0;
    return;
  }

  backgroundIndex = Math.min(Math.max(nextIndex, 0), palette.length - 1);
  saveState();
  renderPreview();
  renderPaletteSummary();
  renderSwatchGrid();
}

function readableTextColor(hex) {
  const match = normalizeHex(hex);
  if (!match) {
    return "#ffffff";
  }

  const red = Number.parseInt(match.slice(1, 3), 16);
  const green = Number.parseInt(match.slice(3, 5), 16);
  const blue = Number.parseInt(match.slice(5, 7), 16);
  const luminance = (red * 299 + green * 587 + blue * 114) / 1000;
  return luminance > 150 ? "#16161d" : "#ffffff";
}

function setStatus(message, tone = "good") {
  statusMessage.textContent = message;
  statusMessage.classList.remove("status-good", "status-warn");
  statusMessage.classList.add(tone === "warn" ? "status-warn" : "status-good");
}

function renderPreview() {
  previewKnot.innerHTML = "";

  const visualPalette = palette.length ? palette : [...defaultPalette];
  const { tiles, signature } = createPreviewPlan(visualPalette, previewSeed);
  const paletteKey = getPaletteKey(visualPalette);
  const history = combinationHistory.get(paletteKey) ?? new Set();
  history.add(signature);
  combinationHistory.set(paletteKey, history);

  const mosaic = document.createElement("div");
  mosaic.className = "preview-mosaic";
  mosaic.dataset.mode = previewMode;

  for (let index = 0; index < tiles.length; index += 1) {
    const backgroundColor = getBackgroundColor();
    const shuffledSeries = normalizeTileSeries(tiles[index], backgroundColor);

    if (previewMode === "sunburst") {
      const tile = document.createElement("article");
      tile.className = "preview-tile preview-tile--sunburst";
      tile.style.setProperty("--tile-background", backgroundColor);
      tile.appendChild(createSunburstSvg(shuffledSeries, sunburstVariant, backgroundColor));
      mosaic.appendChild(tile);
      continue;
    }

    const mosaicTile = createMosaicTile(shuffledSeries, sunburstVariant);
    mosaicTile.style.setProperty("--tile-background", backgroundColor);
    mosaic.appendChild(mosaicTile);
  }

  previewKnot.appendChild(mosaic);
}

function renderPaletteSummary() {
  paletteSummary.innerHTML = "";
  palette.forEach((hex, index) => {
    const pill = document.createElement("span");
    pill.className = index === backgroundIndex ? "summary-pill summary-pill--background" : "summary-pill";
    pill.innerHTML = `<span class="summary-dot" style="background:${hex}"></span>${index + 1} · ${hex}`;
    paletteSummary.appendChild(pill);
  });
}

function renderSwatchGrid() {
  const combined = [
    { label: "Central", color: palette[0] ?? defaultPalette[0] },
    { label: "Contraste", color: palette[1] ?? defaultPalette[1] },
    { label: "Profundidade", color: palette[2] ?? defaultPalette[2] },
    { label: "Acabamento", color: palette[3] ?? defaultPalette[3] },
  ];

  swatchGrid.innerHTML = "";

  combined.forEach((entry) => {
    const card = document.createElement("div");
    card.className = "mini-card";
    card.innerHTML = `
      <div>
        <div class="label">${entry.label}</div>
        <strong>${entry.color}</strong>
      </div>
      <div class="mini-chip" style="background:${entry.color}; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.18);"></div>
    `;
    swatchGrid.appendChild(card);
  });
}

function syncFromInputs() {
  const inputs = controlsList.querySelectorAll(".hex-field input[data-index]");
  const nextPalette = [];
  let hasInvalid = false;

  inputs.forEach((input) => {
    const normalized = normalizeHex(input.value);
    if (normalized) {
      nextPalette.push(normalized);
      input.classList.remove("invalid");
      const chip = input.closest(".color-row")?.querySelector(".swatch-chip");
      if (chip) {
        chip.style.background = normalized;
      }
    } else {
      hasInvalid = true;
      input.classList.add("invalid");
    }
  });

  if (nextPalette.length) {
    palette = nextPalette;
  }

  backgroundIndex = Math.min(backgroundIndex, palette.length - 1);

  saveState();

  if (hasInvalid) {
    setStatus("Há um hex inválido na lista.", "warn");
  } else {
    setStatus("Paleta atualizada em tempo real.");
  }

  renderPreview();
  renderPaletteSummary();
  renderSwatchGrid();
}

function wireRowInteractions(row, index) {
  const input = row.querySelector(".hex-field input");
  const chip = row.querySelector(".swatch-chip");
  const backgroundCheckbox = row.querySelector(".background-checkbox");
  const moveUp = row.querySelector(".move-up");
  const moveDown = row.querySelector(".move-down");
  const remove = row.querySelector(".remove");

  input.dataset.index = String(index);
  input.value = palette[index];
  chip.style.background = palette[index];
  chip.style.color = readableTextColor(palette[index]);
  backgroundCheckbox.checked = index === backgroundIndex;

  input.addEventListener("input", () => {
    const normalized = normalizeHex(input.value);
    if (normalized) {
      input.classList.remove("invalid");
      chip.style.background = normalized;
      palette[index] = normalized;
      saveState();
      renderPreview();
      renderPaletteSummary();
      renderSwatchGrid();
      setStatus("Paleta atualizada em tempo real.");
    } else {
      input.classList.add("invalid");
      setStatus("Digite um hex válido para continuar.", "warn");
    }
  });

  backgroundCheckbox.addEventListener("change", () => {
    if (!backgroundCheckbox.checked && index === backgroundIndex) {
      backgroundCheckbox.checked = true;
      return;
    }

    if (backgroundCheckbox.checked) {
      setBackgroundIndex(index);
      renderControls();
      setStatus("Cor do fundo atualizada.");
    }
  });

  chip.addEventListener("click", () => {
    const picker = document.createElement("input");
    picker.type = "color";
    picker.value = normalizeHex(input.value) ?? palette[index];
    picker.style.position = "fixed";
    picker.style.left = "-9999px";
    document.body.appendChild(picker);
    picker.addEventListener("input", () => {
      input.value = picker.value.toUpperCase();
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    picker.click();
    window.setTimeout(() => picker.remove(), 0);
  });

  moveUp.addEventListener("click", () => moveColor(index, index - 1));
  moveDown.addEventListener("click", () => moveColor(index, index + 1));
  remove.addEventListener("click", () => removeColor(index));
}

function renderControls() {
  controlsList.innerHTML = "";
  palette.forEach((_, index) => {
    const fragment = colorRowTemplate.content.cloneNode(true);
    const row = fragment.querySelector(".color-row");
    wireRowInteractions(row, index);
    controlsList.appendChild(fragment);
  });
}

function refresh() {
  renderControls();
  renderPreview();
  renderPaletteSummary();
  renderSwatchGrid();
  updateShareStateField();
}

function moveColor(fromIndex, toIndex) {
  if (toIndex < 0 || toIndex >= palette.length || fromIndex === toIndex) {
    return;
  }

  const nextPalette = [...palette];
  const [moved] = nextPalette.splice(fromIndex, 1);
  nextPalette.splice(toIndex, 0, moved);
  palette = nextPalette;
  if (backgroundIndex === fromIndex) {
    backgroundIndex = toIndex;
  } else if (fromIndex < backgroundIndex && toIndex >= backgroundIndex) {
    backgroundIndex -= 1;
  } else if (fromIndex > backgroundIndex && toIndex <= backgroundIndex) {
    backgroundIndex += 1;
  }
  saveState();
  refresh();
  setStatus("Cores reorganizadas.");
}

function removeColor(index) {
  if (palette.length <= 3) {
    setStatus("Mantenha pelo menos três cores na paleta.", "warn");
    return;
  }

  if (index === backgroundIndex) {
    backgroundIndex = Math.max(0, Math.min(index, palette.length - 2));
  } else if (index < backgroundIndex) {
    backgroundIndex -= 1;
  }

  palette = palette.filter((_, currentIndex) => currentIndex !== index);
  backgroundIndex = Math.min(backgroundIndex, palette.length - 1);
  saveState();
  refresh();
  setStatus("Cor removida da composição.");
}

function addColor(hex = "#E7B7A6") {
  const normalized = normalizeHex(hex) ?? "#E7B7A6";
  palette = [...palette, normalized];
  saveState();
  refresh();
  setStatus("Nova cor adicionada.");
}

function rerollPreview() {
  const visualPalette = palette.length ? palette : [...defaultPalette];
  const paletteKey = getPaletteKey(visualPalette);
  const history = combinationHistory.get(paletteKey) ?? new Set();
  const maxAttempts = 40;
  let nextSeed = previewSeed;
  let nextPlan = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    nextSeed = Math.floor(Math.random() * 4294967295);
    nextPlan = createPreviewPlan(visualPalette, nextSeed);
    if (!history.has(nextPlan.signature)) {
      break;
    }
    nextPlan = null;
  }

  if (!nextPlan) {
    setStatus("Não encontrei uma combinação nova para essa paleta.", "warn");
    return;
  }

  previewSeed = nextSeed;
  renderPreview();
  updateShareStateField();
  setStatus("Nova combinação gerada.");
}

function toggleAvoidColorRepetition() {
  avoidColorRepetition = !avoidColorRepetition;
  saveState();
  updatePreviewModeUI();
  renderPreview();
  updateShareStateField();
  setStatus(avoidColorRepetition ? "Repetição de cores desativada nos squares." : "Repetição de cores permitida.");
}

function toggleSunburstVariant() {
  sunburstVariant = sunburstVariant === 5 ? 6 : 5;
  saveState();
  updatePreviewModeUI();
  renderPreview();
  setStatus(`Squares em modo ${sunburstVariant} cores.`);
}

function togglePreviewMode() {
  previewMode = previewMode === "mosaic" ? "sunburst" : "mosaic";
  saveState();
  updatePreviewModeUI();
  renderPreview();
  setStatus(previewMode === "sunburst" ? "Modo sunburst ativado." : "Modo mosaico ativado.");
}

async function copyShareState() {
  const text = buildShareState();
  updateShareStateField();

  try {
    await navigator.clipboard.writeText(text);
    setStatus("Estado copiado para a área de transferência.");
  } catch {
    shareStateInput.focus();
    shareStateInput.select();
    setStatus("Não foi possível copiar automaticamente.", "warn");
  }
}

async function copyPalette() {
  const text = palette.join(" \n");
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Hex copiados para a área de transferência.");
  } catch {
    setStatus("Não foi possível copiar automaticamente.", "warn");
  }
}

addColorButton.addEventListener("click", () => addColor());
randomizeButton.addEventListener("click", rerollPreview);
previewModeButton.addEventListener("click", togglePreviewMode);
sunburstVariantButton.addEventListener("click", toggleSunburstVariant);
avoidRepetitionButton.addEventListener("click", toggleAvoidColorRepetition);
copyPaletteButton.addEventListener("click", copyPalette);
applyShareStateButton.addEventListener("click", () => applyShareState(shareStateInput.value));
copyShareStateButton.addEventListener("click", copyShareState);
shareStateInput.addEventListener("change", () => {
  if (!isUpdatingShareStateField) {
    applyShareState(shareStateInput.value);
  }
});
shareStateInput.addEventListener("paste", () => {
  window.setTimeout(() => {
    if (!isUpdatingShareStateField) {
      applyShareState(shareStateInput.value);
    }
  }, 0);
});

loadSavedState();
updatePreviewModeUI();
refresh();
saveState();
