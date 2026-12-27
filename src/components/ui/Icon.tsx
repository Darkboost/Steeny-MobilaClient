import { memo } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { BRAND_ICONS, ICONS, type IconName, type IconShape } from '@/components/ui/icons';
import { SERVICE_ICONS, serviceKey } from '@/components/ui/serviceIcons';

export type { IconName };

interface GlyphProps {
  shape: IconShape & { box?: string };
  size: number;
  color: string;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
}

function Glyph({ shape, size, color, strokeWidth, style }: GlyphProps) {
  return (
    <Svg width={size} height={size} viewBox={shape.box ?? '0 0 24 24'} style={style}>
      {shape.fill ? <Path d={shape.fill} fill={color} /> : null}
      {shape.d ? (
        <Path
          d={shape.d}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth ?? shape.w ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </Svg>
  );
}

interface IconProps extends Omit<GlyphProps, 'shape'> {
  name: IconName;
}

const Icon = memo(function Icon({ name, ...props }: IconProps) {
  return <Glyph shape={ICONS[name]} {...props} />;
});

export default Icon;

/** Mark of a service a profile links to; unknown kinds get the link glyph. */
export const BrandIcon = memo(function BrandIcon({
  kind,
  ...props
}: Omit<GlyphProps, 'shape'> & { kind: string }) {
  const service = serviceKey(kind);
  if (!BRAND_ICONS[kind] && service) return <ServiceIcon name={kind} {...props} />;
  return <Glyph shape={BRAND_ICONS[kind] ?? BRAND_ICONS.custom} {...props} />;
});

interface ServiceIconProps {
  name?: string | null;
  size: number;
  /** Brand colour unless given. */
  color?: string;
  style?: StyleProp<ViewStyle>;
}

/** Mark of a music service, or nothing for a name the app does not know. */
export const ServiceIcon = memo(function ServiceIcon({ name, size, color, style }: ServiceIconProps) {
  const key = serviceKey(name);
  if (!key) return null;
  const icon: { box: string; color: string; path: string; evenOdd?: boolean } = SERVICE_ICONS[key];
  return (
    <Svg width={size} height={size} viewBox={icon.box} style={style}>
      <Path d={icon.path} fill={color ?? icon.color} fillRule={icon.evenOdd ? 'evenodd' : 'nonzero'} />
    </Svg>
  );
});
