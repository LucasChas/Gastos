import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import type { ExportResult } from '../../../application/use-cases/ExportExpenses';
import type { SpreadsheetFormat } from '../../../application/ports/SpreadsheetEncoder';
import { Period } from '../../../domain/value-objects/Period';
import { Icon } from '../../components/Icon';
import { MonthSelector } from '../../components/MonthSelector';
import { Button, Card, SectionHeader, SegmentedControl } from '../../components/ui';
import { useContainer, useHousehold, useSelectedPeriod } from '../../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  text: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginTop: spacing.md, marginBottom: 6 },
  year: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  yearText: { fontSize: 20, fontWeight: '800', color: c.textPrimary },
  arrow: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceMuted },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  switchText: { flex: 1 },
  switchTitle: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  switchHint: { fontSize: 12, color: c.textSecondary, marginTop: 2, lineHeight: 17 },
  doneTitle: { fontSize: 17, fontWeight: '800', color: c.textPrimary, marginTop: spacing.sm },
  error: { fontSize: 14, color: c.increase, fontWeight: '600', lineHeight: 20 },
}));

type Range = 'month' | 'year' | 'range';

const open = (url: string) => {
  if (Platform.OS === 'web') window.open(url, '_blank');
  else void Linking.openURL(url);
};

/** 3.3 — Exportar los gastos a Excel o CSV (Ajustes → Exportar). */
export function ExportScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const { useCases, mode } = useContainer();
  const household = useHousehold();
  const { period } = useSelectedPeriod();
  const [range, setRange] = useState<Range>('month');
  const [month, setMonth] = useState(period);
  const [year, setYear] = useState(period.year);
  const [from, setFrom] = useState(period.addMonths(-5));
  const [to, setTo] = useState(period);
  const [format, setFormat] = useState<SpreadsheetFormat>('xlsx');
  const [details, setDetails] = useState(true);
  const [result, setResult] = useState<ExportResult | null>(null);

  const exporter = useMutation({
    mutationFn: () => {
      const [start, end] =
        range === 'month' ? [month, month] : range === 'year' ? [Period.of(year, 1), Period.of(year, 12)] : [from, to];
      return useCases.exportExpenses.execute(household.id, { from: start, to: end, format, includeDetails: details });
    },
    onSuccess: (r) => {
      setResult(r);
      open(r.url);
    },
  });

  if (mode === 'demo') {
    return (
      <View style={[s.screen, { padding: spacing.lg }]}>
        <Text style={s.text}>Para exportar hace falta la conexión con Supabase.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Card>
        <SectionHeader title="Exportar gastos" subtitle="Se descarga un archivo para abrir en Excel o Google Sheets" />
        <Text style={s.label}>Período</Text>
        <SegmentedControl
          value={range}
          onChange={setRange}
          options={[
            { value: 'month', label: 'Un mes' },
            { value: 'year', label: 'Un año' },
            { value: 'range', label: 'Rango' },
          ]}
        />
        {range === 'month' ? (
          <View style={{ marginTop: spacing.sm }}>
            <MonthSelector period={month} onChange={setMonth} />
          </View>
        ) : null}
        {range === 'year' ? (
          <View style={s.year}>
            <Pressable style={s.arrow} onPress={() => setYear((y) => y - 1)} accessibilityLabel="Año anterior">
              <Icon name="chevron-left" size={20} color={colors.textPrimary} />
            </Pressable>
            <Text style={s.yearText}>{year}</Text>
            <Pressable
              style={[s.arrow, year >= Period.current().year && { opacity: 0.35 }]}
              disabled={year >= Period.current().year}
              onPress={() => setYear((y) => y + 1)}
              accessibilityLabel="Año siguiente"
            >
              <Icon name="chevron-right" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
        ) : null}
        {range === 'range' ? (
          <>
            <Text style={s.label}>Desde</Text>
            <MonthSelector period={from} onChange={setFrom} />
            <Text style={s.label}>Hasta</Text>
            <MonthSelector period={to} onChange={setTo} />
          </>
        ) : null}

        <Text style={s.label}>Formato</Text>
        <SegmentedControl
          value={format}
          onChange={setFormat}
          options={[
            { value: 'xlsx', label: 'Excel' },
            { value: 'csv', label: 'CSV' },
          ]}
        />
        {format === 'xlsx' ? (
          <View style={s.switchRow}>
            <View style={s.switchText}>
              <Text style={s.switchTitle}>Detalle de resúmenes de tarjeta</Text>
              <Text style={s.switchHint}>Una segunda hoja con cada consumo de los resúmenes importados.</Text>
            </View>
            <Switch
              value={details}
              onValueChange={setDetails}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#FFFFFF"
              accessibilityLabel="Incluir detalle de resúmenes"
            />
          </View>
        ) : (
          <Text style={[s.text, { marginTop: spacing.sm }]}>Separado por punto y coma, con coma decimal: Excel en español lo abre directo.</Text>
        )}
      </Card>

      {exporter.error ? <Text style={s.error}>{(exporter.error as Error).message}</Text> : null}
      <Button label="Exportar" icon="download" onPress={() => exporter.mutate()} loading={exporter.isPending} />

      {result ? (
        <Card>
          <Icon name="check-circle" size={28} color={colors.paid} />
          <Text style={s.doneTitle}>{result.fileName}</Text>
          <Text style={s.text}>
            {result.expenseCount === 1 ? '1 gasto' : `${result.expenseCount} gastos`}
            {result.detailCount ? ` y ${result.detailCount} consumos de resúmenes` : ''}. Si no se abrió la descarga, tocá el botón. El link
            vale 1 hora.
          </Text>
          <View style={{ marginTop: spacing.md }}>
            <Button label="Descargar de nuevo" variant="secondary" icon="external-link" onPress={() => open(result.url)} />
          </View>
        </Card>
      ) : null}
    </ScrollView>
  );
}
