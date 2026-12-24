/** Orders versions of the game, such as `1.60.1.71619`, from old to new. */
const compareBuilds = (first: string, second: string): number => first.localeCompare(second, 'en', { numeric: true });

export { compareBuilds };
