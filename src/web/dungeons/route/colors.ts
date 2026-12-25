/** The color of a pull on the map and in the list. Neighbors get colors far from each other. */
const createPullColor = (pull: number, light = 62, alpha = 1): string => `hsl(${(pull * 47 + 8) % 360} 78% ${light}% / ${alpha})`;

export { createPullColor };
