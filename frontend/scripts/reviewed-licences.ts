// What licences.txt cannot take from an installed package, each entry read and checked by a person:
//   - a package that brings no licence text, or names no licence in package.json;
//   - a package, or code of another author, inside a published file of a package (`bundledIn`);
//   - code of another author in the sources of this app (`inSources`).
// An entry holds for the version it names. One that matches nothing that ships fails the build: look again, then change or delete it.
// The files in licence-texts/ are copies from the source named in `from`.
import { readFileSync } from 'node:fs';

export type Reviewed = Record<string, { licence: string; from: string; text?: string; bundledIn?: string; inSources?: boolean }>;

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
  'path-browserify@unknown': { licence: 'MIT', from: 'npm path-browserify@1.0.1, LICENSE', text: copy('path-browserify.txt'), bundledIn: '@mermaid-js/parser@1.2.1' },
  // In the parser's files (langium needs it), but its source map shows only its own build ("webpack://LIB"), not its name.
  'vscode-uri@3.1.0': { licence: 'MIT', from: 'npm vscode-uri@3.1.0, LICENSE.md', text: copy('vscode-uri-3.1.0.txt'), bundledIn: '@mermaid-js/parser@1.2.1' },
  // Packages built into a published file that has no source map.
  'fmin@0.0.4': { licence: 'BSD-3-Clause', from: 'npm fmin@0.0.4, LICENSE', text: copy('fmin-0.0.4.txt'), bundledIn: '@upsetjs/venn.js@2.0.0' },
  'internmap@2.0.3': { licence: 'ISC', from: 'npm internmap@2.0.3, LICENSE', text: copy('internmap-2.0.3.txt'), bundledIn: 'd3-array@3.2.5' },
  'hachure-fill@0.5.2': { licence: 'MIT', from: 'npm hachure-fill@0.5.2, LICENSE', text: copy('hachure-fill-0.5.2.txt'), bundledIn: 'roughjs@4.6.6' },
  'path-data-parser@0.1.0': { licence: 'MIT', from: 'npm path-data-parser@0.1.0, LICENSE', text: copy('path-data-parser-0.1.0.txt'), bundledIn: 'roughjs@4.6.6' },
  'points-on-curve@0.2.0': { licence: 'MIT', from: 'npm points-on-curve@0.2.0, LICENSE', text: copy('points-on-curve-0.2.0.txt'), bundledIn: 'roughjs@4.6.6' },
  'points-on-path@0.2.1': { licence: 'MIT', from: 'npm points-on-path@0.2.1, LICENSE', text: copy('points-on-path-0.2.1.txt'), bundledIn: 'roughjs@4.6.6' },
  // cytoscape builds its devDependencies into its file; the version is the one its package.json asks for.
  'heap@0.2.7': { licence: 'MIT', from: 'npm heap@0.2.7, LICENSE, with the author of its package.json', text: copy('heap-0.2.7.txt'), bundledIn: 'cytoscape@3.35.1' },
  'lodash@4.17.21': { licence: 'MIT', from: 'npm lodash@4.17.21, LICENSE', text: copy('lodash-4.17.21.txt'), bundledIn: 'cytoscape@3.35.1' },
  'gl-matrix@3.4.3': { licence: 'MIT', from: 'npm gl-matrix@3.4.3, LICENSE.md', text: copy('gl-matrix-3.4.3.txt'), bundledIn: 'cytoscape@3.35.1' },
  'Babel helpers in cytoscape': { licence: 'MIT', from: 'npm @babel/helpers, LICENSE', text: copy('babel-helpers.txt'), bundledIn: 'cytoscape@3.35.1' },
  // Code of another author copied into a package, whose notice the package's licence file does not repeat (the build strips comments).
  'Brotli decoder by Google': { licence: 'MIT', from: 'github.com/google/brotli, LICENSE', text: copy('brotli.txt'), bundledIn: 'pdfjs-dist@6.5.438' },
  'Bezier curve generator by Gaetan Renaudeau': { licence: 'MIT', from: 'npm bezier-easing, LICENSE', text: copy('bezier-easing.txt'), bundledIn: 'cytoscape@3.35.1' },
  'Spring physics from Framer.js by Koen Bok': { licence: 'MIT', from: 'github.com/koenbok/Framer, LICENSE', text: copy('framer.txt'), bundledIn: 'cytoscape@3.35.1' },
  'Thenable by Ralf S. Engelschall': { licence: 'MIT', from: 'the comment in cytoscape.esm.mjs, with the MIT terms', text: copy('thenable.txt'), bundledIn: 'cytoscape@3.35.1' },
  'Event object from jQuery': { licence: 'MIT', from: 'npm jquery, LICENSE.txt', text: copy('jquery.txt'), bundledIn: 'cytoscape@3.35.1' },
  'quickselect by Vladimir Agafonkin': { licence: 'ISC', from: 'npm quickselect@2.0.0, LICENSE', text: copy('quickselect-2.0.0.txt'), bundledIn: 'd3-array@3.2.5' },
  'Babel helpers and regenerator-runtime': { licence: 'MIT', from: 'npm @babel/helpers, LICENSE', text: copy('babel-helpers.txt'), bundledIn: 'dompurify@3.5.1' },
  'qss by Luke Edwards': { licence: 'MIT', from: 'npm qss, license.md', text: copy('qss.txt'), bundledIn: '@tanstack/router-core@1.172.0' },
  'clsx code by Luke Edwards': { licence: 'MIT', from: 'npm clsx, license', text: copy('clsx.txt'), bundledIn: 'tailwind-merge@3.7.3' },
  'JamaJS singular value decomposition': { licence: 'Apache-2.0', from: 'the comment in layout-base.js, with the Apache terms', text: copy('jamajs.txt'), bundledIn: 'layout-base@2.0.1' },
  // Copied into src/.
  'shadcn/ui registry components': { licence: 'MIT', from: 'npm shadcn@4.24.1, LICENSE.md', text: copy('shadcn.txt'), inSources: true },
  'Catppuccin colours': { licence: 'MIT', from: 'npm @catppuccin/palette, LICENSE', text: copy('catppuccin.txt'), inSources: true },
  // Installed packages.
  'fastdom@1.0.12': { licence: 'MIT', from: 'npm fastdom@1.0.12, README.md, section "License"', text: copy('fastdom-1.0.12.txt') },
  'khroma@2.1.0': { licence: 'MIT', from: 'npm khroma@2.1.0, license (package.json names none)' },
  'react-compiler-runtime@1.0.0': { licence: 'MIT', from: 'github.com/facebook/react, LICENSE (the copy of npm react)', text: copy('react-compiler-runtime-1.0.0.txt') }
};
