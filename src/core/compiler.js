export function compileLensCode(lens) {
  try {
    const userFn = new Function(
      "point",
      "center",
      "radius",
      "strength",
      "paper",
      "custom1",
      "custom2",
      "normal",
      "item",
      "lensData",
      lens.code
    );

    // Test run to ensure runtime safety
    // We need 'paper' to be available.
    if (typeof paper === 'undefined') {
      throw new Error("Paper.js not initialized");
    }

    const dummyPoint = new paper.Point(0, 0);
    // Create a dummy item for safety check. A simple Path is safest.
    // We don't want to add it to the scene, so we don't insert it.
    const dummyItem = new paper.Path();
    dummyItem.data = {};

    // Pass params as part of lensData or separately? 
    // The signature was: item, lensData
    // We want access to 'lensData' which contains 'params'.

    const params = lens.params || {};
    const lensData = lens.effective || lens;
    // Ensure params are available on lensData if not already
    if (!lensData.params) lensData.params = params;

    userFn(dummyPoint, dummyPoint, 100, 1, paper, 0, 0, dummyPoint, dummyItem, lensData);

    // Clean up dummy item just in case
    dummyItem.remove();

    lens.transformFunction = userFn;
    return { ok: true };
  } catch (e) {
    console.error("Compilation failed", e);
    lens.transformFunction = null;
    return { ok: false, error: e.message };
  }
}

export function compileLensUI(lens, folder) {
  try {
    if (!lens.ui) return { ok: true };

    const uiFn = new Function(
      "folder",
      "params",
      "lens",
      lens.ui
    );

    // Ensure params object exists
    if (!lens.params) lens.params = {};

    // Headless mode support: if no folder is provided, use a mock
    // to allow the script to initialize lens.params without crashing.
    const mockFolder = {
      addBinding: () => ({ on: () => ({}) }),
      addBlade: () => ({ on: () => ({}) }),
      addFolder: () => mockFolder,
      addButton: () => ({ on: () => ({}) }),
    };

    uiFn(folder || mockFolder, lens.params, lens);

    return { ok: true };
  } catch (e) {
    console.error("UI Compilation failed", e);
    return { ok: false, error: e.message };
  }
}
