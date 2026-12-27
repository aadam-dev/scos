import { Path, Svg } from "@react-pdf/renderer";
import qrcode from "qrcode-generator";

/** The dark squares of a QR code as one drawing path, a unit per square, with the quiet border scanners need. */
export function qrPath(text: string, quiet = 4): { d: string; size: number } {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.isDark(y, x)) continue;
      let run = 1;
      while (x + run < n && qr.isDark(y, x + run)) run++;
      d += `M${x + quiet} ${y + quiet}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { d, size: n + quiet * 2 };
}

export function QrCode({ text, width }: { text: string; width: number }) {
  const { d, size } = qrPath(text);
  return (
    <Svg viewBox={`0 0 ${size} ${size}`} width={width} height={width}>
      <Path d={`M0 0h${size}v${size}h-${size}z`} fill="#ffffff" />
      <Path d={d} fill="#111418" />
    </Svg>
  );
}
