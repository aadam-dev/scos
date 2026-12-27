import { Path, Svg } from "@react-pdf/renderer";
import { qrPath } from "@/lib/qr";

export { qrPath };

export function QrCode({ text, width }: { text: string; width: number }) {
  const { d, size } = qrPath(text);
  return (
    <Svg viewBox={`0 0 ${size} ${size}`} width={width} height={width}>
      <Path d={`M0 0h${size}v${size}h-${size}z`} fill="#ffffff" />
      <Path d={d} fill="#111418" />
    </Svg>
  );
}
