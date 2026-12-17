import type { CodegenConfig } from '@graphql-codegen/cli';

// The server has introspection off: generate from the schema file.
const config: CodegenConfig = {
  schema: '../internal/graph/schema.graphqls',
  documents: 'src/graphql/operations.graphql',
  generates: {
    'src/graphql/generated.ts': {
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
    }
  },
  hooks: {
    afterOneFileWrite: ["perl -i -ne 'print unless /^import.*__PLACEHOLDER_DO_NOT_IMPORT__/'"]
  }
};

export default config;
