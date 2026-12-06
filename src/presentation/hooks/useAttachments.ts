import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Attachment, LocalFile } from '../../domain/entities/Attachment';
import { useContainer, useHousehold } from '../providers/AppProviders';

const keys = {
  list: (h: string, expenseId: string) => ['attachments', h, expenseId] as const,
  url: (id: string) => ['attachment-url', id] as const,
};

export function useAttachments(expenseId: string | undefined) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.list(household.id, expenseId ?? ''),
    queryFn: () => useCases.manageAttachments.list(expenseId!),
    enabled: Boolean(expenseId),
  });
}

/** Dirección temporal del archivo (vale 1 hora; se renueva antes). */
export function useAttachmentUrl(attachment: Attachment | null) {
  const { useCases } = useContainer();
  return useQuery({
    queryKey: keys.url(attachment?.id ?? ''),
    queryFn: () => useCases.manageAttachments.viewUrl(attachment!),
    enabled: Boolean(attachment),
    staleTime: 45 * 60_000,
  });
}

export function useAttachmentMutations() {
  const { useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  const invalidate = (expenseId: string) => queryClient.invalidateQueries({ queryKey: keys.list(household.id, expenseId) });

  return {
    attach: useMutation({
      mutationFn: ({ expenseId, file }: { expenseId: string; file: LocalFile }) =>
        useCases.manageAttachments.attach(household.id, expenseId, file),
      onSuccess: (a) => invalidate(a.expenseId),
    }),
    remove: useMutation({
      mutationFn: (attachment: Attachment) => useCases.manageAttachments.remove(attachment),
      onSuccess: (_, a) => invalidate(a.expenseId),
    }),
    /** Para subir los archivos de un gasto recién creado. */
    attachAll: async (expenseId: string, files: LocalFile[]) => {
      const failed: string[] = [];
      for (const file of files) {
        try {
          await useCases.manageAttachments.attach(household.id, expenseId, file);
        } catch {
          failed.push(file.name);
        }
      }
      await invalidate(expenseId);
      return failed;
    },
  };
}
