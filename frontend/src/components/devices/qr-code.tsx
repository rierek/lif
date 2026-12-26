import { encode } from 'uqr';

type QrCodeProps = {
  /** The text the code holds, a link. */
  value: string;
  /** What the picture is, for those who cannot see it. */
  label: string;
};

/** A QR code, black on white in both themes, with the quiet zone of four modules a camera needs. */
export function QrCode({ value, label }: QrCodeProps) {
  const { size, data } = encode(value, { border: 4 });
  const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="aspect-square w-56 max-w-full rounded-md bg-qr-paper">
      <path d={path} className="fill-qr-ink" />
    </svg>
  );
}
