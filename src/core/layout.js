/**
 * Applies auto-kerning to a list of Paper.js items to prevent overlap.
 * @param {Array<paper.Item>} items - The list of character items (usually paths or compound paths).
 * @param {number} strength - The intensity of the effect (1.0 = full correction).
 * @param {number} padding - Extra space to maintain between characters.
 */
/**
 * @deprecated Logic moved to Presets["Auto Kerning"]
 */
export function applyAutoKerning(items, strength = 1.0, padding = 0) {
    console.warn("applyAutoKerning is deprecated. Use the Auto Kerning lens instead.");
}
