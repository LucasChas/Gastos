import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import type { Category } from '../../domain/entities/Category';
import type { PaymentMethodType } from '../../domain/entities/PaymentMethod';
import { radius, useTheme, withAlpha } from '../theme/theme';

export type IconName = ComponentProps<typeof Feather>['name'];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useTheme();
  return <Feather name={name} size={size} color={color ?? colors.textPrimary} />;
}

/** Ícono por slug de categoría (el campo `icon` de la BD tiene prioridad si es un nombre válido). */
const CATEGORY_ICONS: Record<string, IconName> = {
  servicios: 'zap',
  luz: 'zap',
  agua: 'droplet',
  gas: 'wind',
  internet: 'wifi',
  supermercado: 'shopping-cart',
  tarjetas: 'credit-card',
  impuestos: 'file-text',
  hogar: 'tool',
  varios: 'package',
};

export function categoryIconName(category: Pick<Category, 'slug' | 'icon'> | null | undefined): IconName {
  if (category?.icon && category.icon in Feather.glyphMap) return category.icon as IconName;
  return (category && CATEGORY_ICONS[category.slug]) || 'tag';
}

export const PAYMENT_METHOD_ICONS: Record<PaymentMethodType, IconName> = {
  cash: 'dollar-sign',
  debit: 'credit-card',
  credit_card: 'credit-card',
  bank_transfer: 'repeat',
  digital_wallet: 'smartphone',
  other: 'more-horizontal',
};

/** Ícono de categoría dentro de un cuadrado redondeado teñido con el color de la categoría. */
export function CategoryBadge({
  category,
  size = 40,
}: {
  category: Pick<Category, 'slug' | 'icon' | 'color'> | null | undefined;
  size?: number;
}) {
  const { seriesColor, isDark } = useTheme();
  const color = seriesColor(category?.color);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size >= 36 ? radius.md : radius.sm,
        backgroundColor: withAlpha(color, isDark ? 0.18 : 0.12),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Feather name={categoryIconName(category)} size={Math.round(size * 0.45)} color={color} />
    </View>
  );
}
