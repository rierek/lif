/** `source` with the task marker that starts at `from` (its `[`) switched: `[ ]` to `[x]`, `[x]` or `[X]` to `[ ]`. Nothing else changes. */
export const toggleTask = (source: string, from: number): string => source.slice(0, from + 1) + (source[from + 1] === ' ' ? 'x' : ' ') + source.slice(from + 2);
