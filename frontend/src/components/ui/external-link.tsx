type ExternalLinkProps = {
  /** The address of the page. */
  href: string;
  /** What the link opens. */
  children: string;
};

/** A link that leaves the app, such as a page of the documentation: it opens beside the app, as high as a control. */
export function ExternalLink({ href, children }: ExternalLinkProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-(--control-height) items-center self-start text-sm underline underline-offset-2 hover:decoration-2">
      {children}
    </a>
  );
}
