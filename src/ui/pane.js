import { Pane } from "https://cdn.jsdelivr.net/npm/tweakpane@4.0.5/dist/tweakpane.min.js";
import * as TextareaPlugin from "https://cdn.jsdelivr.net/npm/@pangenerator/tweakpane-textarea-plugin@2.0.0/dist/tweakpane-textarea-plugin.min.js";
import { store, createLens } from '../state/store.js';
import { requestDraw } from '../render/renderer.js';
import { updateTextAsPath, handleFontFile } from '../utils/font.js';
import { Presets } from '../core/presets.js';
import { compileLensCode, compileLensUI } from '../core/compiler.js';
import { exportTypeSpecimen, exportParameterMatrix, triggerExport } from '../utils/export.js';

let pane;
let contentPage;
let distortFolder;
let lensListFolder;
let animFolder;
let codeBinding;
let codeFolder;
let codeMode = 'algo'; // 'algo' or 'ui'

export function initPane() {
    pane = new Pane({ title: "Type Distorter" });
    pane.registerPlugin(TextareaPlugin);

    const tab = pane.addTab({
        pages: [
            { title: "Content" },
            { title: "Distort" },
            { title: "Animation" },
            { title: "Code" },
            { title: "Export" },
        ],
    });

    contentPage = tab.pages[0];
    setupContentTab(tab.pages[0]);
    setupDistortTab(tab.pages[1]);
    setupAnimationTab(tab.pages[2]);
    setupCodeTab(tab.pages[3]);
    setupExportTab(tab.pages[4]);

    window.addEventListener('lens-changed', () => {
        refreshDistortTab(tab.pages[1]);
        refreshAnimationTab(tab.pages[2]);
        refreshCodeTab(tab.pages[3]);
    });

    window.addEventListener('font-loading', () => pane.refresh());
    window.addEventListener('font-loaded', () => pane.refresh());

    window.addEventListener('font-axes-updated', () => {
        refreshContentTab(tab.pages[0]);
        refreshDistortTab(tab.pages[1]);
    });

    pane.on('change', () => requestDraw());
}

function setupContentTab(page) {
    if (page.children) {
        page.children.forEach(child => child.dispose());
    }

    page.addBinding(store.appState, "activeLensIndex", {
        label: "Active Lens",
        readonly: true,
        format: (v) => `Lens ${v + 1}`
    });

    page.addBlade({ view: "separator" });

    page.addBinding(store.appState, "textString", {
        view: "textarea", rows: 4, label: "Content"
    }).on("change", updateTextAsPath);

    const fLayout = page.addFolder({ title: "Typography", expanded: true });
    fLayout.addBinding(store.appState, "fontSize", { label: "Size" }).on("change", updateTextAsPath);
    fLayout.addBinding(store.appState, "lineHeight", { label: "Line Height" }).on("change", updateTextAsPath);
    fLayout.addBinding(store.appState, "letterSpacing", { label: "Spacing" }).on("change", updateTextAsPath);
    fLayout.addBinding(store.appState, "textAlign", {
        options: { Center: "center", Left: "left", Right: "right" },
        label: "Align"
    }).on("change", updateTextAsPath);



    fLayout.addBinding(store.appState, "cleanupSegments", { label: "Cleanup Segments" })
        .on("change", updateTextAsPath);
    fLayout.addBinding(store.appState, "cleanupThreshold", {
        min: 0.001, max: 0.5, step: 0.001, label: "Cleanup Threshold"
    }).on("change", updateTextAsPath);

    page.addBlade({ view: "separator" });

    page.addButton({ title: "Load Font File" })
        .on("click", () => document.getElementById("font-input").click());

    page.addBinding(store.appState, "fontName", { label: "Active Font", readonly: true });

    if (store.appState.variableFontAxes && store.appState.variableFontAxes.length > 0) {
        const fVarAxes = page.addFolder({ title: "Variable Font Axes", expanded: true });

        store.appState.variableFontAxes.forEach(axis => {
            fVarAxes.addBinding(store.appState.currentVariation, axis.tag, {
                label: axis.name,
                min: axis.min,
                max: axis.max,
                step: (axis.max - axis.min) / 100
            }).on("change", updateTextAsPath);
        });

        page.addBlade({ view: "separator" });
    }

    const fShortcuts = page.addFolder({ title: "Shortcuts", expanded: true });
    fShortcuts.addBinding(store.appState, "shortcutsHelp", {
        view: "textarea", rows: 8, label: "Keys", readonly: true
    });
}

function setupDistortTab(page) {
    setupLensManager(page);
    setupLensSettings(page);
}

function setupLensManager(page) {
    if (lensListFolder) lensListFolder.dispose();
    lensListFolder = page.addFolder({ title: "Lens Manager", expanded: true });

    lensListFolder.addButton({ title: "+ Add Lens" }).on("click", () => {
        const newId = store.lenses.length > 0 ? Math.max(...store.lenses.map(l => l.id)) + 1 : 0;
        const newLens = createLens(newId);
        newLens.targetCenter = paper.view.center.clone();
        newLens.lensCenter = paper.view.center.clone();

        // Initial setup for new lens
        newLens.code = Presets["Black Hole"].code;
        newLens.ui = Presets["Black Hole"].ui;
        newLens.params = {};

        compileLensCode(newLens);

        store.lenses.push(newLens);
        store.appState.activeLensIndex = store.lenses.length - 1;

        window.dispatchEvent(new CustomEvent('lens-changed'));
        requestDraw();
    });

    store.lenses.forEach((lens, index) => {
        const isActive = index === store.appState.activeLensIndex;
        const title = `${index + 1}. ${lens.algo}`;

        const f = lensListFolder.addFolder({ title: title, expanded: false });

        f.addButton({ title: isActive ? "Selected" : "Select", disabled: isActive }).on("click", () => {
            store.appState.activeLensIndex = index;
            window.dispatchEvent(new CustomEvent('lens-changed'));
            requestDraw();
        });

        f.addButton({ title: "Move Up", disabled: index === 0 }).on("click", () => {
            const temp = store.lenses[index];
            store.lenses[index] = store.lenses[index - 1];
            store.lenses[index - 1] = temp;

            if (store.appState.activeLensIndex === index) store.appState.activeLensIndex--;
            else if (store.appState.activeLensIndex === index - 1) store.appState.activeLensIndex++;

            window.dispatchEvent(new CustomEvent('lens-changed'));
            requestDraw();
        });

        f.addButton({ title: "Move Down", disabled: index === store.lenses.length - 1 }).on("click", () => {
            const temp = store.lenses[index];
            store.lenses[index] = store.lenses[index + 1];
            store.lenses[index + 1] = temp;

            if (store.appState.activeLensIndex === index) store.appState.activeLensIndex++;
            else if (store.appState.activeLensIndex === index + 1) store.appState.activeLensIndex--;

            window.dispatchEvent(new CustomEvent('lens-changed'));
            requestDraw();
        });

        f.addButton({ title: "Delete" }).on("click", () => {
            if (store.lenses.length <= 1) {
                alert("Cannot delete the last lens.");
                return;
            }
            store.lenses.splice(index, 1);
            if (store.appState.activeLensIndex >= store.lenses.length) {
                store.appState.activeLensIndex = store.lenses.length - 1;
            }
            window.dispatchEvent(new CustomEvent('lens-changed'));
            requestDraw();
        });
    });
}

function setupLensSettings(page) {
    if (distortFolder) distortFolder.dispose();
    distortFolder = page.addFolder({ title: "Lens Settings", expanded: true });

    const lens = store.activeLens;
    if (!lens) return;

    distortFolder.addBinding(lens, "algo", {
        options: Object.keys(Presets).reduce((a, k) => { a[k] = k; return a; }, {})
    }).on("change", (ev) => {
        const preset = Presets[ev.value];
        if (preset) {
            lens.code = preset.code;
            lens.ui = preset.ui;
            // Clear params and let UI script re-init them
            lens.params = {};

            // Headless run to populate lens.params immediately
            compileLensUI(lens, null);

            // Compile logic now that params are ready
            compileLensCode(lens);

            setTimeout(() => {
                refreshDistortTab(page);
                refreshCodeTab(pane.children[0].pages[3]);
            }, 10);

            requestDraw();
        }
    });

    distortFolder.addBlade({ view: 'separator' });

    // --- Dynamic UI Generation ---
    if (lens.ui) {
        const res = compileLensUI(lens, distortFolder);
        if (!res.ok) {
            console.error("UI Script Error:", res.error);
            distortFolder.addBinding({ msg: 'Start editing UI script ->' }, 'msg', { label: 'UI Error', readonly: true });
        }
    } else {
        distortFolder.addBinding({ msg: 'No UI script defined' }, 'msg', { label: 'UI Info', readonly: true });
    }

    distortFolder.addBlade({ view: 'separator' });

    // Common / Advanced Settings
    const fCommon = distortFolder.addFolder({ title: "Common / Advanced", expanded: false });

    fCommon.addBinding(lens, "shape", {
        options: { Circle: "circle", Rectangle: "rect" },
        label: "Shape"
    }).on("change", () => {
        refreshDistortTab(page);
        requestDraw();
    });

    if (lens.shape === "rect") {
        fCommon.addBinding(lens, "width", { min: 10, max: 2000, label: "Width" });
        fCommon.addBinding(lens, "height", { min: 10, max: 2000, label: "Height" });
    }

    fCommon.addBinding(lens.targetCenter, "x", { label: "Lens X" });
    fCommon.addBinding(lens.targetCenter, "y", { label: "Lens Y" });

    // Visual Style
    const fStyle = fCommon.addFolder({ title: "Visual Style", expanded: false });
    fStyle.addBinding(store.appState, "backgroundColor", { label: "Background" })
        .on("change", (ev) => document.body.style.backgroundColor = ev.value);
    fStyle.addBinding(store.appState, "fillMode", { options: { Original: "original", Custom: "custom", None: "none" }, label: "Fill" });
    fStyle.addBinding(store.appState, "fillColor", { label: "↳ Color" });
    fStyle.addBinding(store.appState, "strokeMode", { options: { None: "none", Custom: "custom", Original: "original" }, label: "Stroke" });
    fStyle.addBinding(store.appState, "strokeColor", { label: "↳ Color" });
    fStyle.addBinding(store.appState, "strokeWidth", { label: "↳ Width" });
    fStyle.addBinding(store.appState, "showGrid", { label: "Show Grid" });

    // System
    const fSettings = fCommon.addFolder({ title: "System", expanded: false });
    fSettings.addBinding(lens, "volumetric", { label: "Volumetric Mode" })
        .on("change", () => requestDraw());
    fSettings.addBinding(store.appState, "volumetricResolution", {
        min: 0.05, max: 0.5, step: 0.01, label: "Volume Res"
    }).on("change", () => requestDraw());

    fSettings.addBinding(lens, "localOffset", { min: 0, max: 1.0, step: 0.01, label: "Local Offset" });
    fSettings.addBinding(store.appState, "fixedLensMode", { label: "Fixed Lens" });
    fSettings.addBinding(lens, "isAdaptive", { label: "Adaptive" }).on("change", () => requestDraw());
    fSettings.addBinding(store.appState, "unifiedLensMovement", { label: "Uniform Move" });
    fSettings.addBinding(store.appState, "tapMode", { label: "Tap Mode" });
    fSettings.addBinding(store.appState, "tapInSpeed", {
        min: 0.01, max: 0.5, step: 0.01, label: "↳ In Speed"
    });
    fSettings.addBinding(store.appState, "tapOutSpeed", {
        min: 0.01, max: 0.5, step: 0.01, label: "↳ Out Speed"
    });

    fSettings.addBinding(store.appState, "adaptiveDepth", {
        min: 1, max: 10, step: 1, label: "Adaptive Depth"
    }).on("change", () => requestDraw());
    fSettings.addBinding(store.appState, "adaptiveError", {
        min: 0.1, max: 10, step: 0.1, label: "Adaptive Error"
    }).on("change", () => requestDraw());

    fSettings.addBinding(store.appState, "useGravity", { label: "Gravity" })
        .on("change", (ev) => toggleGravity(ev.value));
    fSettings.addBinding(lens, "useCharacterCenter", { label: "Character Distort" })
        .on("change", () => requestDraw());

    const fDebug = fCommon.addFolder({ title: "Debug Display", expanded: false });
    fDebug.addBinding(store.appState, "showDebug", { label: "Enabled" });
    fDebug.addBinding(store.appState, "showOriginalOverlay", { label: "Show Overlay" })
        .on("change", () => requestDraw());
    fDebug.addBinding(store.appState, "debugAnchorColor", { label: "Anchor Color" });
    fDebug.addBinding(store.appState, "debugAnchorSize", { label: "Anchor Size" });
    fDebug.addBinding(store.appState, "debugHandleLineColor", { label: "Handle Color" });
    fDebug.addBinding(store.appState, "debugHandleStrokeWidth", { label: "Handle Width", min: 0.1, max: 5 });
    fDebug.addBinding(store.appState, "debugHandleTipColor", { label: "Tip Color" });
    fDebug.addBinding(store.appState, "debugHandleTipSize", { label: "Tip Size" });
}

function refreshDistortTab(page) {
    setupDistortTab(page);
}

function refreshContentTab(page) {
    setupContentTab(page);
}

function setupAnimationTab(page) {
    if (animFolder) animFolder.dispose();
    animFolder = page.addFolder({ title: "Animations", expanded: true });

    const lens = store.activeLens;

    // Animate params that exist in lens.params?
    // The animation system in renderer.js currently looks at fixed keys: radius, strength, custom1, custom2...
    // We haven't refactored the animation system to support dynamic params yet.
    // For now, let's keep it limited or warn.

    // Only 'radius' and 'strength' are reliably present in most params if we assume convention.
    // But they are in 'lens.params.radius', not 'lens.radius'.
    // The animation system reads 'lens[key]'. 
    // This is a gap in the refactor plan.
    // I will add a note that animation is currently degraded for dynamic params,
    // or I can try to patch it quickly.

    animFolder.addBinding({ note: 'Pending' }, 'note', {
        label: 'Dynamic Params',
        readonly: true,
        view: 'text'
    });

    // We can still animate Lens Position
    const fPos = animFolder.addFolder({ title: "Lens Position", expanded: true });
    fPos.addBinding(lens.animations.lensX, "active", { label: "Enable X" });
    fPos.addBinding(lens.animations.lensX, "speed", { min: 0, max: 10, label: "Speed" });
    fPos.addBinding(lens.animations.lensX, "amp", { label: "Amplitude" });

    fPos.addBinding(lens.animations.lensY, "active", { label: "Enable Y" });
    fPos.addBinding(lens.animations.lensY, "speed", { min: 0, max: 10, label: "Speed" });
    fPos.addBinding(lens.animations.lensY, "amp", { label: "Amplitude" });
}

function refreshAnimationTab(page) {
    setupAnimationTab(page);
}

function setupCodeTab(page) {
    if (codeFolder) codeFolder.dispose();
    codeFolder = page.addFolder({ title: "Editor", expanded: true });

    // Mode Switcher
    codeFolder.addBinding({ mode: codeMode }, 'mode', {
        options: { Algorithm: 'algo', Interface: 'ui' },
        label: 'Edit Mode'
    }).on('change', (ev) => {
        codeMode = ev.value;
        refreshCodeTab(page);
    });

    const lens = store.activeLens;
    // Map mode to property
    const targetProp = codeMode === 'algo' ? 'code' : 'ui';

    codeBinding = codeFolder.addBinding(lens, targetProp, {
        view: "textarea", rows: 20,
        label: codeMode === 'algo' ? 'Algorithm Code' : 'Interface Script'
    });

    codeFolder.addButton({ title: "Compile & Run" }).on("click", () => {
        if (codeMode === 'algo') {
            const res = compileLensCode(lens);
            if (!res.ok) alert("Compile Error: " + res.error);
        } else {
            // Refreshes the Distort tab which runs the UI script
            refreshDistortTab(pane.children[0].pages[1]);
        }
        requestDraw();
    });
}

function refreshCodeTab(page) {
    setTimeout(() => {
        setupCodeTab(page);
    }, 0);
}

function setupExportTab(page) {
    page.addButton({ title: "Import SVG" })
        .on("click", () => document.getElementById("file-input").click());
    page.addButton({ title: "Export Current View" })
        .on("click", () => triggerExport());
    page.addBlade({ view: "separator" });
    page.addButton({ title: "Export Type Specimen" })
        .on("click", () => exportTypeSpecimen());
    page.addButton({ title: "Export Matrix (8x8)" })
        .on("click", () => exportParameterMatrix());
}

function handleOrientation(event) {
    if (!store.appState.useGravity) return;
    let x = event.gamma;
    let y = event.beta;
    if (x > 45) x = 45; if (x < -45) x = -45;
    if (y > 45) y = 45; if (y < -45) y = -45;

    const center = paper.view.center;
    const maxX = paper.view.bounds.width / 2;
    const maxY = paper.view.bounds.height / 2;

    const activeLens = store.activeLens;
    activeLens.targetCenter = new paper.Point(
        center.x + (x / 45) * maxX,
        center.y + (y / 45) * maxY
    );
}

function toggleGravity(active) {
    if (active && typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
        DeviceOrientationEvent.requestPermission().then(r => {
            if (r === "granted") window.addEventListener("deviceorientation", handleOrientation);
        });
    } else if (active) {
        window.addEventListener("deviceorientation", handleOrientation);
    } else {
        window.removeEventListener("deviceorientation", handleOrientation);
    }
}
