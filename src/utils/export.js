import { store } from '../state/store.js';
import { groups, layers, requestDraw } from '../render/renderer.js';
import { processPipelineItem } from '../render/pipeline.js';
import { recursiveAddDebug } from '../render/debug.js';
import { getGlyphItem } from './font.js';

// Helper to clone lenses and shift them based on a reference offset.
// This preserves the relative position of lenses to the text center when we move the text to viewCenter.

function safeCloneParams(params) {
     if (!params) return {};
     const cloned = {};
     for (const key in params) {
          // Keep references for known complex objects to avoid cyclic errors
          if (['targetFontObject', 'fontObject', 'targetVariation', 'originalFont'].includes(key)) {
               cloned[key] = params[key];
          } else {
               try {
                    cloned[key] = JSON.parse(JSON.stringify(params[key]));
               } catch (e) {
                    cloned[key] = params[key];
               }
          }
     }
     return cloned;
}

function getRelativelyPositionedLenses(lenses, origin, target) {
     const shift = target.subtract(origin);
     return lenses.map(lens => {
          const newCenter = lens.lensCenter.add(shift);

          let clonedEffective = {};
          try {
               clonedEffective = JSON.parse(JSON.stringify(lens.effective || {}));
          } catch (e) {
               // Fallback manually if effective contains cyclic references (likely in params)
               const eff = lens.effective || {};
               for (const key in eff) {
                    if (key === 'params') {
                         clonedEffective.params = safeCloneParams(eff.params);
                    } else {
                         try {
                              clonedEffective[key] = JSON.parse(JSON.stringify(eff[key]));
                         } catch (err) {
                              clonedEffective[key] = eff[key];
                         }
                    }
               }
          }

          // Deep clone lens to avoid side effects
          const cloned = {
               ...lens,
               lensCenter: newCenter,
               params: safeCloneParams(lens.params),
               effective: clonedEffective
          };

          // Ensure effective.params is set if not already
          if (!cloned.effective.params) cloned.effective.params = { ...cloned.params };

          return cloned;
     });
}

function withExportContext(callback) {
     const prevDisplayVisible = layers.display.visible;
     const prevSrcVisible = layers.src.visible;

     layers.display.visible = false;
     layers.src.visible = false;

     const exportLayer = new paper.Layer();
     exportLayer.name = "export-layer";
     exportLayer.activate();

     try {
          const svgString = callback(exportLayer);
          exportLayer.remove();

          // Restore
          layers.display.visible = prevDisplayVisible;
          layers.src.visible = prevSrcVisible;
          layers.display.activate();

          return svgString;
     } catch (e) {
          console.error("Export failed", e);
          exportLayer.remove();
          layers.display.visible = prevDisplayVisible;
          layers.src.visible = prevSrcVisible;
          layers.display.activate();
          return null;
     }
}

function downloadSVG(svgString, filename) {
     if (!svgString) return;
     const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
     const link = document.createElement("a");
     link.href = URL.createObjectURL(blob);
     link.download = filename;
     document.body.appendChild(link);
     link.click();
     document.body.removeChild(link);
}

export function triggerExport() {
     const guides = paper.project.getItems({ name: "helper-guide" });
     guides.forEach(i => i.visible = false);

     const svgString = paper.project.exportSVG({
          asString: true,
          bounds: "content",
          matrix: new paper.Matrix()
     });

     guides.forEach(i => i.visible = true);
     downloadSVG(svgString, `distort_${Date.now()}.svg`);
}

export function exportTypeSpecimen() {
     if (!store.appState.fontObject) {
          alert("请先加载字体文件 (Load Font File) 才能生成样张。");
          return;
     }

     const svgString = withExportContext((exportLayer) => {
          const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+{}|:<>?-=[]\\;',./";
          const batchGroup = new paper.Group();
          const fontSize = store.appState.fontSize;
          const spacingX = fontSize * 1.5;
          const spacingY = fontSize * 2.0;
          let col = 0, row = 0;
          const cols = 10;
          const viewCenter = paper.view.center;


          // Determine the "Center of the Composition" to treat as origin
          // We use the original group's center if available, otherwise view center.
          // This assumes the user centered their design roughly around the text.
          let origin = paper.view.center;
          if (groups.original && groups.original.bounds && !groups.original.bounds.isEmpty()) {
               origin = groups.original.bounds.center;
          }

          // We want to shift lenses so their position relative to 'origin' is maintained relative to 'viewCenter'
          const relativeLenses = getRelativelyPositionedLenses(store.lenses, origin, viewCenter);

          const activeLens = store.activeLens;
          const font2 = activeLens && activeLens.params ? activeLens.params.targetFontObject : null;
          const targetVariation = activeLens && activeLens.params ? activeLens.params.targetVariation : null;
          const currentVariation = store.appState.currentVariation;

          for (let i = 0; i < charset.length; i++) {
               const char = charset[i];
               const tempItem = getGlyphItem(char, store.appState.fontObject, fontSize, currentVariation);

               if (!tempItem) continue;
               tempItem.fillColor = "black";

               // --- Interpolation Target Support ---
               const targetItem = font2
                    ? getGlyphItem(char, font2, fontSize)
                    : (targetVariation ? getGlyphItem(char, store.appState.fontObject, fontSize, targetVariation) : null);

               if (targetItem) {
                    targetItem.visible = false;
                    tempItem.data = tempItem.data || {};
                    tempItem.data.target = targetItem;

                    // Compute layout offset if variations change width
                    // (Simplified for specimen: we usually center them individually anyway)
                    tempItem.data.targetLayoutOffset = new paper.Point(0, 0);

                    // Propagate to children if CompoundPath
                    if (tempItem.children && targetItem.children && tempItem.children.length === targetItem.children.length) {
                         for (let k = 0; k < tempItem.children.length; k++) {
                              tempItem.children[k].data = tempItem.children[k].data || {};
                              tempItem.children[k].data.target = targetItem.children[k];
                         }
                    }
               }
               // ------------------------------------

               const charWrapper = new paper.Group();

               const originalPos = tempItem.position;
               // Ensure centered if no target logic ran
               if (tempItem.position.getDistance(viewCenter) > 0.1) {
                    tempItem.position = viewCenter;
               }

               const result = processPipelineItem(tempItem, relativeLenses, viewCenter); // Use relative lenses

               tempItem.remove();

               if (result) {
                    charWrapper.addChild(result);

                    if (store.appState.showDebug) {
                         recursiveAddDebug(result, { targetGroup: charWrapper, mode: 'export' });
                    }

                    charWrapper.bounds.center = new paper.Point(col * spacingX, row * spacingY);
                    batchGroup.addChild(charWrapper);
               }

               col++;
               if (col >= cols) { col = 0; row++; }
          }

          exportLayer.addChild(batchGroup);
          return paper.project.exportSVG({ asString: true, bounds: "content", matrix: new paper.Matrix() });
     });

     downloadSVG(svgString, `specimen_${store.activeLens.algo}_${Date.now()}.svg`);
}

export function handleSvgImport(file) {
     if (!file) return;
     const reader = new FileReader();
     reader.onload = function (event) {
          paper.project.importSVG(event.target.result, {
               expandShapes: true,
               insert: false,
               onLoad: function (item) {
                    groups.original.removeChildren();
                    if (item.children) {
                         const kids = item.removeChildren();
                         for (let k = 0; k < kids.length; k++) {
                              kids[k].data = kids[k].data || {};
                              kids[k].data.originalStyle = {
                                   fillColor: kids[k].fillColor,
                                   strokeColor: kids[k].strokeColor
                              };
                              groups.original.addChild(kids[k]);
                         }
                    } else {
                         item.data = item.data || {};
                         item.data.originalStyle = {
                              fillColor: item.fillColor,
                              strokeColor: item.strokeColor
                         };
                         groups.original.addChild(item);
                    }
                    groups.original.fitBounds(paper.view.bounds.scale(0.7));
                    requestDraw();
               }
          });
     };
     reader.readAsText(file);
}

export function exportParameterMatrix() {
     const activeLens = store.activeLens;
     const originalR = activeLens.params.radius !== undefined ? activeLens.params.radius : 400;
     const originalS = activeLens.params.strength !== undefined ? activeLens.params.strength : 1;

     const activeIndex = store.lenses.indexOf(activeLens);

     // Determine Origin
     let origin = paper.view.center;
     if (groups.original && groups.original.bounds && !groups.original.bounds.isEmpty()) {
          origin = groups.original.bounds.center;
     }

     const relativeLenses = getRelativelyPositionedLenses(store.lenses, origin, paper.view.center);
     const targetLens = relativeLenses[activeIndex]; // This is the lens we will modulate

     const svgString = withExportContext((exportLayer) => {
          const matrixGroup = new paper.Group();
          const itemBounds = groups.original.bounds;
          const w = itemBounds.width || 100;
          const h = itemBounds.height || 100;
          const spacingX = w * 1.5 + 50;
          const spacingY = h * 1.5 + 50;

          const cols = 8;
          const rows = 8;
          const viewCenter = paper.view.center;

          for (let r = 0; r < rows; r++) {
               for (let c = 0; c < cols; c++) {
                    if (targetLens) {
                         const rVal = (c / (cols - 1)) * originalR;
                         const sVal = (r / (rows - 1)) * originalS;

                         // TargetLens is a clone from getRelativelyPositionedLenses
                         targetLens.params.radius = rVal;
                         targetLens.params.strength = sVal;

                         // Also update effective so math.js picks it up
                         targetLens.effective.radius = rVal;
                         targetLens.effective.strength = sVal;
                         if (!targetLens.effective.params) targetLens.effective.params = {};
                         targetLens.effective.params.radius = rVal;
                         targetLens.effective.params.strength = sVal;
                    }

                    const cellWrapper = new paper.Group();

                    // Use Centered Lenses for processing
                    groups.original.children.forEach(child => {
                         // Calculate offset to move child to viewCenter
                         // sourceItem.position + offset = viewCenter => offset = viewCenter - sourceItem.position
                         const offset = viewCenter.subtract(child.position);

                         const result = processPipelineItem(child, relativeLenses, viewCenter, offset);
                         if (result) {
                              cellWrapper.addChild(result);
                              if (store.appState.showDebug) {
                                   recursiveAddDebug(result, { targetGroup: cellWrapper, mode: 'export' });
                              }
                         }
                    });

                    if (!cellWrapper.isEmpty()) {
                         // Center the result in the grid cell
                         cellWrapper.bounds.center = new paper.Point(c * spacingX, r * spacingY);
                         matrixGroup.addChild(cellWrapper);
                    }
               }
          }

          exportLayer.addChild(matrixGroup);
          return paper.project.exportSVG({ asString: true, bounds: "content", matrix: new paper.Matrix() });
     });

     // Cloned lenses were used for modulation, so original state remains intact

     downloadSVG(svgString, `matrix_${activeLens.algo}_${Date.now()}.svg`);
}
