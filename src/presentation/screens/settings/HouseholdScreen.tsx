import { useState } from 'react';
import { Text, View } from 'react-native';
import { memberLabel } from '../../../domain/entities/Household';
import { Icon } from '../../components/Icon';
import { ListRow, RowAction } from '../../components/ListRow';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Card, EmptyState, LoadingView, SectionHeader } from '../../components/ui';
import { formatMoney } from '../../format';
import { useDeletedExpenses, useHouseholdMutations, useMembers, useRestoreExpense } from '../../hooks/useManagement';
import { useHousehold } from '../../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  hint: { fontSize: 13, color: c.textSecondary, lineHeight: 19 },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.surfaceMuted,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginTop: spacing.md,
  },
  code: { fontSize: 22, fontWeight: '800', letterSpacing: 4, color: c.textPrimary, fontVariant: ['tabular-nums'] },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  error: { color: c.increase, fontSize: 13, marginTop: spacing.sm },
}));

const AVATAR_COLORS = ['#4F46E5', '#0A8F63', '#B45309', '#DC2650', '#257DE0'];

/** dd/mm hh:mm en hora local. */
function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function HouseholdScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const household = useHousehold();
  const members = useMembers();
  const deleted = useDeletedExpenses();
  const restore = useRestoreExpense();
  const { regenerateCode } = useHouseholdMutations();
  const [confirmCode, setConfirmCode] = useState(false);

  if (members.isLoading || !members.data) return <LoadingView />;
  const list = members.data;

  return (
    <KeyboardAwareScrollView style={s.screen} contentContainerStyle={s.content}>
      <Card>
        <SectionHeader title={household.name} subtitle={list.length === 1 ? '1 miembro' : `${list.length} miembros`} />
        {list.map((m, i) => (
          <ListRow
            key={m.userId}
            divider={i > 0}
            leading={
              <View style={[s.avatar, { backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length] }]}>
                <Text style={s.avatarText}>{m.displayName.charAt(0).toUpperCase()}</Text>
              </View>
            }
            title={m.isMe ? `${m.displayName} (vos)` : m.displayName}
            subtitle={`${m.role === 'owner' ? 'Creó el hogar' : 'Miembro'} · desde el ${new Date(m.joinedAt).toLocaleDateString('es-AR')}`}
          />
        ))}
        <Text style={[s.hint, { marginTop: spacing.md }]}>
          Tu nombre lo cambiás en Ajustes › Tu cuenta. Para sumar a alguien, pasale este código:
        </Text>
        <View style={s.codeBox}>
          <Text style={s.code} selectable>
            {household.inviteCode}
          </Text>
          {confirmCode ? (
            <View style={{ flexDirection: 'row' }}>
              <RowAction label="Cancelar" tone="muted" onPress={() => setConfirmCode(false)} />
              <RowAction
                label="Sí, cambiar"
                onPress={() => regenerateCode.mutate(undefined, { onSettled: () => setConfirmCode(false) })}
                disabled={regenerateCode.isPending}
              />
            </View>
          ) : (
            <RowAction label="Regenerar" onPress={() => setConfirmCode(true)} />
          )}
        </View>
        {confirmCode ? (
          <Text style={s.hint}>El código actual deja de servir. Quienes ya están en el hogar no se ven afectados.</Text>
        ) : null}
        {regenerateCode.isError ? <Text style={s.error}>No se pudo cambiar el código. Probá de nuevo.</Text> : null}
      </Card>

      <Card>
        <SectionHeader title="Gastos eliminados" subtitle="Cualquier miembro puede restaurarlos." />
        {deleted.isLoading ? (
          <LoadingView />
        ) : !deleted.data?.length ? (
          <EmptyState icon="trash-2" title="No hay gastos eliminados" />
        ) : (
          deleted.data.map((e, i) => (
            <ListRow
              key={e.id}
              divider={i > 0}
              icon="trash-2"
              iconColor={colors.textTertiary}
              title={`${e.concept} · ${formatMoney(e.amount, household.currency)}`}
              subtitle={`${e.period.label} · eliminado por ${memberLabel(e.deletedBy, list)}${e.deletedAt ? ` el ${formatDateTime(e.deletedAt)}` : ''}`}
              right={
                <RowAction
                  label="Restaurar"
                  onPress={() => restore.mutate(e.id)}
                  disabled={restore.isPending && restore.variables === e.id}
                />
              }
            />
          ))
        )}
        {restore.isError ? (
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: spacing.sm }}>
            <Icon name="alert-circle" size={14} color={colors.increase} />
            <Text style={[s.error, { marginTop: 0 }]}>No se pudo restaurar. Probá de nuevo.</Text>
          </View>
        ) : null}
      </Card>
    </KeyboardAwareScrollView>
  );
}
