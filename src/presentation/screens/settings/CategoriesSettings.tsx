import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Category } from '../../../domain/entities/Category';
import { CategoryBadge, Icon, type IconName } from '../../components/Icon';
import { Button, Card, Chip, ChipGroup, Field, SectionHeader, TextField } from '../../components/ui';
import { useCatalog } from '../../hooks/useExpenses';
import { useContainer, useHousehold } from '../../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../../theme/theme';

/** Íconos ofrecidos para categorías propias. */
const ICON_OPTIONS: IconName[] = [
  'tag', 'smartphone', 'tv', 'truck', 'heart', 'book-open', 'coffee', 'gift',
  'music', 'scissors', 'briefcase', 'shield', 'activity', 'film', 'umbrella', 'map-pin',
];

/** Paleta categórica de la app (mismos tonos que las categorías base, más dos). */
const COLOR_OPTIONS = ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'];

const useStyles = makeStyles((c) => ({
  group: { paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: c.border },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { flex: 1, fontSize: 15, fontWeight: '600', color: c.textPrimary },
  own: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4, color: c.accent, backgroundColor: c.accentMuted, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  children: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm, marginLeft: 44 },
  child: { fontSize: 12, color: c.textSecondary, backgroundColor: c.surfaceMuted, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, overflow: 'hidden' },
  childOwn: { color: c.accent, backgroundColor: c.accentMuted },
  form: { marginTop: spacing.lg, paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: c.border },
  formTitle: { fontSize: 15, fontWeight: '700', color: c.textPrimary, marginBottom: spacing.md },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  iconCell: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  error: { color: c.increase, fontSize: 13, marginBottom: spacing.md },
  ok: { color: c.paid, fontSize: 13, marginBottom: spacing.md },
}));

/** Lista de categorías (base + propias) y alta de categorías propias del hogar. */
export function CategoriesSettings() {
  const s = useStyles();
  const { colors, seriesColor } = useTheme();
  const { repositories } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  const catalog = useCatalog();

  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string | null>(null);
  const [icon, setIcon] = useState<IconName>('tag');
  const [color, setColor] = useState(COLOR_OPTIONS[6]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const categories = catalog.data?.categories ?? [];
  const roots = categories.filter((c) => !c.parentId);
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id);
  const parent = categories.find((c) => c.id === parentId) ?? null;

  const add = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setMessage({ ok: false, text: 'Poné un nombre para la categoría.' });
    const siblings = categories.filter((c) => c.parentId === parentId);
    if (siblings.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      return setMessage({ ok: false, text: `Ya existe "${trimmed}"${parent ? ` dentro de ${parent.name}` : ''}.` });
    }
    setSaving(true);
    setMessage(null);
    try {
      await repositories.categories.create({
        householdId: household.id,
        name: trimmed,
        parentId,
        // Una subcategoría hereda el color de su categoría madre (se agrupan juntas en los gráficos).
        color: parent?.color ?? color,
        icon,
      });
      await queryClient.invalidateQueries({ queryKey: ['catalog', household.id] });
      setName('');
      setMessage({ ok: true, text: `Listo: "${trimmed}" ya está disponible al cargar gastos.` });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message || 'No se pudo guardar la categoría.' });
    } finally {
      setSaving(false);
    }
  };

  const isOwn = (c: Category) => c.householdId !== null;

  return (
    <Card>
      <SectionHeader title="Categorías" subtitle={`${categories.length} disponibles · las tuyas se marcan como propias`} />

      {roots.map((root) => {
        const kids = childrenOf(root.id);
        return (
          <View key={root.id} style={s.group}>
            <View style={s.groupHead}>
              <CategoryBadge category={root} size={32} />
              <Text style={s.name} numberOfLines={1}>
                {root.name}
              </Text>
              {isOwn(root) ? <Text style={s.own}>PROPIA</Text> : null}
            </View>
            {kids.length > 0 ? (
              <View style={s.children}>
                {kids.map((k) => (
                  <Text key={k.id} style={[s.child, isOwn(k) && s.childOwn]}>
                    {k.name}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      <View style={s.form}>
        <Text style={s.formTitle}>Nueva categoría</Text>
        {message ? <Text style={message.ok ? s.ok : s.error}>{message.text}</Text> : null}

        <Field label="Nombre">
          <TextField icon="tag" value={name} onChangeText={setName} placeholder="Ej.: Celular, Mascotas, Colegio" maxLength={40} />
        </Field>

        <Field label="Ubicación">
          <ChipGroup scroll>
            <Chip label="Categoría principal" selected={parentId === null} onPress={() => setParentId(null)} />
            {roots.map((r) => (
              <Chip
                key={r.id}
                label={`Dentro de ${r.name}`}
                dotColor={seriesColor(r.color)}
                selected={parentId === r.id}
                onPress={() => setParentId(r.id)}
              />
            ))}
          </ChipGroup>
        </Field>

        <Field label="Ícono">
          <View style={s.iconGrid}>
            {ICON_OPTIONS.map((ic) => {
              const selected = icon === ic;
              return (
                <Pressable
                  key={ic}
                  onPress={() => setIcon(ic)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Ícono ${ic}`}
                  style={[s.iconCell, selected && { backgroundColor: colors.accentStrong, borderColor: colors.accentStrong }]}
                >
                  <Icon name={ic} size={18} color={selected ? colors.textOnAccent : colors.textSecondary} />
                </Pressable>
              );
            })}
          </View>
        </Field>

        {parentId === null ? (
          <Field label="Color">
            <View style={s.colorRow}>
              {COLOR_OPTIONS.map((hex) => {
                const selected = color === hex;
                return (
                  <Pressable
                    key={hex}
                    onPress={() => setColor(hex)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Color ${hex}`}
                    style={[s.swatch, { backgroundColor: seriesColor(hex) }, selected && { borderWidth: 3, borderColor: colors.textPrimary }]}
                  >
                    {selected ? <Icon name="check" size={16} color="#FFFFFF" /> : null}
                  </Pressable>
                );
              })}
            </View>
          </Field>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg }}>
          <CategoryBadge category={{ slug: '', icon, color: parent?.color ?? color }} size={40} />
          <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1 }}>
            Vista previa{name.trim() ? `: ${parent ? `${parent.name} › ` : ''}${name.trim()}` : ''}
          </Text>
        </View>

        <Button label="Agregar categoría" icon="plus" variant="secondary" onPress={add} loading={saving} />
      </View>
    </Card>
  );
}
