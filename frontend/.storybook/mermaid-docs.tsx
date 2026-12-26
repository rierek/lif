import type { ComponentProps } from 'react';
import { MermaidDiagram } from '@/components/markdown/markdown-mermaid';

const LABELS = { loading: 'Drawing the diagram', error: 'The diagram cannot be read' };

/**
 * The `code` of MDX pages: a ```mermaid fence (the generated composition diagrams, scripts/gen-composition.mjs) draws as a
 * diagram with the FEK MermaidDiagram, in the page's theme; any other code keeps its rendering.
 */
export function MdxCode({ className = '', children, ...props }: ComponentProps<'code'>) {
  if (/\blanguage-mermaid\b/.test(className)) return <MermaidDiagram source={String(children).replace(/\n$/, '')} labels={LABELS} />;
  return (
    <code className={className} {...props}>
      {children}
    </code>
  );
}
