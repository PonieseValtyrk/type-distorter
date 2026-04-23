import { store } from '../state/store.js';

let anchorSymbolDef = null;
let handleTipSymbolDef = null;

function createShape(type, center, radius, color) {
    // center is usually [0,0] for Symbol definition
    if (type === 'square') {
        return new paper.Path.Rectangle({
            center: center,
            size: [radius * 2, radius * 2],
            fillColor: color
        });
    } else if (type === 'triangle') {
        return new paper.Path.RegularPolygon({
            center: center,
            sides: 3,
            radius: radius * 1.3,
            fillColor: color
        });
    } else {
        return new paper.Path.Circle({
            center: center,
            radius: radius,
            fillColor: color
        });
    }
}

export function updateDebugAssets() {
    const {
        debugAnchorSize, debugAnchorColor, debugAnchorShape,
        debugHandleTipSize, debugHandleTipColor, debugHandleTipShape
    } = store.appState;

    if (!anchorSymbolDef) {
        const item = createShape(debugAnchorShape, [0, 0], debugAnchorSize, debugAnchorColor);
        anchorSymbolDef = new paper.SymbolDefinition(item);
    } else {
        anchorSymbolDef.item = createShape(debugAnchorShape, [0, 0], debugAnchorSize, debugAnchorColor);
    }

    if (!handleTipSymbolDef) {
        const item = createShape(debugHandleTipShape, [0, 0], debugHandleTipSize, debugHandleTipColor);
        handleTipSymbolDef = new paper.SymbolDefinition(item);
    } else {
        handleTipSymbolDef.item = createShape(debugHandleTipShape, [0, 0], debugHandleTipSize, debugHandleTipColor);
    }
}

export function recursiveAddDebug(item, context) {
    if (!item || !store.appState.showDebug || !item.visible) return;

    if (item instanceof paper.Group || item instanceof paper.CompoundPath) {
        if (item.children) {
            item.children.forEach(child => recursiveAddDebug(child, context));
        }
    } else if (item instanceof paper.Path) {
        addDebugMarkers(item, context);
    }
}

function addDebugMarkers(path, { targetGroup, linesCompound, mode }) {
    const {
        debugHandleLineColor, debugHandleStrokeWidth,
        debugAnchorSize, debugAnchorColor, debugAnchorShape,
        debugHandleTipSize, debugHandleTipColor, debugHandleTipShape
    } = store.appState;

    const isExport = mode === 'export';

    path.segments.forEach(seg => {
        // Anchors
        if (isExport) {
            const anchor = createShape(debugAnchorShape, seg.point, debugAnchorSize, debugAnchorColor);
            targetGroup.addChild(anchor);
        } else {
            // Preview
            if (anchorSymbolDef) {
                const anchor = anchorSymbolDef.place(seg.point);
                targetGroup.addChild(anchor);
            }
        }

        // Handle In
        if (!seg.handleIn.isZero()) {
            const hIn = seg.point.add(seg.handleIn);
            if (isExport) {
                const line = new paper.Path.Line(seg.point, hIn);
                line.strokeColor = debugHandleLineColor;
                line.strokeWidth = debugHandleStrokeWidth;
                targetGroup.addChild(line);

                const tip = createShape(debugHandleTipShape, hIn, debugHandleTipSize, debugHandleTipColor);
                targetGroup.addChild(tip);
            } else {
                if (linesCompound) {
                    linesCompound.moveTo(seg.point);
                    linesCompound.lineTo(hIn);
                }
                if (handleTipSymbolDef) {
                    const tip = handleTipSymbolDef.place(hIn);
                    targetGroup.addChild(tip);
                }
            }
        }

        // Handle Out
        if (!seg.handleOut.isZero()) {
            const hOut = seg.point.add(seg.handleOut);
            if (isExport) {
                const line = new paper.Path.Line(seg.point, hOut);
                line.strokeColor = debugHandleLineColor;
                line.strokeWidth = debugHandleStrokeWidth;
                targetGroup.addChild(line);

                const tip = createShape(debugHandleTipShape, hOut, debugHandleTipSize, debugHandleTipColor);
                targetGroup.addChild(tip);
            } else {
                if (linesCompound) {
                    linesCompound.moveTo(seg.point);
                    linesCompound.lineTo(hOut);
                }
                if (handleTipSymbolDef) {
                    const tip = handleTipSymbolDef.place(hOut);
                    targetGroup.addChild(tip);
                }
            }
        }
    });
}
