import { describe, expect, it } from 'vitest';
import { shippedNonProduct } from './shipped-module-guard';

const chunk = (...moduleIds: string[]) => ({ fileName: 'index.js', moduleIds });

describe('shippedNonProduct', () => {
  it.each([
    ['a stories module', '/app/src/routes/items.stories.tsx'],
    ['a testing module', '/app/src/testing/fake-client.ts'],
    ['a design module', '/app/src/design/foundations/specimen.tsx'],
    ['a scoped Storybook package', '/app/node_modules/.pnpm/@storybook+react@10/node_modules/@storybook/react/dist/index.js'],
    ['storybook/test', '/app/node_modules/.pnpm/storybook@10/node_modules/storybook/dist/test/index.js'],
    ['a Vitest package', '/app/node_modules/@vitest/expect/dist/index.js'],
    ['a Testing Library package', '/app/node_modules/@testing-library/dom/dist/index.js']
  ])('fails a chunk with %s', (_name, id) => {
    expect(shippedNonProduct([chunk('/app/src/main.tsx', id)])).toEqual([`index.js contains ${id}`]);
  });

  it('passes a plain app chunk', () => {
    const ids = ['/app/src/main.tsx', '/app/src/lib/storybook-link.ts', '/app/src/components/shell/shell.tsx', '/app/node_modules/react/index.js', '/app/node_modules/.pnpm/vitest-like@1/node_modules/vitest-like/a.js'];
    expect(shippedNonProduct([chunk(...ids)])).toEqual([]);
  });
});
