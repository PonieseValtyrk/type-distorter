import { store } from '../state/store.js';
import { processPipelineItem } from './pipeline.js';

let cachedSourceGrid = null;
let lastViewSize = null;

function createSourceGrid(viewBounds) {
    const group = new paper.Group();
    const gridSize = store.appState.gridSize || 50;
    
    // Expand bounds slightly to cover distortions
    const bounds = viewBounds.expand(200);
    
    const startX = Math.floor(bounds.left / gridSize) * gridSize;
    const endX = bounds.right;
    const startY = Math.floor(bounds.top / gridSize) * gridSize;
    const endY = bounds.bottom;

    // Horizontal lines
    for (let y = startY; y < endY; y += gridSize) {
        const line = new paper.Path();
        for (let x = startX; x <= endX; x += gridSize) {
             line.add(new paper.Point(x, y));
        }
        group.addChild(line);
    }

    // Vertical lines
    for (let x = startX; x <= endX; x += gridSize) {
        const line = new paper.Path();
        for (let y = startY; y <= endY; y += gridSize) {
             line.add(new paper.Point(x, y));
        }
        group.addChild(line);
    }
    
    // Detach from scene immediately
    group.remove();
    return group;
}

export function renderGrid(displayLayer, lenses, viewCenter) {
    if (!store.appState.showGrid) return;

    // Check if we need to regenerate source grid (resize)
    // Note: paper.view.size might be float, simple equality check is risky but paper.Size.equals handles epsilon?
    // Let's rely on basic check.
    const currentViewSize = paper.view.size;
    if (!cachedSourceGrid || !lastViewSize || !lastViewSize.equals(currentViewSize)) {
         // if (cachedSourceGrid) cachedSourceGrid.remove(); // Already removed
         cachedSourceGrid = createSourceGrid(paper.view.bounds);
         lastViewSize = currentViewSize.clone();
    }
    
    // For grid, we might want to disable adaptive behavior or lower quality for performance
    // Currently processPipelineItem uses global store settings. 
    // Optimization opportunity: Override config in pipeline for specific calls.
    // For now, standard processing.
    
    const distortedGrid = processPipelineItem(cachedSourceGrid, lenses, viewCenter);
    
    if (distortedGrid) {
         distortedGrid.strokeWidth = 0.5;
         if (store.appState.strokeMode === "custom") {
              distortedGrid.strokeColor = store.appState.strokeColor;
         } else {
              distortedGrid.strokeColor = new paper.Color(0, 0, 0, 0.1);
         }
         distortedGrid.fillColor = null;
         
         displayLayer.addChild(distortedGrid);
         distortedGrid.sendToBack();
    }
}
