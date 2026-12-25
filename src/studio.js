// What all scenes share: the colours of the wall before a scene tints it, and the time of the floating. Change it here and it changes everywhere.
export const STUDIO = {
  floor: '#222325',       // the wall in the middle
  far: '#17181a',         // the wall at the rim, also the colour of the page before anything is drawn
  line: '#3b3c3f',        // hairlines between its tiles
  lineStrength: 0.55,     // 0 hides them
  vignette: 0.8,          // brightness in the corners
  hover: { period: 6.5 }, // seconds for one rise and fall
};
