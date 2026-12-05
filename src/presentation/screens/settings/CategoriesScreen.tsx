import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { isSystemCategory, type Category } from '../../../domain/entities/Category';
import { ValidationError } from '../../../domain/errors';
import { CategoryBadge, Icon, type IconName } from '../../components/Icon';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { ListRow, RowAction } from '../../components/ListRow';
import { Button, Card, Chip, ChipGroup, Field, LoadingView, SectionHeader, TextField } from '../../components/ui';
import { useAdminCategories, useCategoryMutations } from '../../hooks/useManagement';
import { makeStyles, radius, spacing, useTheme } from '../../theme/theme';

/** Íconos ofrecidos para categorías propias. */
const ICON_OPTIONS: IconName[] = [
  'tag', 'smartphone', 'tv', 'truck', 'heart', 'book-open', 'coffee', 'gift',
  'music', 'scissors', 'briefcase', 'shield', 'activity', 'film', 'umbrella', 'map-pin',
];

/** Paleta categórica de la app (mismos tonos que las categorías base, más dos). */
const COLOR_OPTIONS = ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'];

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  hint: { fontSize: 13, color: c.textSecondary, lineHeight: 19 },
  fixed: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4, color: c.textTertiary, backgroundColor: c.surfaceMuted, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  child: { marginLeft: 28 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  iconCell: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  msgError: { color: c.increase, fontSize: 13, marginBottom: spacing.md },
  msgOk: { color: c.paid, fontSize: 13, marginBottom: spacing.md },
  preview: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
}));

export function CategoriesScreen() {
  const s = useStyles();
  const { data, isLoading } = useAdminCategories();
  const { setArchived } = useCategoryMutations();
  const [editing, setEditing] = useState<string | null>(null);

  if (isLoading || !data) return <LoadingView />;

  const active = data.filter((c) => !c.isArchived);
  const archived = data.filter((c) => c.isArchived);
  const roots = active.filter((c) => !c.parentId);
  const childrenOf = (id: string) => active.filter((c) => c.parentId === id);
  const byId = new Map(data.map((c) => [c.id, c]));

  const row = (c: Category, first: boolean, isChild: boolean) => {
    const system = isSystemCategory(c);
    return (
      <View key={c.id} style={isChild ? s.child : undefined}>
        <ListRow
          divider={!first}
          leading={<CategoryBadge category={c} size={isChild ? 32 : 40} />}
          title={c.name}
          subtitle={system ? (isChild ? undefined : 'Del sistema') : 'Propia'}
          right={
            system ? (
              <Text style={s.fixed}>FIJA</Text>
            ) : (
              <RowAction label={editing === c.id ? 'Cerrar' : 'Editar'} onPress={() => setEditing(editing === c.id ? null : c.id)} />
            )
          }
        />
        {editing === c.id ? <CategoryEditor category={c} all={data} onDone={() => setEditing(null)} /> : null}
      </View>
    );
  };

  return (
    <KeyboardAwareScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.hint}>
        Las categorías del sistema son fijas, pero podés sumarles subcategorías propias. Las propias se editan y se archivan:
        sus gastos quedan en el historial.
      </Text>

      <Card>
        {roots.map((root, i) => (
          <View key={root.id}>
            {row(root, i === 0, false)}
            {childrenOf(root.id).map((child) => row(child, false, true))}
          </View>
        ))}
      </Card>

      {archived.length > 0 ? (
        <Card>
          <SectionHeader title="Archivadas" subtitle="No aparecen al cargar gastos nuevos." />
          {archived.map((c, i) => (
            <ListRow
              key={c.id}
              divider={i > 0}
              leading={<CategoryBadge category={c} size={32} />}
              title={c.name}
              subtitle={c.parentId ? `Dentro de ${byId.get(c.parentId)?.name ?? 'otra categoría'}` : 'Categoría principal'}
              muted
              right={<RowAction label="Reactivar" onPress={() => setArchived.mutate({ category: c, archived: false })} disabled={setArchived.isPending} />}
            />
          ))}
        </Card>
      ) : null}

      <Card>
        <SectionHeader title="Nueva categoría" />
        <CategoryEditor all={data} onDone={() => {}} />
      </Card>
    </KeyboardAwareScrollView>
  );
}

/** Alta (sin `category`) o edición de una categoría propia. */
function CategoryEditor({ category, all, onDone }: { category?: Category; all: Category[]; onDone: () => void }) {
  const s = useStyles();
  const { colors, seriesColor } = useTheme();
  const { create, update, setArchived } = useCategoryMutations();
  const isEdit = Boolean(category);

  const [name, setName] = useState(category?.name ?? '');
  const [parentId, setParentId] = useState<string | null>(category?.parentId ?? null);
  const [icon, setIcon] = useState<IconName>((category?.icon as IconName) ?? 'tag');
  const [color, setColor] = useState(category?.color ?? COLOR_OPTIONS[6]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const roots = all.filter((c) => !c.parentId && !c.isArchived);
  const parent = all.find((c) => c.id === parentId) ?? null;
  const effectiveColor = parent?.color ?? color;

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setMessage({ ok: false, text: 'Poné un nombre para la categoría.' });
    setMessage(null);
    try {
      if (category) {
        // Una subcategoría mantiene el color de su categoría madre.
        await update.mutateAsync({ category, changes: { name: trimmed, icon, ...(category.parentId ? {} : { color }) }, all });
        onDone();
      } else {
        const taken = all.some((c) => c.parentId === parentId && c.name.toLowerCase() === trimmed.toLowerCase());
        if (taken) return setMessage({ ok: false, text: `Ya existe "${trimmed}"${parent ? ` dentro de ${parent.name}` : ''}.` });
        await create.mutateAsync({ name: trimmed, parentId, icon, color: effectiveColor });
        setName('');
        setMessage({ ok: true, text: `Listo: "${trimmed}" ya está disponible al cargar gastos.` });
      }
    } catch (e) {
      setMessage({ ok: false, text: e instanceof ValidationError ? Object.values(e.issues)[0] : 'No se pudo guardar. Probá de nuevo.' });
    }
  };

  return (
    <View style={{ paddingBottom: isEdit ? spacing.lg : 0 }}>
      {message ? <Text style={message.ok ? s.msgOk : s.msgError}>{message.text}</Text> : null}

      <Field label="Nombre">
        <TextField icon="tag" value={name} onChangeText={setName} placeholder="Ej.: Celular, Mascotas, Colegio" maxLength={40} />
      </Field>

      {!isEdit ? (
        <Field label="Ubicación">
          <ChipGroup scroll>
            <Chip label="Categoría principal" selected={parentId === null} onPress={() => setParentId(null)} />
            {roots.map((r) => (
              <Chip key={r.id} label={`Dentro de ${r.name}`} dotColor={seriesColor(r.color)} selected={parentId === r.id} onPress={() => setParentId(r.id)} />
            ))}
          </ChipGroup>
        </Field>
      ) : null}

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
              const selected = color.toUpperCase() === hex;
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

      <View style={s.preview}>
        <CategoryBadge category={{ slug: '', icon, color: effectiveColor }} size={40} />
        <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1 }}>
          Vista previa{name.trim() ? `: ${parent ? `${parent.name} › ` : ''}${name.trim()}` : ''}
        </Text>
      </View>

      <View style={{ gap: spacing.sm }}>
        <Button
          label={isEdit ? 'Guardar cambios' : 'Agregar categoría'}
          icon={isEdit ? 'check' : 'plus'}
          variant={isEdit ? 'primary' : 'secondary'}
          onPress={save}
          loading={create.isPending || update.isPending}
        />
        {category ? (
          <Button
            label="Archivar (sus gastos quedan en el historial)"
            icon="archive"
            variant="ghost"
            onPress={() => setArchived.mutate({ category, archived: true }, { onSuccess: onDone })}
            loading={setArchived.isPending}
          />
        ) : null}
      </View>
    </View>
  );
}
