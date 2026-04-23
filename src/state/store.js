import { Presets } from '../core/presets.js';
import { compileLensCode } from '../core/compiler.js';

const initialPreset = Presets["Black Hole"];

const defaultAnimations = {
    radius: { active: false, speed: 1, amp: 100, type: "sine" },
    strength: { active: false, speed: 1, amp: 0.5, type: "sine" },
    custom1: { active: false, speed: 1, amp: 5, type: "sine" },
    custom2: { active: false, speed: 1, amp: 5, type: "sine" },
    lensX: { active: false, speed: 0.5, amp: 200, type: "sine" },
    lensY: { active: false, speed: 0.5, amp: 200, type: "sine" },
};

export function createLens(id) {
    return {
        id: id,
        algo: "Black Hole",
        shape: "circle", // circle, rect
        width: 400,
        height: 400,

        // Params container for dynamic UI
        params: {},
        ui: initialPreset.ui,
        code: initialPreset.code,

        localOffset: 0.0,
        isAdaptive: false,
        volumetric: false,
        useCharacterCenter: false,

        // These will be upgraded to paper.Point in main setup
        lensCenter: { x: 0, y: 0 },
        targetCenter: { x: 0, y: 0 },

        transformFunction: null,
        animations: JSON.parse(JSON.stringify(defaultAnimations)),
        effective: {},
    };
}

export const store = {
    appState: {
        textString: "TYPE\nDISTORTER",
        fontSize: 200,
        lineHeight: 1.1,
        letterSpacing: -9,
        textAlign: "center",
        fontName: "Loading...",
        fontObject: null,
        fontName2: "None",
        fontObject2: null,

        // Variable Font Controls
        variableFontAxes: [], // Array of {tag, name, min, max, default}
        currentVariation: {}, // Current variation values {wght: 100, wdth: 50, ...}
        targetVariation: {}, // Target variation for interpolation {wght: 900, wdth: 115, ...}

        // Visuals
        showDebug: true,
        debugAnchorColor: "#000000",
        debugAnchorSize: 1.5,
        debugAnchorShape: "circle", // circle, square, triangle
        showBounds: false,

        debugHandleLineColor: "#000000",
        debugHandleStrokeWidth: 1.0,

        debugHandleTipColor: "#000000",
        debugHandleTipSize: 1.5,
        debugHandleTipShape: "circle", // circle, square, triangle
        backgroundColor: "#ffffff",
        fillMode: "custom",
        fillColor: "#00d2d2",
        strokeMode: "custom",
        strokeColor: "#000000",
        strokeWidth: 1.0,
        showGrid: false,
        gridSize: 50,

        // Mode
        activeLensIndex: 0,
        fixedLensMode: false,
        useGravity: false,
        isAnchorMode: false,
        showOriginalOverlay: false,
        unifiedLensMovement: false,
        tapMode: false,
        tapPressed: false,
        tapLastPoint: null,
        tapInSpeed: 0.18,  // easing factor per frame toward full strength (0.01 slow ~ 0.5 instant)
        tapOutSpeed: 0.07, // easing factor per frame toward 0 (0.01 slow ~ 0.5 instant)

        // Interaction
        contentPos: { x: 0, y: 0 },
        targetContentPos: { x: 0, y: 0 },
        isInteracting: false,
        isInteractingWithSlider: false,

        // Performance
        // Performance
        adaptiveDepth: 5,
        adaptiveError: 2.0,

        // Volumetric Settings
        volumetricResolution: 0.2, // 0.1 to 1.0 (Pixel Scale)

        // Optimization
        cleanupSegments: false,
        cleanupThreshold: 0.01,

        time: 0,
        shortcutsHelp: `1-9   : Switch active lens
V     : Draw mode
K     : Lens mode
A     : Toggle anchor mode
C     : Clear all custom paths
Ctrl+Z: Undo last custom path`
    },

    lenses: [createLens(0)],

    get activeLens() {
        return this.lenses[this.appState.activeLensIndex];
    }
};

// Initial compilation
// Initial compilation deferred to main.js after paper.setup

