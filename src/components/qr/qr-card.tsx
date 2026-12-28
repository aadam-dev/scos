import { QR_INKS, printWidth, qrLayout, type QrInk } from "@/lib/qr-image";

/** The code as it will be downloaded: always on white, whatever the theme. */
export function QrCard({ link, label, ink }: { link: string; label: string; ink: QrInk }) {
  const { d, size, text, font, height } = qrLayout(link, label);
  return (
    <figure className="grid justify-items-center gap-3">
      <svg viewBox={`0 0 ${size} ${height}`} role="img" aria-label={`QR code for ${link}`} className="w-full max-w-[17rem] rounded-card border border-line bg-white" data-qr={link}>
        <path d={d} fill={QR_INKS[ink].color} shapeRendering="crispEdges" />
        {text ? (
          <text x={size / 2} y={size + font * 0.35} textAnchor="middle" fontWeight={600} fontSize={font} fill={QR_INKS[ink].color}>
            {text}
          </text>
        ) : null}
      </svg>
      <figcaption className="text-center text-[0.8125rem] text-ink-3">
        Print it at least <span className="num">{printWidth(size)} cm</span> wide. For a poster read from 2 metres away, use 20 cm.
      </figcaption>
    </figure>
  );
}
