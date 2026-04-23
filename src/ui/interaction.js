import { store } from '../state/store.js';
import { groups, layers, requestDraw } from '../render/renderer.js';

let lensTool, drawTool, anchorTool;
let currentPath = null;
let anchorSegment = null;
let anchorHandle = null;

export function initInteraction() {
     setupLensTool();
     setupDrawTool();
     setupAnchorTool();

     // Global keys
     window.addEventListener("keydown", handleKeydown);

     // Default
     activateMode("lens");
}

function activateMode(mode) {
     // FSM Logic
     // Deactivate current effects if needed
     if (store.appState.isAnchorMode && mode !== "anchor") {
          store.appState.isAnchorMode = false;
          requestDraw(); // Updates source visibility
     }

     switch (mode) {
          case "lens":
               lensTool.activate();
               document.body.style.cursor = "crosshair";
               console.log("Mode: Lens");
               break;
          case "draw":
               drawTool.activate();
               document.body.style.cursor = "cell";
               console.log("Mode: Draw");
               break;
          case "anchor":
               store.appState.isAnchorMode = true;
               anchorTool.activate();
               document.body.style.cursor = "default";
               requestDraw();
               console.log("Mode: Anchor");
               break;
     }
}

function handleKeydown(e) {
     if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;

     const key = e.key.toLowerCase();

     if (key === "v") activateMode("draw");
     else if (key === "k") activateMode("lens");
     else if (key === "a") {
          // Toggle anchor mode
          if (store.appState.isAnchorMode) activateMode("lens");
          else activateMode("anchor");
     }
     else if (key === "c") {
          groups.custom.removeChildren();
          requestDraw();
          console.log("Cleared custom paths");
     }
     else if ((e.ctrlKey || e.metaKey) && key === "z") {
          const last = groups.custom.lastChild;
          if (last) {
               last.remove();
               requestDraw();
               console.log("Undo last path");
          }
     }
     else if (key >= "1" && key <= "9") {
          const index = parseInt(key) - 1;
          switchActiveLens(index);
     }
}

function switchActiveLens(index) {
     if (index >= 0 && index < store.lenses.length) {
          store.appState.activeLensIndex = index;
          // Refresh UI
          window.dispatchEvent(new CustomEvent('lens-changed'));
          requestDraw();
          console.log(`Switched to Lens ${index + 1}`);
     }
}

function setupLensTool() {
     lensTool = new paper.Tool();

     lensTool.onMouseDown = function (event) {
          store.appState.tapPressed = true;
          store.appState.tapLastPoint = event.point.clone(); // always capture for phantom system
          if (!store.appState.useGravity) {
               if (store.appState.fixedLensMode) {
                    store.appState.isInteracting = true;
                    store.appState.targetContentPos = event.point;
               } else {
                    const activeLens = store.activeLens;

                    if (store.appState.unifiedLensMovement) {
                         const delta = event.point.subtract(activeLens.targetCenter);
                         store.lenses.forEach(lens => {
                              if (lens !== activeLens) {
                                   lens.targetCenter = lens.targetCenter.add(delta);
                              }
                         });
                    }

                    activeLens.targetCenter = event.point;
                    store.appState.isInteracting = true;
               }
          }
     };

     lensTool.onMouseDrag = function (event) {
          if (store.appState.tapMode) {
               store.appState.tapLastPoint = event.point.clone();
          }
          if (!store.appState.useGravity) {
               if (store.appState.fixedLensMode) {
                    store.appState.targetContentPos = event.point;
               } else {
                    const activeLens = store.activeLens;

                    if (store.appState.unifiedLensMovement) {
                         const delta = event.point.subtract(activeLens.targetCenter);
                         store.lenses.forEach(lens => {
                              if (lens !== activeLens) {
                                   lens.targetCenter = lens.targetCenter.add(delta);
                              }
                         });
                    }

                    activeLens.targetCenter = event.point;
               }
               requestDraw();
          }
     };

     lensTool.onMouseUp = function () {
          store.appState.tapPressed = false;
          store.appState.isInteracting = false;
          requestDraw();
     };
}

function setupDrawTool() {
     drawTool = new paper.Tool();
     drawTool.minDistance = 5;

     drawTool.onMouseDown = function (event) {
          // Use feedback layer for temporary drawing
          layers.feedback.activate();

          currentPath = new paper.Path();
          currentPath.strokeColor = "#00ff00";
          currentPath.strokeWidth = 2;
          currentPath.add(event.point);

          layers.display.activate(); // Switch back context just in case
     };

     drawTool.onMouseDrag = function (event) {
          if (currentPath) currentPath.add(event.point);
     };

     drawTool.onMouseUp = function () {
          if (currentPath) {
               currentPath.simplify(10);

               const CLOSE_DIST = 18;
               if (currentPath.segments.length > 2) {
                    const first = currentPath.firstSegment.point;
                    const last = currentPath.lastSegment.point;
                    if (first.getDistance(last) < CLOSE_DIST) {
                         currentPath.closed = true;
                         currentPath.lastSegment.point = first.clone();
                    }
               }

               // Normalize to Content Space
               // contentOffset = contentPos - ViewCenter
               // StoredPos = DrawnPos - contentOffset

               const viewCenter = paper.view.center;
               const contentOffset = store.appState.contentPos.subtract(viewCenter);

               currentPath.translate(contentOffset.multiply(-1));

               // Move from feedback layer to source group
               groups.custom.addChild(currentPath);
               currentPath.strokeColor = "black";

               currentPath = null;
               requestDraw();
          }
     };
}

function setupAnchorTool() {
     anchorTool = new paper.Tool();

     anchorTool.onMouseDown = function (event) {
          if (!store.appState.isAnchorMode) return;

          const hitOptions = { segments: true, stroke: true, handles: true, tolerance: 6 };
          const hit = groups.original.hitTest(event.point, hitOptions) ||
               groups.custom.hitTest(event.point, hitOptions);

          console.log("Anchor hit:", hit ? hit.type : "none", "Modifiers:", event.modifiers);

          if (hit) {
               if (event.modifiers.shift) {
                    console.log("Shift click detected on", hit.type);
                    // Add anchor
                    if (hit.type === 'stroke') {
                         console.log("Attempting divideAt on", hit.item);
                         const newSeg = hit.item.divideAt(hit.location);
                         console.log("Result:", newSeg);
                         if (newSeg) anchorSegment = newSeg;
                    }
                    requestDraw();
                    return;
               }

               if (event.modifiers.control || event.modifiers.command) {
                    // Delete
                    if (hit.type === 'segment') {
                         hit.segment.remove();
                         requestDraw();
                    }
                    return;
               }

               // Drag prep
               if (hit.type === 'segment') {
                    anchorSegment = hit.segment;
                    anchorHandle = null;
               } else if (hit.type === 'handle-in') {
                    anchorHandle = hit.segment.handleIn;
                    anchorSegment = hit.segment;
               } else if (hit.type === 'handle-out') {
                    anchorHandle = hit.segment.handleOut;
                    anchorSegment = hit.segment;
               }
          } else {
               anchorSegment = null;
               anchorHandle = null;
          }
     };

     anchorTool.onMouseDrag = function (event) {
          if (anchorSegment) {
               if (anchorHandle) {
                    anchorHandle.x += event.delta.x;
                    anchorHandle.y += event.delta.y;
               } else {
                    anchorSegment.point = anchorSegment.point.add(event.delta);
               }
               requestDraw();
          }
     };

     anchorTool.onMouseUp = function () {
          // Keep selection logic if we had visual selection state
     };
}
