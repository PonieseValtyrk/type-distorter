import { store } from '../state/store.js';
import { groups, requestDraw } from '../render/renderer.js';

export function loadFont(url) {
  store.appState.fontName = "Loading...";
  window.dispatchEvent(new CustomEvent('font-loading'));

  fetch(url)
    .then(response => response.arrayBuffer())
    .then(buffer => {
      try {
        const font = opentype.parse(buffer);
        store.appState.fontObject = font;
        store.appState.fontName = "Roboto (Default)";

        // If it's a variable font, clear the target font of the active lens
        const isVariable = font.tables && font.tables.fvar && font.tables.fvar.axes && font.tables.fvar.axes.length > 0;
        if (isVariable && store.activeLens && store.activeLens.params) {
          store.activeLens.params.targetFontObject = null;
          store.activeLens.params.targetFontName = 'None';
        }

        window.dispatchEvent(new CustomEvent('font-loaded'));
        updateTextAsPath();
      } catch (err) {
        console.error("Error parsing font:", err);
        store.appState.fontName = "System Default";
      }
    })
    .catch(err => {
      console.error("Error loading font:", err);
      store.appState.fontName = "System Default";
    });
}

export function handleFontFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (ev) {
    try {
      const font = opentype.parse(ev.target.result);
      store.appState.fontObject = font;
      store.appState.fontName = file.name;

      // If it's a variable font, clear the target font of the active lens
      const isVariable = font.tables && font.tables.fvar && font.tables.fvar.axes && font.tables.fvar.axes.length > 0;
      if (isVariable && store.activeLens && store.activeLens.params) {
        store.activeLens.params.targetFontObject = null;
        store.activeLens.params.targetFontName = 'None';
      }

      window.dispatchEvent(new CustomEvent('font-loaded'));
      updateTextAsPath();
    } catch (err) {
      console.error(err);
      alert("无法解析字体文件");
    }
  };
  reader.readAsArrayBuffer(file);
}

export function handleFontFile2(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (ev) {
    try {
      const activeLens = store.activeLens;
      if (!activeLens.params) activeLens.params = {};

      activeLens.params.targetFontObject = opentype.parse(ev.target.result);
      activeLens.params.targetFontName = file.name;

      window.dispatchEvent(new CustomEvent('font-loaded'));
      updateTextAsPath();
    } catch (err) {
      console.error(err);
      alert("无法解析目标字体文件");
    }
  };
  reader.readAsArrayBuffer(file);
}

// Helper: Convert Opentype.js commands to Paper.js Path/CompoundPath
export function createPaperPathFromCommands(commands) {
  const compoundPath = new paper.CompoundPath();
  compoundPath.fillColor = 'black';
  compoundPath.strokeWidth = 0;

  function cleanupRedundantSegments(path) {
    if (!store.appState.cleanupSegments) return;


    const threshold = store.appState.cleanupThreshold || 0.01;

    if (path.segments.length > 1) {
      const initialCount = path.segments.length;
      // 1. Remove consecutive identical points (often found in sloppy font data)
      for (let i = path.segments.length - 1; i > 0; i--) {
        if (path.segments[i].point.getDistance(path.segments[i - 1].point) < threshold) {
          path.segments[i - 1].handleOut = path.segments[i].handleOut;
          path.removeSegment(i);
        }
      }

      // 2. Remove last segment if it matches start point
      if (path.segments.length > 1) {
        const first = path.firstSegment;
        const last = path.lastSegment;
        if (first.point.getDistance(last.point) < threshold) {
          first.handleIn = last.handleIn;
          last.remove();
        }
      }

      const savedCount = initialCount - path.segments.length;
      if (savedCount > 0) {
        console.log(`[Font Cleanup] Removed ${savedCount} redundant segments from path.`);
      }
    }
  }

  let currentPath = null;

  for (let i = 0; i < commands.length; i += 1) {
    const cmd = commands[i];
    switch (cmd.type) {
      case 'M': // Move To
        if (currentPath) {
          currentPath.closePath();
          cleanupRedundantSegments(currentPath);
        }
        currentPath = new paper.Path();
        currentPath.moveTo(new paper.Point(cmd.x, cmd.y));
        compoundPath.addChild(currentPath);
        break;
      case 'L': // Line To
        if (currentPath) currentPath.lineTo(new paper.Point(cmd.x, cmd.y));
        break;
      case 'C': // Cubic Bezier
        if (currentPath) {
          currentPath.cubicCurveTo(
            new paper.Point(cmd.x1, cmd.y1),
            new paper.Point(cmd.x2, cmd.y2),
            new paper.Point(cmd.x, cmd.y)
          );
        }
        break;
      case 'Q': // Quadratic Bezier
        if (currentPath) {
          currentPath.quadraticCurveTo(
            new paper.Point(cmd.x1, cmd.y1),
            new paper.Point(cmd.x, cmd.y)
          );
        }
        break;
      case 'Z': // Close
        if (currentPath) {
          currentPath.closePath();
          cleanupRedundantSegments(currentPath);
        }
        break;
    }
  }

  if (currentPath && !currentPath.closed) {
    currentPath.closePath();
    cleanupRedundantSegments(currentPath);
  } else if (currentPath && currentPath.closed) {
    // If it was already closed (via 'Z'), make sure we double-check cleanup
    cleanupRedundantSegments(currentPath);
  }

  if (compoundPath.children.length === 0) return null;
  return compoundPath;
}

export function getGlyphItem(char, font, fontSize, variation = null) {
  if (!font) return null;
  const glyph = font.charToGlyph(char);
  let targetGlyph = glyph;
  let pathFont = font;
  let pathFontSize = fontSize;

  if (variation && Object.keys(variation).length > 0 && font.variation && font.variation.process) {
    targetGlyph = font.variation.process.getTransform(glyph, variation);
    // opentype.js variable font scaling fix
    pathFontSize = (fontSize / font.unitsPerEm) * 1000;
    pathFont = null;
  }

  const opPath = targetGlyph.getPath(0, 0, pathFontSize, {}, pathFont);
  const item = createPaperPathFromCommands(opPath.commands);
  return item;
}

export function updateTextAsPath() {
  if (store.appState.isAnchorMode) return;
  const text = store.appState.textString || "";
  if (!text) return;
  const originalGroup = groups.original;
  if (!originalGroup) return;
  originalGroup.removeChildren();

  if (store.appState.fontObject) {
    try {
      const activeLens = store.activeLens;
      const fontSize = store.appState.fontSize;
      const font = store.appState.fontObject;

      // PRIORITIZE LENS-SPECIFIC TARGET FONT
      const font2 = (activeLens && activeLens.params) ? activeLens.params.targetFontObject : null;
      const targetVariation = (activeLens && activeLens.params && activeLens.params.targetVariation)
        ? activeLens.params.targetVariation : {};

      const lines = text.split("\n");
      const scale = fontSize / font.unitsPerEm;



      // --- VARIABLE FONT SETUP ---
      let isVariable = false;

      if (!font2 && font.tables && font.tables.fvar && font.tables.fvar.axes && font.tables.fvar.axes.length > 0) {
        isVariable = true;

        // Extract axis metadata
        const axes = font.tables.fvar.axes.map(axis => ({
          tag: axis.tag,
          name: axis.name?.en || axis.tag,
          min: axis.minValue,
          max: axis.maxValue,
          default: axis.defaultValue
        }));

        const axesChanged = store.appState.variableFontAxes.length !== axes.length ||
          !axes.every((axis, i) => {
            const existing = store.appState.variableFontAxes[i];
            return existing && existing.tag === axis.tag;
          });

        store.appState.variableFontAxes = axes;

        // Sync global currentVariation
        if (Object.keys(store.appState.currentVariation).length === 0 || axesChanged) {
          store.appState.currentVariation = {};
          axes.forEach(axis => {
            store.appState.currentVariation[axis.tag] = axis.default;
          });
        }

        // Initialize/Update targetVariation in lens params
        if (activeLens && activeLens.params) {
          if (!activeLens.params.targetVariation || axesChanged) {
            activeLens.params.targetVariation = activeLens.params.targetVariation || {};
            axes.forEach(axis => {
              if (activeLens.params.targetVariation[axis.tag] === undefined || axesChanged) {
                activeLens.params.targetVariation[axis.tag] = axis.max;
              }
            });
          }
        }

        if (axesChanged) {
          window.dispatchEvent(new CustomEvent('font-axes-updated'));
        }
      } else if (!font2) {
        store.appState.variableFontAxes = [];
        store.appState.currentVariation = {};
      }



      const lineHeightPx = fontSize * store.appState.lineHeight;
      let currentY = 0;

      lines.forEach((line) => {
        if (line.length === 0) {
          currentY += lineHeightPx;
          return;
        }

        const glyphs = [];
        const transformedGlyphs = [];

        for (let i = 0; i < line.length; i++) {
          const glyph = font.charToGlyph(line[i]);
          glyphs.push(glyph);


          if (isVariable && font.variation && font.variation.process) {
            // Force glyph point parsing if lazy loaded
            if (!glyph.points) {
              glyph.getBoundingBox();
            }
            const transformedGlyph = font.variation.process.getTransform(glyph, store.appState.currentVariation);
            transformedGlyphs.push(transformedGlyph);
          } else {
            transformedGlyphs.push(glyph);
          }
        }

        const glyphs2 = font2 ? line.split("").map(c => font2.charToGlyph(c)) : [];

        // --- PRE-CALCULATE TARGET VARIATION GLYPHS ---
        const targetTransformedGlyphs = [];
        if (isVariable && font.variation && font.variation.process) {
          try {
            for (let i = 0; i < glyphs.length; i++) {
              const targetGlyph = font.variation.process.getTransform(glyphs[i], targetVariation);
              targetTransformedGlyphs.push(targetGlyph);
            }
          } catch (e) {
            console.warn("Target glyph generation failed", e);
          }
        }

        // --- ACCURATE LAYOUT CALCULATION ---
        let lineWidth = 0;
        let targetLineWidth = 0;
        const charPositions = [];
        const targetCharPositions = [];

        for (let i = 0; i < line.length; i++) {
          const tGlyph = transformedGlyphs[i];
          const dGlyph = glyphs[i];

          // Main Layout
          if (i > 0) lineWidth += font.getKerningValue(glyphs[i - 1], glyphs[i]) * scale;
          charPositions.push(lineWidth);

          let adv = dGlyph.advanceWidth;
          if (isVariable && tGlyph && tGlyph.advanceWidth !== undefined) adv = tGlyph.advanceWidth;
          lineWidth += adv * scale;
          if (i < line.length - 1) lineWidth += store.appState.letterSpacing;

          // Target Layout
          if (isVariable && targetTransformedGlyphs.length > 0) {
            const targetGlyph = targetTransformedGlyphs[i];
            if (i > 0) targetLineWidth += font.getKerningValue(glyphs[i - 1], glyphs[i]) * scale;
            targetCharPositions.push(targetLineWidth);
            let tAdv = dGlyph.advanceWidth;
            if (targetGlyph && targetGlyph.advanceWidth !== undefined) tAdv = targetGlyph.advanceWidth;
            targetLineWidth += tAdv * scale;
            if (i < line.length - 1) targetLineWidth += store.appState.letterSpacing;
          } else if (font2 && glyphs2[i]) {
            const font2Scale = fontSize / font2.unitsPerEm;
            if (i > 0) targetLineWidth += font2.getKerningValue(glyphs2[i - 1], glyphs2[i]) * font2Scale;
            targetCharPositions.push(targetLineWidth);
            targetLineWidth += glyphs2[i].advanceWidth * font2Scale;
            if (i < line.length - 1) targetLineWidth += store.appState.letterSpacing;
          }
        }

        let startX = 0;
        let targetStartX = 0;
        if (store.appState.textAlign === "center") {
          startX = -lineWidth / 2;
          targetStartX = -targetLineWidth / 2;
        } else if (store.appState.textAlign === "right") {
          startX = -lineWidth;
          targetStartX = -targetLineWidth;
        }

        for (let i = 0; i < glyphs.length; i++) {
          const tGlyph = transformedGlyphs[i];
          let cursorX = startX + charPositions[i];
          let targetCursorX = (isVariable || font2) ? (targetStartX + (targetCharPositions[i] || 0)) : cursorX;

          // Fix for opentype.js variable font scaling issue:
          // Transform-generated glyphs may behave as if they are 1000 UPM.
          // We normalize the fontSize to achieve the correct scale factor (fontSize / UPM).
          let pathFontSize = fontSize;
          let pathFont = font;

          if (isVariable) {
            pathFontSize = (fontSize / font.unitsPerEm) * 1000;
            pathFont = null;
          }

          const opPath = tGlyph.getPath(cursorX, currentY, pathFontSize, {}, pathFont);
          const item = createPaperPathFromCommands(opPath.commands);

          if (item) {
            item.fillColor = "black";
            item.strokeWidth = 0;
            item.data = item.data || {};
            item.data.originalStyle = { fillColor: item.fillColor, strokeColor: null };

            // Store a clone of the original undistorted state for interpolation to reference
            const itemMin = item.clone();
            itemMin.visible = false;
            item.data.minVariation = itemMin;

            let itemMax = null;
            if (font2 && glyphs2[i]) {
              const opPath2 = glyphs2[i].getPath(targetCursorX, currentY, fontSize, {}, font2);
              itemMax = createPaperPathFromCommands(opPath2.commands);
            } else if (isVariable && targetTransformedGlyphs[i]) {
              const glyphMax = targetTransformedGlyphs[i];
              const opPathMax = glyphMax.getPath(targetCursorX, currentY, pathFontSize, {}, pathFont);
              itemMax = createPaperPathFromCommands(opPathMax.commands);
            }

            if (itemMax) {
              itemMax.visible = false;
              originalGroup.addChild(itemMax);
              item.data.target = itemMax;
              item.data.targetLayoutOffset = new paper.Point(targetCursorX - cursorX, 0);

              if (item instanceof paper.CompoundPath && itemMax instanceof paper.CompoundPath) {
                const len = Math.min(item.children.length, itemMax.children.length);
                const minChildren = itemMin.children;
                for (let k = 0; k < len; k++) {
                  item.children[k].data = item.children[k].data || {};
                  item.children[k].data.target = itemMax.children[k];
                  item.children[k].data.minVariation = minChildren[k];
                  item.children[k].data.targetLayoutOffset = item.data.targetLayoutOffset;
                }
              }
            }
            originalGroup.addChild(item);
            originalGroup.addChild(itemMin); // Keep it in the same group but hidden
          }
        }
        currentY += lineHeightPx;
      });

      requestDraw();
    } catch (err) {
      console.error(err);
    }
  }
}
