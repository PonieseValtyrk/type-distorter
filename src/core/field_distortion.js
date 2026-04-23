import { store } from '../state/store.js';
import { applyLens } from './math.js';
// import { marchingSquares } from './marching_squares.js'; // Merged below

// Offscreen canvas for rasterization
let workCanvas = null;
let workCtx = null;

function getWorkCanvas(width, height) {
    if (!workCanvas) {
        workCanvas = document.createElement('canvas');
        workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    }
    // Resize if needed, but avoid constant resizing
    if (workCanvas.width < width || workCanvas.height < height) {
        workCanvas.width = Math.max(workCanvas.width, width);
        workCanvas.height = Math.max(workCanvas.height, height);
    }
    // Clear
    workCtx.clearRect(0, 0, width, height);
    return { canvas: workCanvas, ctx: workCtx };
}

export function applyFieldDistortion(item, lensContext) {
    if (!item.visible) return null;

    // 1. Determine bounds and resolution
    // Expand bounds to account for distortion (heuristic: add lens radius)
    // Actually, we need to rasterize the ORIGINAL item, then project particles.
    const originalBounds = item.bounds;
    const padding = 10; // Padding for rasterization

    // Resolution control
    // User requested removal of dynamic scaling to preserve quality
    const scale = store.appState.volumetricResolution || 0.2;

    const rasterWidth = Math.ceil(originalBounds.width * scale) + padding * 2;
    const rasterHeight = Math.ceil(originalBounds.height * scale) + padding * 2;

    const { ctx } = getWorkCanvas(rasterWidth, rasterHeight);

    // Draw item to canvas (white on black)
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-originalBounds.x + padding / scale, -originalBounds.y + padding / scale);

    // We need to draw the paper item. 
    // Paper.js items can be drawn to context.
    ctx.fillStyle = 'white';
    item.fillColor = 'white'; // Temporarily force fill
    // We might need to handle strokes? For now, fill only.

    // Paper.js draw method requires a specific setup or we can use item.rasterize()
    // but item.rasterize() creates a Paper Raster item.
    // Let's use item.draw(ctx, param) if accessible, but it's internal.
    // Easier: use path data.
    // Fallback: Use Paper's rasterize to data URL? Too slow.
    // Best: Path2D.
    const p2d = new Path2D(item.pathData);
    ctx.fill(p2d);
    ctx.restore();

    // Get pixels
    const imgData = ctx.getImageData(0, 0, rasterWidth, rasterHeight);
    const pixels = imgData.data; // RGBA

    // 2. Prepare Target Grid (Accumulation Buffer)
    // The target bounds might be much larger due to explosion/distortion.
    // We guess a target bound based on lens radius.
    const lens = lensContext.lens;
    const lensR = lens.radius || 0;
    const targetPadding = lensR + 100;

    const targetBounds = {
        x: originalBounds.x - targetPadding,
        y: originalBounds.y - targetPadding,
        width: originalBounds.width + targetPadding * 2,
        height: originalBounds.height + targetPadding * 2
    };

    const gridScale = scale; // Keep same scale for target
    const gridW = Math.ceil(targetBounds.width * gridScale);
    const gridH = Math.ceil(targetBounds.height * gridScale);

    // Float32Array for density
    const grid = new Float32Array(gridW * gridH);

    // 3. Splatting (Forward Mapping)
    const viewCenter = paper.view.center; // Needed? lensContext has effectiveCenter.

    // Helper to add density
    function addDensity(gx, gy, amount) {
        if (gx < 0 || gx >= gridW || gy < 0 || gy >= gridH) return;
        grid[gy * gridW + gx] += amount;
    }

    for (let y = 0; y < rasterHeight; y++) {
        for (let x = 0; x < rasterWidth; x++) {
            const idx = (y * rasterWidth + x) * 4;
            // Check alpha or red channel
            if (pixels[idx + 3] > 128) { // If pixel is "inside"
                // Convert to Global Coords
                // inverse of: translate(-ox + p/s, ...) -> x * s + ox - p
                const globalX = (x - padding) / scale + originalBounds.x;
                const globalY = (y - padding) / scale + originalBounds.y;

                const p = new paper.Point(globalX, globalY);

                // Apply Lens
                // Optimization: Skip expensive lens calc if far from lens center
                const dist = p.getDistance(lensContext.effectiveCenter);
                const lensR = (lens.radius || 0);

                let distorted;
                // Add safety buffer (50px) because some lenses pull content in
                if (dist > lensR + 50) {
                    distorted = p;
                } else {
                    distorted = applyLens(p, lens, lensContext.effectiveCenter, null);
                }

                // Map to Target Grid
                const tx = Math.floor((distorted.x - targetBounds.x) * gridScale);
                const ty = Math.floor((distorted.y - targetBounds.y) * gridScale);

                // Splat (Simple 1px point)
                // Improvement: 3x3 kernel for smoothness
                addDensity(tx, ty, 1.0);
                addDensity(tx + 1, ty, 0.5);
                addDensity(tx - 1, ty, 0.5);
                addDensity(tx, ty + 1, 0.5);
                addDensity(tx, ty - 1, 0.5);
            }
        }
    }

    // 4. Marching Squares
    // Need 2D array access wrapper or convert
    const grid2D = [];
    for (let y = 0; y < gridH; y++) {
        const row = [];
        for (let x = 0; x < gridW; x++) {
            row.push(grid[y * gridW + x]);
        }
        grid2D.push(row);
    }

    // Threshold: Since we added 1.0 for main pixel and 0.5 for neighbors, 
    // a solid area will have high density (accumulation).
    // Edges will have lower.
    // Try threshold 1.0
    const pathsData = marchingSquares(
        grid2D,
        gridW,
        gridH,
        1 / gridScale,
        targetBounds.x,
        targetBounds.y,
        0.8 // Threshold
    );

    // 5. Convert to Paper.js Paths
    if (pathsData.length === 0) return null;

    const compound = new paper.CompoundPath();

    pathsData.forEach(loop => {
        const path = new paper.Path();
        loop.forEach(pt => {
            path.add(new paper.Point(pt.x, pt.y));
        });
        path.closed = true;
        // Smoothing to reduce aliasing artifacts
        path.smooth();
        compound.addChild(path);
    });

    // Match style
    compound.fillColor = item.fillColor || 'black';
    if (!item.fillColor && item.strokeColor) compound.fillColor = item.strokeColor; // Volumetric usually implies fill

    return compound;
}

// --- Marching Squares Implementation ---

function marchingSquares(grid, width, height, cellSize, originX, originY, threshold = 0.5) {
    const segments = [];

    for (let y = 0; y < height - 1; y++) {
        for (let x = 0; x < width - 1; x++) {
            // Get values at corners
            // Grid is assumed to be row-major: grid[y][x]
            const v0 = grid[y][x];       // Top-Left
            const v1 = grid[y][x + 1];   // Top-Right
            const v2 = grid[y + 1][x + 1]; // Bottom-Right
            const v3 = grid[y + 1][x];   // Bottom-Left

            // Determine index
            let index = 0;
            if (v0 >= threshold) index |= 8;
            if (v1 >= threshold) index |= 4;
            if (v2 >= threshold) index |= 2;
            if (v3 >= threshold) index |= 1;

            if (index === 0 || index === 15) continue; // Fully outside or fully inside

            // Interpolation function
            const interp = (val1, val2, p1, p2) => {
                const range = val2 - val1;
                if (range === 0) return p1 + cellSize * 0.5;
                const t = (threshold - val1) / range;
                return p1 + t * (p2 - p1);
            };

            // Corner coordinates
            const x0 = originX + x * cellSize;
            const y0 = originY + y * cellSize;
            const x1 = x0 + cellSize;
            const y1 = y0 + cellSize;

            // Interpolated points on edges
            // Top edge (between v0 and v1)
            const pt0 = { x: interp(v0, v1, x0, x1), y: y0 };
            // Right edge (between v1 and v2)
            const pt1 = { x: x1, y: interp(v1, v2, y0, y1) };
            // Bottom edge (between v3 and v2) - Note: v3 is Left, v2 is Right
            const pt2 = { x: interp(v3, v2, x0, x1), y: y1 };
            // Left edge (between v0 and v3)
            const pt3 = { x: x0, y: interp(v0, v3, y0, y1) };

            // Add segments based on case
            // Using standard MS lookup
            switch (index) {
                case 1: segments.push([pt3, pt2]); break; // Bottom-Left
                case 2: segments.push([pt2, pt1]); break; // Bottom-Right
                case 3: segments.push([pt3, pt1]); break; // Bottom half
                case 4: segments.push([pt1, pt0]); break; // Top-Right
                case 5: segments.push([pt1, pt2], [pt3, pt0]); break; // Saddle 1
                case 6: segments.push([pt2, pt0]); break; // Right half
                case 7: segments.push([pt3, pt0]); break; // Top-Left empty
                case 8: segments.push([pt0, pt3]); break; // Top-Left
                case 9: segments.push([pt0, pt2]); break; // Vertical bar
                case 10: segments.push([pt0, pt1], [pt2, pt3]); break; // Saddle 2
                case 11: segments.push([pt0, pt1]); break; // Top-Right empty
                case 12: segments.push([pt1, pt3]); break; // Horizontal bar
                case 13: segments.push([pt1, pt2]); break; // Bottom-Right empty
                case 14: segments.push([pt2, pt3]); break; // Bottom-Left empty
                default: break;
            }
        }
    }

    // Stitch segments into paths
    return stitchSegments(segments);
}

function stitchSegments(segments) {
    if (segments.length === 0) return [];

    const paths = [];
    const epsilon = 0.01;

    // Naive stitching:
    // 1. Pick a segment
    // 2. Find another segment that starts where this one ends
    // 3. Repeat until loop closed or no match

    while (segments.length > 0) {
        let currentPath = [];
        // Start a new path with the first available segment
        let currentSegment = segments.pop();
        currentPath.push(currentSegment[0]);
        currentPath.push(currentSegment[1]);

        let tail = currentSegment[1];
        let found = true;
        let closed = false;

        while (found) {
            found = false;
            // Find a segment starting at 'tail'
            for (let i = 0; i < segments.length; i++) {
                const seg = segments[i];
                const head = seg[0];
                const segTail = seg[1];

                if (Math.abs(head.x - tail.x) < epsilon && Math.abs(head.y - tail.y) < epsilon) {
                    currentPath.push(segTail);
                    tail = segTail;
                    segments.splice(i, 1);
                    found = true;
                    break;
                } else if (Math.abs(segTail.x - tail.x) < epsilon && Math.abs(segTail.y - tail.y) < epsilon) {
                    // Reverse segment if needed
                    currentPath.push(head);
                    tail = head;
                    segments.splice(i, 1);
                    found = true;
                    break;
                }
            }

            // Check if closed
            if (Math.abs(tail.x - currentPath[0].x) < epsilon && Math.abs(tail.y - currentPath[0].y) < epsilon) {
                closed = true;
                found = false; // Stop searching, we are done with this loop
            }
        }

        // Simplification step could go here
        paths.push(currentPath);
    }

    return paths;
}
