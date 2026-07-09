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
let previewMode = "sunburst";
let sunburstVariant = 5;
let avoidColorRepetition = true;
let backgroundIndex = 0;
const combinationHistory = new Map();
let isUpdatingShareStateField = false;
let draggedRowIndex = null;

function clearDragOverStates() {
  controlsList.querySelectorAll(".color-row--drag-over").forEach((element) => {
    element.classList.remove("color-row--drag-over");
  });
}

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

const sixColorScale = 300 / 340;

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
    centerRadius: 34,
    coreRadius: 9,
    ringTemplates: [
      { inner: 29, outer: 60, width: 15, offset: 11.25, colorIndex: 2 },
      { inner: 60, outer: 91, width: 17, offset: 0, colorIndex: 1 },
      { inner: 84, outer: 116, width: 19, offset: 11.25, colorIndex: 0 },
    ],
    mapColors(series, backgroundColor) {
      return {
        border: backgroundColor,
        center: series[3],
        core: darkenHex(series[3], 0.35),
        squareSize: this.squareSize,
        centerRadius: this.centerRadius,
        coreRadius: this.coreRadius,
        rings: this.ringTemplates.map((template) => ({
          ...template,
          color: series[template.colorIndex],
        })),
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
    centerRadius: 39 * sixColorScale,
    coreRadius: 10 * sixColorScale,
    ringTemplates: [
      { inner: 29 * sixColorScale, outer: 60 * sixColorScale, width: 16 * sixColorScale, offset: 11.25, colorIndex: 3 },
      { inner: 60 * sixColorScale, outer: 91 * sixColorScale, width: 18 * sixColorScale, offset: 0, colorIndex: 2 },
      { inner: 84 * sixColorScale, outer: 116 * sixColorScale, width: 19 * sixColorScale, offset: 11.25, colorIndex: 1 },
      {
        shape: "roundedSquare20",
        length: 40 * sixColorScale,
        width: 28 * sixColorScale,
        colorIndex: 0,
      },
    ],
    mapColors(series, backgroundColor) {
      return {
        border: backgroundColor,
        center: series[4],
        core: darkenHex(series[4], 0.35),
        squareSize: this.squareSize,
        centerRadius: this.centerRadius,
        coreRadius: this.coreRadius,
        rings: this.ringTemplates.map((template) => ({
          ...template,
          color: series[template.colorIndex],
        })),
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

function darkenHex(hex, amount = 0.25) {
  const normalized = normalizeHex(hex);
  if (!normalized) {
    return "#3a2508";
  }

  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
  const red = clamp(Number.parseInt(normalized.slice(1, 3), 16) * (1 - amount));
  const green = clamp(Number.parseInt(normalized.slice(3, 5), 16) * (1 - amount));
  const blue = clamp(Number.parseInt(normalized.slice(5, 7), 16) * (1 - amount));

  return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function createPetalPath(inner, outer, width) {
  return `
    M 0 ${-inner}
    C ${-width * 0.95} ${-(inner + 7)}
      ${-width * 1.28} ${-(outer - 7)}
      ${-width * 0.58} ${-(outer + 4)}
    C ${-width * 0.3} ${-(outer + 15)}
      ${width * 0.3} ${-(outer + 15)}
      ${width * 0.58} ${-(outer + 4)}
    C ${width * 1.28} ${-(outer - 7)}
      ${width * 0.95} ${-(inner + 7)}
      0 ${-inner}
    Z
  `;
}

function createOuterPetalPath(length, width) {
  return `
    M 0 0
    C ${-width * 0.85} -7
      ${-width * 1.18} ${-(length * 0.62)}
      ${-width * 0.48} ${-(length * 0.92)}
    C ${-width * 0.22} ${-(length * 1.08)}
      ${width * 0.22} ${-(length * 1.08)}
      ${width * 0.48} ${-(length * 0.92)}
    C ${width * 1.18} ${-(length * 0.62)}
      ${width * 0.85} -7
      0 0
    Z
  `;
}

function appendFreePetal(parent, x, y, angle, ring) {
  const group = createSvgElement("g", {
    transform: `translate(${x} ${y}) rotate(${angle})`,
  });

  group.appendChild(
    createSvgElement("path", {
      d: createOuterPetalPath(ring.length, ring.width),
      fill: ring.color,
      class: "sunburst-petal",
    }),
  );

  group.appendChild(
    createSvgElement("path", {
      d: `
        M 0 -6
        C 2 ${-(ring.length * 0.35)}
          1 ${-(ring.length * 0.72)}
          0 ${-(ring.length * 0.98)}
      `,
      class: "sunburst-texture",
    }),
  );

  group.appendChild(
    createSvgElement("path", {
      d: `
        M ${-ring.width * 0.34} -8
        C ${-ring.width * 0.38} ${-(ring.length * 0.38)}
          ${-ring.width * 0.13} ${-(ring.length * 0.76)}
          ${-ring.width * 0.04} ${-(ring.length * 0.96)}
      `,
      class: "sunburst-texture",
    }),
  );

  group.appendChild(
    createSvgElement("path", {
      d: `
        M ${ring.width * 0.34} -8
        C ${ring.width * 0.38} ${-(ring.length * 0.38)}
          ${ring.width * 0.13} ${-(ring.length * 0.76)}
          ${ring.width * 0.04} ${-(ring.length * 0.96)}
      `,
      class: "sunburst-texture",
    }),
  );

  parent.appendChild(group);
}

const roundedSquare20Inset = 0.90;

const roundedSquare20Slots = [
  [-45, -100, -12],
  [0, -100, 0],
  [45, -100, 12],
  [82, -85, 10],
  [85, -82, 80],
  [100, -45, 78],
  [100, 0, 90],
  [100, 45, 102],
  [82, 85, 170],
  [85, 82, 100],
  [45, 100, 168],
  [0, 100, 180],
  [-45, 100, 192],
  [-82, 85, -170],
  [-85, 82, -100],
  [-100, 45, 258],
  [-100, 0, 270],
  [-100, -45, 282],
  [-82, -85, -10],
  [-85, -82, -80],
];

function getRoundedSquare20Layout(ring) {
  const adjustedRing = {
    color: ring.color,
    length: ring.length * roundedSquare20Inset,
    width: ring.width * roundedSquare20Inset,
  };
  const midDist = adjustedRing.length * 0.5;

  const petals = roundedSquare20Slots.map(([x, y, angle]) => {
    const anchorX = x * roundedSquare20Inset;
    const anchorY = y * roundedSquare20Inset;
    const radians = (angle * Math.PI) / 180;

    return {
      anchorX,
      anchorY,
      angle,
      midX: anchorX + midDist * Math.sin(radians),
      midY: anchorY - midDist * Math.cos(radians),
    };
  });

  return {
    adjustedRing,
    whiteCircleRadius: Math.max(...petals.map((petal) => Math.hypot(petal.midX, petal.midY))),
    petals,
  };
}

function appendRoundedSquare20WhiteCircle(parent, ring) {
  const { whiteCircleRadius } = getRoundedSquare20Layout(ring);

  parent.appendChild(
    createSvgElement("circle", {
      cx: 0,
      cy: 0,
      r: whiteCircleRadius - 4,
      fill: "#fff",
    }),
  );
}

function appendRoundedSquare20Ring(parent, ring) {
  const { adjustedRing, petals } = getRoundedSquare20Layout(ring);

  petals.forEach(({ anchorX, anchorY, angle }) => {
    appendFreePetal(parent, anchorX, anchorY, angle, adjustedRing);
  });
}

function appendPetal(parent, angle, ring) {
  const group = createSvgElement("g", {
    transform: `rotate(${angle})`,
  });

  group.appendChild(
    createSvgElement("path", {
      d: createPetalPath(ring.inner, ring.outer, ring.width),
      fill: ring.color,
      class: "sunburst-petal",
    }),
  );

  const mid = (ring.inner + ring.outer) / 2;
  const textureLines = [
    `M 0 ${-(ring.inner + 6)} C 2 ${-mid} 1 ${-(ring.outer + 5)} 0 ${-(ring.outer + 11)}`,
    `M ${-ring.width * 0.38} ${-(ring.inner + 9)} C ${-ring.width * 0.45} ${-mid} ${-ring.width * 0.18} ${-(ring.outer + 4)} ${-ring.width * 0.08} ${-(ring.outer + 10)}`,
    `M ${ring.width * 0.38} ${-(ring.inner + 9)} C ${ring.width * 0.45} ${-mid} ${ring.width * 0.18} ${-(ring.outer + 4)} ${ring.width * 0.08} ${-(ring.outer + 10)}`,
  ];

  textureLines.forEach((pathData) => {
    group.appendChild(
      createSvgElement("path", {
        d: pathData,
        class: "sunburst-texture",
      }),
    );
  });

  parent.appendChild(group);
}

function appendPetalRing(parent, ring) {
  if (ring.shape === "roundedSquare20") {
    appendRoundedSquare20Ring(parent, ring);
    return;
  }

  const petals = 16;
  const step = 360 / petals;
  const offset = ring.offset ?? 0;

  for (let index = 0; index < petals; index += 1) {
    appendPetal(parent, index * step + offset, ring);
  }
}

function appendSunburstCenter(parent, config) {
  const radius = config.centerRadius;

  parent.appendChild(
    createSvgElement("circle", {
      cx: 0,
      cy: 0,
      r: radius,
      fill: config.centerColor,
      stroke: "rgba(0, 0, 0, 0.35)",
      "stroke-width": 1.4,
    }),
  );

  for (let index = 0; index < 16; index += 1) {
    const angle = index * 22.5;

    parent.appendChild(
      createSvgElement("path", {
        d: `M 0 -5 C 2 ${-radius * 0.38} 1 ${-radius * 0.68} 0 ${-(radius - 4)}`,
        transform: `rotate(${angle})`,
        fill: "none",
        stroke: "rgba(0, 0, 0, 0.28)",
        "stroke-width": 1.2,
        "stroke-linecap": "round",
      }),
    );

    parent.appendChild(
      createSvgElement("circle", {
        cx: Math.sin((angle * Math.PI) / 180) * radius * 0.72,
        cy: -Math.cos((angle * Math.PI) / 180) * radius * 0.72,
        r: 2.1,
        fill: config.centerColor,
        stroke: "rgba(0, 0, 0, 0.35)",
        "stroke-width": 0.6,
      }),
    );
  }

  parent.appendChild(
    createSvgElement("circle", {
      cx: 0,
      cy: 0,
      r: config.coreRadius,
      fill: config.coreColor,
    }),
  );
}

function appendSquareBase(parent, size, fill) {
  parent.appendChild(
    createSvgElement("rect", {
      x: -size / 2,
      y: -size / 2,
      width: size,
      height: size,
      rx: 22,
      ry: 22,
      fill,
      stroke: "rgba(0, 0, 0, 0.45)",
      "stroke-width": 4,
    }),
  );
}

function appendSquareDetails(parent, size) {
  const half = size / 2;
  const holes = [
    [-half + 28, -half + 28, -45],
    [half - 28, -half + 28, 45],
    [half - 28, half - 28, 135],
    [-half + 28, half - 28, -135],
  ];

  holes.forEach(([x, y, rotation]) => {
    parent.appendChild(
      createSvgElement("path", {
        d: `
          M 0 -24
          C 4 -18 8 -11 10 -4
          C 5 -6 -5 -6 -10 -4
          C -8 -11 -4 -18 0 -24
          Z
        `,
        transform: `translate(${x} ${y}) rotate(${rotation + 180})`,
        fill: "#fff",
        stroke: "rgba(0, 0, 0, 0.45)",
        "stroke-width": 1.6,
      }),
    );
  });

  for (let x = -half + 34; x <= half - 34; x += 13) {
    parent.appendChild(
      createSvgElement("path", {
        d: `M ${x - 5} ${-half + 18} C ${x} ${-half + 6} ${x + 8} ${-half + 9} ${x + 10} ${-half + 22}`,
        class: "sunburst-border-stitch",
      }),
    );

    parent.appendChild(
      createSvgElement("path", {
        d: `M ${x - 5} ${half - 18} C ${x} ${half - 6} ${x + 8} ${half - 9} ${x + 10} ${half - 22}`,
        class: "sunburst-border-stitch",
      }),
    );
  }

  for (let y = -half + 34; y <= half - 34; y += 13) {
    parent.appendChild(
      createSvgElement("path", {
        d: `M ${-half + 18} ${y - 5} C ${-half + 6} ${y} ${-half + 9} ${y + 8} ${-half + 22} ${y + 10}`,
        class: "sunburst-border-stitch",
      }),
    );

    parent.appendChild(
      createSvgElement("path", {
        d: `M ${half - 18} ${y - 5} C ${half - 6} ${y} ${half - 9} ${y + 8} ${half - 22} ${y + 10}`,
        class: "sunburst-border-stitch",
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

  const group = createSvgElement("g", {
    transform: `translate(${layout.cx} ${layout.cy})`,
  });

  appendSquareBase(group, colors.squareSize, colors.border);

  const outerSquareRing = colors.rings.find((ring) => ring.shape === "roundedSquare20");
  if (outerSquareRing) {
    appendRoundedSquare20WhiteCircle(group, outerSquareRing);
  }

  [...colors.rings].reverse().forEach((ring) => appendPetalRing(group, ring));
  appendSunburstCenter(group, {
    centerRadius: colors.centerRadius,
    coreRadius: colors.coreRadius,
    centerColor: colors.center,
    coreColor: colors.core,
  });
  appendSquareDetails(group, colors.squareSize);

  svg.appendChild(group);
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
}

function wireRowInteractions(row, index) {
  const input = row.querySelector(".hex-field input");
  const chip = row.querySelector(".swatch-chip");
  const backgroundCheckbox = row.querySelector(".background-checkbox");
  const grip = row.querySelector(".color-row__grip");
  const remove = row.querySelector(".remove");

  row.dataset.index = String(index);
  input.dataset.index = String(index);
  input.value = palette[index];
  chip.style.background = palette[index];
  chip.style.color = readableTextColor(palette[index]);
  backgroundCheckbox.checked = index === backgroundIndex;
  row.classList.toggle("color-row--background", index === backgroundIndex);

  input.addEventListener("input", () => {
    const normalized = normalizeHex(input.value);
    if (normalized) {
      input.classList.remove("invalid");
      chip.style.background = normalized;
      palette[index] = normalized;
      saveState();
      renderPreview();
      renderPaletteSummary();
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

  grip.addEventListener("dragstart", (event) => {
    draggedRowIndex = index;
    row.classList.add("color-row--dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
    event.dataTransfer.setDragImage(row, row.offsetWidth / 2, 24);
  });

  grip.addEventListener("dragend", () => {
    draggedRowIndex = null;
    row.classList.remove("color-row--dragging");
    clearDragOverStates();
  });

  row.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (index !== draggedRowIndex) {
      row.classList.add("color-row--drag-over");
    }
  });

  row.addEventListener("dragleave", (event) => {
    if (!row.contains(event.relatedTarget)) {
      row.classList.remove("color-row--drag-over");
    }
  });

  row.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    row.classList.remove("color-row--drag-over");
    const fromIndex =
      draggedRowIndex ?? Number.parseInt(event.dataTransfer.getData("text/plain"), 10);
    if (Number.isInteger(fromIndex) && fromIndex !== index) {
      moveColor(fromIndex, index);
    }
  });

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
