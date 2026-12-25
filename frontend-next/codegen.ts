import type { CodegenConfig } from '@graphql-codegen/cli';

const output = (documents: string[]) => ({
  documents,
  plugins: [
    { add: { content: "import type { TypedDocumentNode as DocumentNode } from 'urql';\n" } },
    'typescript-operations',
    'typed-document-node'
  ],
  config: {
    enumType: 'native',
    scalars: { Time: 'string', Map: 'Record<string, unknown>' },
    skipTypename: true,
    declarationKind: 'type',
    documentNodeImport: '__PLACEHOLDER_DO_NOT_IMPORT__#TypedDocumentNode'
  }
});

// The server has introspection off: generate from the schema file.
// Four modules: a module's documents ship in the chunk of its first importer, so the writes (imported by lazy code only)
// and the queries of the saved views and of Waves get their own and stay out of the first load. All carry the shared fragments.
const config: CodegenConfig = {
  schema: '../internal/graph/schema.graphqls',
  generates: {
    'src/graphql/generated.ts': output(['src/graphql/fragments.graphql', 'src/graphql/operations.graphql']),
    'src/graphql/writes/generated.ts': output(['src/graphql/fragments.graphql', 'src/graphql/writes/operations.graphql']),
    'src/graphql/views/generated.ts': output(['src/graphql/fragments.graphql', 'src/graphql/views/operations.graphql']),
    'src/graphql/waves/generated.ts': output(['src/graphql/fragments.graphql', 'src/graphql/waves/operations.graphql'])
  },
  hooks: {
    afterOneFileWrite: ["perl -i -ne 'print unless /^import.*__PLACEHOLDER_DO_NOT_IMPORT__/'"]
  }
};

export default config;
