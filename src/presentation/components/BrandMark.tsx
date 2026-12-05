import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/** Logo de Cuentas Claras: casa con tilde sobre degradé índigo (igual que el ícono de la app). */
export function BrandMark({ size = 64 }: { size?: number }) {
  const g = size * 0.58;
  const offset = (size - g) / 2;
  const k = g / 64;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} accessibilityLabel="Cuentas Claras">
      <Defs>
        <LinearGradient id="brand" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#4F46E5" />
          <Stop offset="1" stopColor="#7C3AED" />
        </LinearGradient>
      </Defs>
      <Rect width={size} height={size} rx={size * 0.225} fill="url(#brand)" />
      <Path
        d="M10 30 L32 12 L54 30 V52 a2 2 0 0 1-2 2 H12 a2 2 0 0 1-2-2 Z"
        transform={`translate(${offset} ${offset}) scale(${k})`}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={5}
        strokeLinejoin="round"
      />
      <Path
        d="M21 37 l8 8 l14-15"
        transform={`translate(${offset} ${offset}) scale(${k})`}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
