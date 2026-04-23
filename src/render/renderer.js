import { store } from '../state/store.js';
import { processPipelineItem } from './pipeline.js';
import { renderGrid } from './grid.js';
import { updateDebugAssets, recursiveAddDebug } from './debug.js';

export const layers = {
  src: null,
  display: null,
  feedback: null
};

export const groups = {
  original: null,
  custom: null
};

let needsDraw = true;

// Tap mode: list of phantom lenses running simultaneously
let tapPhantoms = []; // [{ lensCenter, transformFunction, params, effective, _baseStrength, _tapMult, _releasing, ... }]
let tapPressedPrev = false;

// Helper to request draw
export function requestDraw() {
  needsDraw = true;
}

export function initRenderer() {
  layers.src = new paper.Layer();
  layers.src.visible = false;
  layers.src.name = "source-layer";

  layers.display = new paper.Layer();
  layers.display.name = "display-layer";

  layers.feedback = new paper.Layer();
  layers.feedback.name = "feedback-layer";

  layers.display.activate();

  groups.original = new paper.Group();
  layers.src.addChild(groups.original);

  groups.custom = new paper.Group();
  layers.src.addChild(groups.custom);

  // Start Ticker
  paper.view.onFrame = onFrame;

  // Resize handler
  paper.view.onResize = () => {
    store.lenses.forEach(l => l.targetCenter = paper.view.center);
    store.appState.targetContentPos = paper.view.center;
    requestDraw();
  };
}

function onFrame(event) {
  // 1. Physics & Animation
  updateAnimations();
  let anyMoving = updatePhysics();

  // 2. Draw if needed
  if (needsDraw || anyMoving || areAnimationsActive()) {
    drawFrame();
    needsDraw = false;
  }
}

function updatePhysics() {
  let anyMoving = false;

  store.lenses.forEach(lens => {
    const target = lens.physicsTarget || lens.targetCenter;

    if (target) {
      if (store.appState.tapMode) {
        // Tap mode: snap instantly to position (phantoms record the position, not the active lens)
        if (!lens.lensCenter.equals(target)) {
          lens.lensCenter = target.clone();
          anyMoving = true;
        }
      } else {
        // Normal mode: smooth physics lerp
        const vector = target.subtract(lens.lensCenter);
        if (vector.length > 0.5) {
          lens.lensCenter = lens.lensCenter.add(vector.multiply(0.12));
          anyMoving = true;
        } else if (!lens.lensCenter.equals(target)) {
          lens.lensCenter = target.clone();
          anyMoving = true;
        }
      }
    }
  });

  // Content Pos
  const contentPos = store.appState.contentPos;
  const target = store.appState.targetContentPos;

  if (contentPos && target) {
    const vector = target.subtract(contentPos);
    if (vector.length > 0.1) {
      store.appState.contentPos = contentPos.add(vector.multiply(0.08));
      anyMoving = true;
    }
  }

  return anyMoving;
}

/**
 * Creates a lightweight virtual lens snapshot at the given position.
 * This is injected into the pipeline alongside regular lenses.
 */
function createTapPhantom(activeLens, center) {
  const baseStrength = (activeLens.params?.strength !== undefined)
    ? activeLens.params.strength : 1;

  return {
    // Pipeline-required properties
    transformFunction: activeLens.transformFunction,
    params: { ...activeLens.params },
    shape: activeLens.shape,
    width: activeLens.width,
    height: activeLens.height,
    localOffset: activeLens.localOffset ?? 0,
    isAdaptive: activeLens.isAdaptive,
    volumetric: activeLens.volumetric,
    useCharacterCenter: activeLens.useCharacterCenter,
    lensCenter: center.clone(),
    targetCenter: center.clone(),
    physicsTarget: null,
    animations: {},
    // Start at 0 strength
    effective: {
      strength: 0,
      radius: activeLens.params?.radius ?? 400,
      custom1: activeLens.params?.custom1 ?? 0,
      custom2: activeLens.params?.custom2 ?? 0,
      params: { ...(activeLens.params || {}), strength: 0 }
    },
    // Tap bookkeeping
    _baseStrength: baseStrength,
    _tapMult: 0,
    _releasing: false,
  };
}

function updateAnimations() {
  store.appState.time += 0.02;
  const t = store.appState.time;

  // --- Tap Mode: phantom management ---
  if (store.appState.tapMode) {
    const isPressed = store.appState.tapPressed;

    // Rising edge: new mousedown → spawn a phantom at the captured tap point
    if (isPressed && !tapPressedPrev) {
      const pt = store.appState.tapLastPoint;
      if (pt) {
        tapPhantoms.push(createTapPhantom(store.activeLens, pt));
      }
    }

    // Falling edge: mouseup → begin releasing all currently active phantoms
    if (!isPressed && tapPressedPrev) {
      tapPhantoms.forEach(p => { if (!p._releasing) p._releasing = true; });
    }

    tapPressedPrev = isPressed;

    // Advance each phantom's strength multiplier independently
    tapPhantoms = tapPhantoms.filter(p => {
      const target = p._releasing ? 0 : 1;
      const factor = p._releasing ? store.appState.tapOutSpeed : store.appState.tapInSpeed;
      p._tapMult += (target - p._tapMult) * factor;
      if (Math.abs(p._tapMult - target) < 0.001) p._tapMult = target;

      // Remove fully recovered phantoms
      if (p._releasing && p._tapMult === 0) return false;
      if (!p._releasing && store.appState.tapLastPoint) {
        p.lensCenter = store.appState.tapLastPoint.clone();
        p.targetCenter = store.appState.tapLastPoint.clone();
      }
      // Update effective strength for this phantom
      const str = p._baseStrength * p._tapMult;
      p.effective = {
        strength: str,
        radius: p.params?.radius ?? 400,
        custom1: p.params?.custom1 ?? 0,
        custom2: p.params?.custom2 ?? 0,
        params: { ...(p.params || {}), strength: str }
      };

      return true;
    });

  } else {
    // Tap mode off: clear all phantoms
    tapPhantoms = [];
    tapPressedPrev = false;
  }

  // Regular per-lens animation
  store.lenses.forEach(lens => {
    const eff = {};
    const params = lens.params || {};

    const baseRadius = params.radius !== undefined ? params.radius : 400;
    const baseStrength = params.strength !== undefined ? params.strength : 1;
    const baseC1 = params.custom1 !== undefined ? params.custom1 : 0;
    const baseC2 = params.custom2 !== undefined ? params.custom2 : 0;

    const baseVals = {
      radius: baseRadius,
      strength: baseStrength,
      custom1: baseC1,
      custom2: baseC2
    };

    ["radius", "strength", "custom1", "custom2"].forEach(key => {
      const anim = lens.animations[key];
      const base = baseVals[key];

      if (anim && anim.active) {
        const offset = Math.sin(t * anim.speed) * anim.amp;
        eff[key] = base + offset;
      } else {
        eff[key] = base;
      }
    });

    // In tap mode: active lens contributes 0 strength; phantoms handle all distortion
    if (store.appState.tapMode) {
      eff.strength = 0;
    }

    eff.params = { ...params, ...eff };

    if (lens.shape === 'rect') {
      const radius = eff.radius !== undefined ? eff.radius : baseRadius;
      if (eff.width === undefined) eff.width = radius * 2;
      if (eff.height === undefined) eff.height = radius * 2;
      if (eff.params.width === undefined) eff.params.width = eff.width;
      if (eff.params.height === undefined) eff.params.height = eff.height;
    }

    lens.effective = eff;

    // Lens Position Animation
    const animX = lens.animations.lensX;
    const animY = lens.animations.lensY;

    if ((animX && animX.active) || (animY && animY.active)) {
      let offX = 0;
      let offY = 0;

      if (animX && animX.active) {
        offX = Math.sin(t * animX.speed) * animX.amp;
      }
      if (animY && animY.active) {
        offY = Math.sin(t * animY.speed) * animY.amp;
      }

      lens.physicsTarget = lens.targetCenter.add(new paper.Point(offX, offY));
    } else {
      lens.physicsTarget = null;
    }
  });
}

function areAnimationsActive() {
  if (store.lenses.some(l => Object.values(l.animations).some(a => a.active))) return true;
  // Keep loop alive while tap phantoms are in flight
  if (store.appState.tapMode && tapPhantoms.length > 0) return true;
  return false;
}

/**
 * In tap mode: append phantom lenses to the regular lens list for the pipeline.
 * The active lens already has effective.strength = 0, so phantoms own all distortion.
 */
function getLensesForPipeline() {
  if (!store.appState.tapMode || tapPhantoms.length === 0) return store.lenses;
  return [...store.lenses, ...tapPhantoms];
}

function drawFrame() {
  layers.display.activate();
  layers.display.removeChildren();

  if (store.appState.showDebug) {
    updateDebugAssets();
  }

  const viewCenter = paper.view.center;

  // 1. Grid
  renderGrid(layers.display, store.lenses, viewCenter);

  // 2. Range Circles
  store.lenses.forEach((lens, index) => {
    const isActive = index === store.appState.activeLensIndex;

    const eff = lens.effective || lens;
    let range;

    if (lens.shape === 'rect') {
      const w = eff.width;
      const h = eff.height;
      range = new paper.Path.Rectangle({
        point: [lens.lensCenter.x - w / 2, lens.lensCenter.y - h / 2],
        size: [w, h]
      });
    } else {
      const r = eff.radius;
      range = new paper.Path.Circle(lens.lensCenter, r);
    }

    if (isActive) {
      range.strokeColor = new paper.Color(1, 0, 0, 0.5);
      range.dashArray = [4, 4];
    } else {
      range.strokeColor = new paper.Color(0, 0, 0, 0.1);
      range.dashArray = [2, 2];
    }
    range.name = "helper-guide";
    if (lens.localOffset > 0.3) range.opacity = Math.max(0, 1 - lens.localOffset);
    layers.display.addChild(range);
  });

  // 3. Main Content — pipeline includes tap phantoms when tap mode is active
  const lensesForPipeline = getLensesForPipeline();
  const mainGroup = new paper.Group();

  const globalDebugGroup = new paper.Group();
  globalDebugGroup.name = "debug-group";

  const debugLinesCompound = new paper.CompoundPath();
  debugLinesCompound.strokeColor = store.appState.debugHandleLineColor;
  debugLinesCompound.strokeWidth = store.appState.debugHandleStrokeWidth;

  // 3a. Original Text Group
  groups.original.position = store.appState.contentPos;

  groups.original.children.forEach(child => {
    if (!child.visible) return;
    const result = processPipelineItem(child, lensesForPipeline, viewCenter);
    if (result) {
      mainGroup.addChild(result);
    }
  });

  // 3b. Custom Paths
  const contentOffset = store.appState.contentPos.subtract(viewCenter);

  groups.custom.children.forEach(child => {
    if (!child.visible) return;
    const result = processPipelineItem(child, lensesForPipeline, viewCenter, contentOffset);
    if (result) {
      mainGroup.addChild(result);
    }
  });

  // Post-processing: Auto Kerning
  const kerningLens = store.lenses.find(l => l.algo === 'Auto Kerning' && !l.hidden);

  if (kerningLens && kerningLens.transformFunction) {
    try {
      const eff = kerningLens.effective || kerningLens;
      const dummyPoint = new paper.Point(0, 0);

      kerningLens.transformFunction(
        dummyPoint,
        dummyPoint,
        0,
        eff.strength ?? 1.0,
        paper,
        0, 0,
        dummyPoint,
        mainGroup,
        eff
      );
    } catch (e) {
      console.error("Auto Kerning Failed", e);
    }
  }

  // Generate Debug Assets (Post-Transform)
  if (store.appState.showDebug) {
    mainGroup.children.forEach(child => {
      recursiveAddDebug(child, { targetGroup: globalDebugGroup, linesCompound: debugLinesCompound });
    });
  }

  layers.display.addChild(mainGroup);

  if (store.appState.showDebug) {
    layers.display.addChild(debugLinesCompound);
    layers.display.addChild(globalDebugGroup);
  }

  // Update Source Visibility (Overlay)
  updateSourceVisibility();
}

function updateSourceVisibility() {
  const show = store.appState.showOriginalOverlay || store.appState.isAnchorMode;
  layers.src.visible = show;

  const setStyle = (item) => {
    if (item.children) {
      item.children.forEach((c) => setStyle(c));
    } else {
      item.data = item.data || {};

      if (show) {
        if (!item.data.originalStyle) {
          item.data.originalStyle = {
            fillColor: item.fillColor,
            strokeColor: item.strokeColor,
          };
        }

        item.fillColor = null;
        item.strokeColor = new paper.Color(0, 0, 0, 0.2);
        item.strokeWidth = 1;

        if (store.appState.isAnchorMode) {
          item.fullySelected = true;
          item.strokeColor = new paper.Color(0, 0, 1, 0.3);
        } else {
          item.fullySelected = false;
        }
      } else {
        if (item.data.originalStyle) {
          item.fillColor = item.data.originalStyle.fillColor;
          item.strokeColor = item.data.originalStyle.strokeColor;
        }
        item.fullySelected = false;
      }
    }
  };

  setStyle(layers.src);
}
