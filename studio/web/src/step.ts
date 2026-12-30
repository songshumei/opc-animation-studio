/** Episode frames (30 fps) per frame of the preview. It was 2 (15 fps) until 2026-12-30: people moving looked jerky.
 *  A computer that cannot keep up leaves frames out by itself. (Its own file: the player is loaded late.) */
export const STEP: number = 1;
