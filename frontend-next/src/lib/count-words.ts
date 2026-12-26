/** "3 errors, 1 warning": the counts of the integrity report in words, a kind with 0 left out. A module of its own: the navigation is in the first load. */
export function countWords(errors: number, warnings: number): string {
  const count = (n: number, word: string) => (n ? [`${n} ${word}${n === 1 ? '' : 's'}`] : []);
  return [...count(errors, 'error'), ...count(warnings, 'warning')].join(', ');
}
