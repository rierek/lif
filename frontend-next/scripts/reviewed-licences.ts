// Licence texts for shipped packages that do not bring their own (or name no licence in package.json), each read and checked by a
// person. An entry holds for one version: after an update the build fails until the new one is looked at.
// The files in licence-texts/ are copies from the source named in `from`.
import { readFileSync } from 'node:fs';

export type Reviewed = Record<string, { licence: string; from: string; text?: string; bundledIn?: string }>;

const copy = (file: string) => readFileSync(new URL(`./licence-texts/${file}`, import.meta.url), 'utf8').trim();

// `@mermaid-js/parser` and `mermaid` publish files that hold these packages: their source maps name them, they are not installed.
const chevrotain = { licence: 'Apache-2.0', from: 'npm chevrotain@11.1.2, LICENSE.txt (the same file in its @chevrotain packages)', text: copy('chevrotain-11.1.2.txt') };
const lsp = { licence: 'MIT', from: 'npm vscode-jsonrpc@8.2.0, License.txt (the same file in its sister packages)', text: copy('vscode-languageserver-node.txt') };

export const REVIEWED: Reviewed = {
  '@chevrotain/gast@11.1.2': chevrotain,
  '@chevrotain/regexp-to-ast@11.1.2': chevrotain,
  '@chevrotain/utils@11.1.2': chevrotain,
  'chevrotain@11.1.2': chevrotain,
  'chevrotain-allstar@0.3.1': { licence: 'MIT', from: 'npm chevrotain-allstar@0.3.1, LICENSE', text: copy('chevrotain-allstar-0.3.1.txt') },
  'js-yaml@4.3.0': { licence: 'MIT', from: 'npm js-yaml@4.3.0, LICENSE', text: copy('js-yaml-4.3.0.txt') },
  'langium@4.2.1': { licence: 'MIT', from: 'npm langium@4.2.1, LICENSE', text: copy('langium-4.2.1.txt') },
  'lodash-es@4.17.23': { licence: 'MIT', from: 'npm lodash-es@4.17.23, LICENSE', text: copy('lodash-es-4.17.23.txt') },
  'vscode-jsonrpc@8.2.0': lsp,
  'vscode-languageserver-protocol@3.17.5': lsp,
  'vscode-languageserver-textdocument@1.0.12': lsp,
  'vscode-languageserver-types@3.17.5': lsp,
  // Inside the build of vscode-uri, whose source map names no version.
  'path-browserify@unknown': { licence: 'MIT', from: 'npm path-browserify@1.0.1, LICENSE', text: copy('path-browserify.txt') },
  // In the parser's files (langium needs it), but its source map shows only its own build ("webpack://LIB"), not its name.
  'vscode-uri@3.1.0': { licence: 'MIT', from: 'npm vscode-uri@3.1.0, LICENSE.md', text: copy('vscode-uri-3.1.0.txt'), bundledIn: '@mermaid-js/parser@1.2.1' },
  // Installed packages.
  'fastdom@1.0.12': { licence: 'MIT', from: 'npm fastdom@1.0.12, README.md, section "License"', text: copy('fastdom-1.0.12.txt') },
  'khroma@2.1.0': { licence: 'MIT', from: 'npm khroma@2.1.0, license (package.json names none)' },
  'react-compiler-runtime@1.0.0': { licence: 'MIT', from: 'github.com/facebook/react, LICENSE (the copy of npm react)', text: copy('react-compiler-runtime-1.0.0.txt') }
};
