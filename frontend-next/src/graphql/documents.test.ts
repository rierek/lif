import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Kind, parse, type FieldNode, type OperationDefinitionNode } from 'graphql';
import { expect, it } from 'vitest';

const src = join(__dirname, '..');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

/**
 * Every root field the UI may send. Item class only: reading items and their enums, writing items, the item feed, the saved views.
 * Worktree, agent, terminal, file-change and editor operations are absent on purpose; a new root field needs a line here,
 * made on purpose.
 */
const ALLOWED = {
  query: ['item', 'items', 'itemIds', 'statuses', 'types', 'priorities', 'createDefaults', 'views', 'trashedItems', 'extraKeys', 'copyText', 'waves', 'projectName', 'idPrefixes', 'integrity'],
  /** Each with the way it carries `ifMatch`: an argument of its own, or a field of the input. `updateItems` takes one `input` with it per change (the `changes` argument). `createItem` takes none. `deleteItem` takes it as an argument. The two trash verbs take none: a restore names an ID in the trash (no file to compare) and emptying is global. */
  mutation: {
    updateItem: 'input',
    updateItems: 'changes',
    createItem: 'none',
    completeItem: 'argument',
    scrapItem: 'argument',
    deleteItem: 'argument',
    setParent: 'argument',
    placeItem: 'argument',
    addBlocking: 'argument',
    removeBlocking: 'argument',
    addBlockedBy: 'argument',
    removeBlockedBy: 'argument',
    setViews: 'argument',
    restoreItem: 'none',
    emptyTrash: 'none'
  },
  subscription: ['itemChanged', 'itemIdsChanged', 'itemCountsChanged', 'progressChanged', 'integrityChanged']
} as const;

const documents = files(src).filter((f) => f.endsWith('.graphql'));
const operations = documents.flatMap((file) =>
  parse(readFileSync(file, 'utf-8')).definitions.filter((d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION)
);
const rootFields = (op: OperationDefinitionNode): FieldNode[] =>
  op.selectionSet.selections.filter((s): s is FieldNode => s.kind === Kind.FIELD);

it('finds the documents of the app', () => {
  expect(documents.length).toBeGreaterThan(0);
  expect(operations.map((o) => o.operation)).toEqual(expect.arrayContaining(['query', 'mutation', 'subscription']));
});

it('sends only item-class root fields', () => {
  for (const op of operations) {
    for (const field of rootFields(op)) {
      const allowed = op.operation === 'mutation' ? Object.keys(ALLOWED.mutation) : ALLOWED[op.operation];
      expect(allowed, `${op.name?.value}: ${op.operation} { ${field.name.value} }`).toContain(field.name.value);
    }
  }
});

it('sends every mutation with an ifMatch', () => {
  for (const op of operations.filter((o) => o.operation === 'mutation')) {
    for (const field of rootFields(op)) {
      const how = ALLOWED.mutation[field.name.value as keyof typeof ALLOWED.mutation];
      if (how === 'none') continue;
      if (how === 'argument') {
        const arg = field.arguments?.find((a) => a.name.value === 'ifMatch');
        expect(arg, `${op.name?.value} passes no ifMatch`).toBeDefined();
        // `$ifMatch: String!`: the document cannot be sent without a value.
        const variable = op.variableDefinitions?.find((v) => v.variable.name.value === 'ifMatch');
        expect(variable?.type.kind, `${op.name?.value}: $ifMatch must be required`).toBe(Kind.NON_NULL_TYPE);
      } else {
        // The input type carries it; the mutator adds it and mutate.test.ts fails when it does not.
        expect(field.arguments?.some((a) => a.name.value === how), `${op.name?.value} (${field.name.value}) is not an allowed mutation`).toBe(true);
      }
    }
  }
});

// The production build has no GraphQL parser (vite.config.ts), so a string document would only fail there.
const INLINE_DOCUMENT = /\bgql\s*[`(]|\bgraphql\s*\(\s*[`'"]/;
// The string must open like a document (`{`, an operation keyword): `query: '?raw'` of an asset import is none.
const OPENS = "[`'\"]\\s*(?:\\{|(?:query|mutation|subscription|fragment)\\b)";
const STRING_DOCUMENT = new RegExp(`\\b(?:query|mutation|subscription)\\s*:\\s*${OPENS}|\\.(?:query|mutation|subscription)\\(\\s*${OPENS}`);

it('keeps documents out of the code: they live in .graphql files only', () => {
  const code = files(src).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('generated.ts'));
  for (const file of code) {
    const text = readFileSync(file, 'utf-8');
    expect(text, file).not.toMatch(INLINE_DOCUMENT);
    expect(text, file).not.toMatch(STRING_DOCUMENT);
  }
});

it('recognises a string document handed to urql', () => {
  expect("client.query('{ items { id } }', {})").toMatch(STRING_DOCUMENT);
  expect('client.mutation(`mutation { x }`, {})').toMatch(STRING_DOCUMENT);
  expect("useQuery({ query: '{ items { id } }' })").toMatch(STRING_DOCUMENT);
  expect('client.query(ItemBodyDocument, {})').not.toMatch(STRING_DOCUMENT);
  expect('useQuery({ query: ItemBodyDocument })').not.toMatch(STRING_DOCUMENT);
});
