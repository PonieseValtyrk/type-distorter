import { store } from './state/store.js';
import { initRenderer, requestDraw } from './render/renderer.js';
import { initInteraction } from './ui/interaction.js';
import { initPane } from './ui/pane.js';
import { loadFont, handleFontFile, handleFontFile2 } from './utils/font.js';
import { handleSvgImport } from './utils/export.js';
import { PaperRoundCorners } from './lib/PaperRoundCorners.js';

window.PaperRoundCorners = PaperRoundCorners;
window.store = store;
import { updateTextAsPath } from './utils/font.js';
window.updateTextAsPath = updateTextAsPath;
import { compileLensCode, compileLensUI } from './core/compiler.js';

window.onload = function () {
    paper.setup("canvas");

    // Compile lenses now that paper is ready
    store.lenses.forEach(l => {
        compileLensUI(l, null); // Initialize params headless
        compileLensCode(l);
    });

    document.getElementById("font-input").addEventListener("change", (e) => handleFontFile(e.target.files[0]));
    document.getElementById("font-input-2").addEventListener("change", (e) => handleFontFile2(e.target.files[0]));
    document.getElementById("file-input").addEventListener("change", (e) => handleSvgImport(e.target.files[0]));

    // Init store positions with Paper Points
    store.lenses.forEach((l, i) => {
        l.lensCenter = paper.view.center.clone();
        l.targetCenter = paper.view.center.clone();

        // Spread logic
        if (i === 0) l.targetCenter = l.targetCenter.subtract([200, 0]);
        if (i === 2) l.targetCenter = l.targetCenter.add([200, 0]);

        l.lensCenter = l.targetCenter.clone();
    });

    store.appState.contentPos = paper.view.center.clone();
    store.appState.targetContentPos = paper.view.center.clone();

    initRenderer();
    initInteraction();
    initPane();

    loadFont("https://cdnjs.cloudflare.com/ajax/libs/ink/3.1.10/fonts/Roboto/roboto-regular-webfont.ttf");

    requestDraw();
};
