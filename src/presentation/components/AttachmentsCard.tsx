import { useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeFile } from '../../application/use-cases/ManageAttachments';
import { formatFileSize, isPdf, type Attachment, type LocalFile } from '../../domain/entities/Attachment';
import { ValidationError } from '../../domain/errors';
import { useAttachmentMutations, useAttachments, useAttachmentUrl } from '../hooks/useAttachments';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { Icon, type IconName } from './Icon';
import { pickDocuments, pickPhotos, takePhoto } from './pickFiles';
import { Card } from './ui';

const useStyles = makeStyles((c) => ({
  title: { fontSize: 12, fontWeight: '700', color: c.textTertiary, letterSpacing: 0.6, marginBottom: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: {
    flex: 1,
    minHeight: 64,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionText: { fontSize: 13, fontWeight: '600', color: c.textPrimary },
  list: { marginTop: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: {
    width: 48,
    height: 56,
    borderRadius: 8,
    backgroundColor: c.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: { width: 48, height: 56 },
  body: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: '600', color: c.textPrimary },
  meta: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  rowButton: { padding: 8 },
  hint: { fontSize: 12, color: c.textSecondary, marginTop: spacing.sm, lineHeight: 17 },
  error: { fontSize: 13, color: c.increase, marginTop: spacing.sm, fontWeight: '500' },
  viewer: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  viewerImage: { flex: 1 },
  viewerClose: {
    position: 'absolute',
    right: spacing.lg,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
}));

type Picker = () => Promise<LocalFile[]>;

/**
 * Comprobantes del gasto (fotos o PDF). Al editar se suben en el momento; al
 * crear quedan en `pending` y el formulario los sube después de guardar el gasto.
 */
export function AttachmentsCard({
  expenseId,
  pending,
  onPendingChange,
}: {
  expenseId?: string;
  pending: LocalFile[];
  onPendingChange: (files: LocalFile[]) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const saved = useAttachments(expenseId);
  const { attach, remove } = useAttachmentMutations();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<{ uri: string } | null>(null);

  const add = async (picker: Picker) => {
    setError(null);
    try {
      const files = (await picker()).map(normalizeFile);
      if (!files.length) return;
      if (!expenseId) return onPendingChange([...pending, ...files]);
      setBusy(true);
      for (const file of files) await attach.mutateAsync({ expenseId, file });
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : (e as Error).message || 'No se pudo adjuntar el archivo.');
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (uri: string, pdf: boolean) => {
    if (!pdf) return setViewing({ uri });
    try {
      await Linking.openURL(uri);
    } catch {
      setError('No hay una app para abrir PDF en este celular.');
    }
  };

  const options: { icon: IconName; label: string; picker: Picker }[] = [
    { icon: 'camera', label: 'Cámara', picker: takePhoto },
    { icon: 'image', label: 'Galería', picker: pickPhotos },
    { icon: 'paperclip', label: 'Archivo', picker: pickDocuments },
  ];
  const visibleOptions = Platform.OS === 'web' ? options.filter((o) => o.label !== 'Cámara') : options;
  const savedList = saved.data ?? [];

  return (
    <Card>
      <Text style={s.title}>COMPROBANTES</Text>
      <View style={s.actions}>
        {visibleOptions.map((o) => (
          <Pressable
            key={o.label}
            style={({ pressed }) => [s.action, { opacity: busy ? 0.5 : pressed ? 0.7 : 1 }]}
            onPress={() => void add(o.picker)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Adjuntar desde ${o.label}`}
          >
            <Icon name={o.icon} size={20} color={colors.accent} />
            <Text style={s.actionText}>{o.label}</Text>
          </Pressable>
        ))}
      </View>

      {busy ? (
        <View style={[s.row, { marginTop: spacing.md }]}>
          <ActivityIndicator color={colors.accent} />
          <Text style={s.meta}>Subiendo…</Text>
        </View>
      ) : null}
      {error ? <Text style={s.error}>{error}</Text> : null}

      {savedList.length || pending.length ? (
        <View style={s.list}>
          {savedList.map((a) => (
            <SavedRow
              key={a.id}
              attachment={a}
              onOpen={openFile}
              onRemove={() => remove.mutate(a)}
              removing={remove.isPending && remove.variables?.id === a.id}
            />
          ))}
          {pending.map((f, i) => (
            <FileRow
              key={`${f.uri}-${i}`}
              name={f.name}
              meta={`${f.size ? formatFileSize(f.size) + ' · ' : ''}se sube al guardar`}
              pdf={isPdf(f)}
              thumbUri={isPdf(f) ? null : f.uri}
              onOpen={() => void openFile(f.uri, isPdf(f))}
              onRemove={() => onPendingChange(pending.filter((_, j) => j !== i))}
            />
          ))}
        </View>
      ) : (
        <Text style={s.hint}>Foto o PDF de la factura, hasta 10 MB. Lo ve todo el hogar.</Text>
      )}

      <Modal visible={viewing !== null} animationType="fade" onRequestClose={() => setViewing(null)}>
        <ImageViewer uri={viewing?.uri ?? null} onClose={() => setViewing(null)} />
      </Modal>
    </Card>
  );
}

function SavedRow({
  attachment,
  onOpen,
  onRemove,
  removing,
}: {
  attachment: Attachment;
  onOpen: (uri: string, pdf: boolean) => Promise<void>;
  onRemove: () => void;
  removing: boolean;
}) {
  const pdf = isPdf(attachment);
  const url = useAttachmentUrl(attachment);
  return (
    <FileRow
      name={attachment.fileName}
      meta={formatFileSize(attachment.sizeBytes)}
      pdf={pdf}
      thumbUri={pdf ? null : (url.data ?? null)}
      onOpen={() => url.data && void onOpen(url.data, pdf)}
      onRemove={onRemove}
      removing={removing}
    />
  );
}

function FileRow({
  name,
  meta,
  pdf,
  thumbUri,
  onOpen,
  onRemove,
  removing,
}: {
  name: string;
  meta: string;
  pdf: boolean;
  thumbUri: string | null;
  onOpen: () => void;
  onRemove: () => void;
  removing?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.row}>
      <Pressable style={s.thumb} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Ver ${name}`}>
        {thumbUri ? (
          <Image source={{ uri: thumbUri }} style={s.thumbImage} resizeMode="cover" />
        ) : (
          <Icon name={pdf ? 'file-text' : 'image'} size={20} color={colors.textSecondary} />
        )}
      </Pressable>
      <Pressable style={s.body} onPress={onOpen}>
        <Text style={s.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={s.meta}>{meta}</Text>
      </Pressable>
      {removing ? (
        <ActivityIndicator color={colors.textSecondary} />
      ) : (
        <Pressable style={s.rowButton} onPress={onRemove} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Quitar ${name}`}>
          <Icon name="x" size={18} color={colors.textSecondary} />
        </Pressable>
      )}
    </View>
  );
}

function ImageViewer({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={s.viewer}>
      {uri ? <Image source={{ uri }} style={s.viewerImage} resizeMode="contain" /> : null}
      <Pressable
        style={[s.viewerClose, { top: insets.top + spacing.md }]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
      >
        <Icon name="x" size={22} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}
