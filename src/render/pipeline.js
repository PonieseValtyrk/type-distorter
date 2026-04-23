import { transformPathGeometry, applyLens } from '../core/math.js';
import { applyFieldDistortion } from '../core/field_distortion.js';
import { store } from '../state/store.js';

function applySingleLensToItem(item, lensContext) {
    if (!item.visible) return null;

    if (item instanceof paper.Group) {
        const newGroup = new paper.Group();
        // newGroup is automatically added to active layer.
        // We will manage hierarchy manually later if needed.

        item.children.forEach(child => {
            const r = applySingleLensToItem(child, lensContext);
            if (r) newGroup.addChild(r);
        });
        return newGroup;
    } else if (item instanceof paper.CompoundPath || item instanceof paper.Path) {

        let effectiveContext = lensContext;
        const dummyPoint = new paper.Point(0, 0);

        // Character Center Distortion Logic (Local Distortion)
        if (lensContext.lens.useCharacterCenter) {
            const center = item.bounds.center;
            const lensCenter = lensContext.effectiveCenter;

            const eff = lensContext.lens.effective || lensContext.lens;
            // Access params for base values
            const params = lensContext.lens.params || {};
            const baseStrength = params.strength !== undefined ? params.strength : 1;
            const baseRadius = params.radius !== undefined ? params.radius : 400;

            const distinctStrength = eff.strength !== undefined ? eff.strength : baseStrength;

            let factor = 0;

            if (lensContext.lens.shape === 'rect') {
                // Box Distance Logic
                const baseWidth = params.width !== undefined ? params.width : (lensContext.lens.params.radius !== undefined ? lensContext.lens.params.radius * 2 : (lensContext.lens.width || 400));
                const baseHeight = params.height !== undefined ? params.height : (lensContext.lens.params.radius !== undefined ? lensContext.lens.params.radius * 2 : (lensContext.lens.height || 400));

                const halfW = (eff.width !== undefined ? eff.width : baseWidth) / 2;
                const halfH = (eff.height !== undefined ? eff.height : baseHeight) / 2;
                const dx = Math.abs(center.x - lensCenter.x);
                const dy = Math.abs(center.y - lensCenter.y);

                const tx = dx / halfW;
                const ty = dy / halfH;
                const t = Math.max(tx, ty);

                if (t < 1.0) {
                    factor = 1.0 - t;
                }
            } else {
                // Circle Distance Logic (Default)
                const dist = center.getDistance(lensCenter);
                const radius = eff.radius !== undefined ? eff.radius : baseRadius;
                if (dist < radius) {
                    factor = 1.0 - (dist / radius);
                }
            }

            // MODIFICATION: Pass modulated values into params so dynamic presets see them
            const newStrength = distinctStrength * factor;

            // We create a deep-ish copy of effective to not pollute other items
            const newEff = {
                ...eff,
                strength: newStrength,
                params: {
                    ...(eff.params || {}),
                    strength: newStrength
                    // Note: radius is usually the 'range' in this mode, 
                    // but inside the character, we might want to keep the local radius.
                    // However, if we want the effect to completely disappear at the edge,
                    // modulating strength is the standard way.
                }
            };

            const modLens = Object.create(lensContext.lens);
            modLens.effective = newEff;

            effectiveContext = {
                ...lensContext,
                lens: modLens,
                effectiveCenter: center // FORCE effect to be strictly local at character center
            };
        }

        // Volumetric Mode Check
        if (lensContext.lens.volumetric) {
            // Note: Volumetric mode likely won't support object-return lenses 
            // unless we refactor field distortion to also try object return.
            // For now, we assume volumetric implies field distortion.
            const fieldResult = applyFieldDistortion(item, effectiveContext);
            if (fieldResult) {
                applyStyle(fieldResult, item);
                return fieldResult;
            }
            // Fallback if field distortion fails (e.g. empty)
            return null;
        }

        // OBJECT LEVEL TRANSFORMATION CHECK
        // Try to see if the user function returns a whole item.
        // We use a dummy point for the required point arg.
        if (effectiveContext.lens.transformFunction) {
            try {
                // We pass the item itself!
                // Prepare lensData with params
                const lensData = effectiveContext.lens.effective || effectiveContext.lens;
                if (!lensData.params) lensData.params = effectiveContext.lens.params || {};

                // Use params for geometric props if available, else fall back to lens properties (legacy/internal)
                // Actually, the new presets use lensData.params.radius directly.
                // We keep passing radius argument for safety but it might be ignored.
                const r = lensData.params.radius !== undefined ? lensData.params.radius : (lensData.radius || 100);
                const s = lensData.params.strength !== undefined ? lensData.params.strength : (lensData.strength || 1);

                const result = effectiveContext.lens.transformFunction(
                    dummyPoint,
                    effectiveContext.effectiveCenter,
                    r,
                    s,
                    paper,
                    0, // custom1 (deprecated)
                    0, // custom2 (deprecated)
                    new paper.Point(0, 0),
                    item, // PASS ITEM
                    lensData // Pass lensData (contains params)
                );

                if (result && result instanceof paper.Item) {
                    // The user returned a new item (or modified the existing one, but we sent a clone so it's fine)

                    // If the user modified 'item' in place and returned it, 'item' is already our working clone.
                    // If they returned a NEW item, we use that.

                    if (result !== item) {
                        applyStyle(result, item);
                        return result;
                    } else {
                        // They modified in place.
                        applyStyle(item, item);
                        return item;
                    }
                }
            } catch (e) {
                // If it fails or returns point, likely it's a point-based lens.
                // Or user error. We continue to geometric.
                // console.warn("Lens object check failed, falling back to geometric", e);
            }
        }

        // Add item to context for geometric transformation (so math.js can see it if needed)
        effectiveContext.item = item;

        // Standard Geometric Mode
        if (item instanceof paper.CompoundPath) {
            const newCompound = new paper.CompoundPath();
            item.children.forEach(child => {
                if (child instanceof paper.Path) {
                    const config = {
                        maxDepth: store.appState.adaptiveDepth,
                        errorThreshold: store.appState.adaptiveError
                    };
                    const tp = transformPathGeometry(child, effectiveContext, config);
                    newCompound.addChild(tp);
                }
            });
            applyStyle(newCompound, item);
            return newCompound;
        } else {
            // Path
            const config = {
                maxDepth: store.appState.adaptiveDepth,
                errorThreshold: store.appState.adaptiveError
            };
            const newPath = transformPathGeometry(item, effectiveContext, config);
            applyStyle(newPath, item);
            return newPath;
        }
    }
    return null;
}

function applyStyle(newItem, originalItem) {
    if (newItem.data && newItem.data.ignorePipelineStyle) return;
    const { fillMode, fillColor, strokeMode, strokeColor, strokeWidth } = store.appState;

    // Retrieve original style from data if present
    const srcFill = (originalItem.data && originalItem.data.originalStyle && originalItem.data.originalStyle.fillColor)
        ? originalItem.data.originalStyle.fillColor
        : originalItem.fillColor;

    const srcStroke = (originalItem.data && originalItem.data.originalStyle && originalItem.data.originalStyle.strokeColor)
        ? originalItem.data.originalStyle.strokeColor
        : originalItem.strokeColor;

    const srcStrokeWidth = originalItem.strokeWidth || 1;

    // Fill
    if (fillMode === "custom") newItem.fillColor = fillColor;
    else if (fillMode === "original") newItem.fillColor = srcFill || null;
    else newItem.fillColor = null;

    // Stroke
    if (strokeMode === "custom") {
        newItem.strokeColor = strokeColor;
        newItem.strokeWidth = strokeWidth;
    } else if (strokeMode === "original") {
        newItem.strokeColor = srcStroke || null;
        newItem.strokeWidth = srcStrokeWidth;
    } else {
        newItem.strokeColor = null;
    }

    // Persist Original Layout Data (for Auto Kerning line detection)
    if (originalItem.data && originalItem.data.originalLineY !== undefined) {
        if (!newItem.data) newItem.data = {};
        newItem.data.originalLineY = originalItem.data.originalLineY;
    }
}

export function buildLensContexts(targetItem, lenses, viewCenter) {
    // Determine which lenses are active
    const activeLenses = lenses;

    const childCenter = targetItem.bounds.center;

    return activeLenses.map(lens => {
        const lensEffLocalOffset = lens.localOffset;

        // Ensure lensCenter is paper Point
        // In store it's {x,y}, but in renderer we update it to paper.Point
        // We assume it's paper.Point here.

        const shiftVector = childCenter
            .subtract(viewCenter)
            .multiply(lensEffLocalOffset);

        const effectiveLensCenter = lens.lensCenter.add(shiftVector);

        return {
            lens: lens,
            effectiveCenter: effectiveLensCenter
        };
    });
}

export function processPipelineItem(sourceItem, lenses, viewCenter, offsetVector = null) {
    const clone = sourceItem.clone();
    clone.remove(); // Detach from scene

    // --- FIX: Handle Target Cloning ---
    function fixTargets(item, offset) {
        if (item.data && item.data.target) {
            const oldTarget = item.data.target;
            // Check if oldTarget is valid paper item to avoid errors
            if (oldTarget.clone) {
                const newTarget = oldTarget.clone();
                newTarget.remove(); // Keep off-scene

                if (offset) newTarget.translate(offset);

                item.data.target = newTarget;

                // Sync children references if hierarchy matches
                if (item.children && newTarget.children && item.children.length === newTarget.children.length) {
                    for (let i = 0; i < item.children.length; i++) {
                        const child = item.children[i];
                        const targetChild = newTarget.children[i];
                        if (child.data) {
                            child.data.target = targetChild;
                        }
                    }
                }
                // Do not recurse into children as we handled them (assuming 1-level target structure or matched hierarchy)
                return;
            }
        }

        if (item.children) {
            item.children.forEach(c => fixTargets(c, offset));
        }
    }

    fixTargets(clone, offsetVector);
    // ----------------------------------

    if (offsetVector) {
        clone.translate(offsetVector);
    }

    // Stamp Original Y for line detection (robust vs distortion)
    stampOriginalData(clone);

    const lensContexts = buildLensContexts(clone, lenses, viewCenter);

    let currentItem = clone;

    lensContexts.forEach(ctx => {
        const nextItem = applySingleLensToItem(currentItem, ctx);
        if (nextItem) {
            if (currentItem !== clone) currentItem.remove(); // Remove intermediate
            currentItem = nextItem;
        }
    });

    // If transformation happened, currentItem is new.
    // If no transformation (e.g. no lenses?), currentItem is clone.

    // Remove clone if we moved on
    if (currentItem !== clone) clone.remove();

    return currentItem;
}

function stampOriginalData(item) {
    if (item.children) {
        item.children.forEach(c => stampOriginalData(c));
    } else {
        if (!item.data) item.data = {};
        // Store center Y. 
        // Note: item is the *undistorted* clone (source position).
        item.data.originalLineY = item.bounds.center.y;
    }
}
