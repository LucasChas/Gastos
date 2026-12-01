import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthUser } from '../../application/ports/AuthService';
import { createContainer, type Container } from '../../di/container';
import type { Household } from '../../domain/entities/Household';
import { Period } from '../../domain/value-objects/Period';
import { ThemeProvider } from '../theme/ThemeProvider';
import { RemindersProvider } from './RemindersProvider';

// ---------------------------------------------------------------------------
// Inyección de dependencias (Composition Root -> React)
// ---------------------------------------------------------------------------
const ContainerContext = createContext<Container | null>(null);

export function useContainer(): Container {
  const container = useContext(ContainerContext);
  if (!container) throw new Error('useContainer debe usarse dentro de <AppProviders>');
  return container;
}

// ---------------------------------------------------------------------------
// Sesión: usuario autenticado + hogar activo
// ---------------------------------------------------------------------------
export type SessionStatus = 'loading' | 'signedOut' | 'noHousehold' | 'ready';

interface SessionState {
  status: SessionStatus;
  user: AuthUser | null;
  household: Household | null;
  reloadHouseholds: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

export function useSession(): SessionState {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession debe usarse dentro de <AppProviders>');
  return session;
}

/** Hogar activo (sólo en pantallas protegidas). */
export function useHousehold(): Household {
  const { household } = useSession();
  if (!household) throw new Error('No hay hogar activo');
  return household;
}

function SessionProvider({ children }: { children: ReactNode }) {
  const { repositories } = useContainer();
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  // Se guarda junto al id del usuario para no mostrar hogares de una sesión anterior.
  const [households, setHouseholds] = useState<{ userId: string; list: Household[] } | undefined>(undefined);

  const loadHouseholds = useCallback(
    async (userId: string) => {
      const list = await repositories.households.findForCurrentUser().catch(() => [] as Household[]);
      setHouseholds({ userId, list });
    },
    [repositories],
  );

  useEffect(() => {
    let active = true;
    repositories.auth.getUser().then((u) => active && setUser(u));
    const unsubscribe = repositories.auth.onChange((u) => setUser(u));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [repositories]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    repositories.households
      .findForCurrentUser()
      .catch(() => [] as Household[])
      .then((list) => active && setHouseholds({ userId: user.id, list }));
    return () => {
      active = false;
    };
  }, [user, repositories]);

  const value = useMemo<SessionState>(() => {
    const list = user && households?.userId === user.id ? households.list : undefined;
    const household = list?.[0] ?? null;
    let status: SessionStatus;
    if (user === undefined) status = 'loading';
    else if (user === null) status = 'signedOut';
    else if (list === undefined) status = 'loading';
    else status = household ? 'ready' : 'noHousehold';
    const reloadHouseholds = () => (user ? loadHouseholds(user.id) : Promise.resolve());
    return { status, user: user ?? null, household, reloadHouseholds };
  }, [user, households, loadHouseholds]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

// ---------------------------------------------------------------------------
// Período seleccionado (compartido entre Dashboard y Estadísticas)
// ---------------------------------------------------------------------------
interface PeriodState {
  period: Period;
  setPeriod: (p: Period) => void;
}

const PeriodContext = createContext<PeriodState | null>(null);

export function useSelectedPeriod(): PeriodState {
  const state = useContext(PeriodContext);
  if (!state) throw new Error('useSelectedPeriod debe usarse dentro de <AppProviders>');
  return state;
}

function PeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState(() => Period.current());
  const value = useMemo(() => ({ period, setPeriod }), [period]);
  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

// ---------------------------------------------------------------------------
// Sincronización en tiempo real: cambios de otros miembros invalidan caché
// ---------------------------------------------------------------------------
function RealtimeSync() {
  const { repositories } = useContainer();
  const { household } = useSession();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!household) return;
    return repositories.changeFeed.subscribe(household.id, () => {
      void queryClient.invalidateQueries({ queryKey: ['expenses', household.id] });
    });
  }, [household, repositories, queryClient]);

  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [container] = useState(createContainer);
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } }),
  );

  return (
    <ThemeProvider>
    <ContainerContext.Provider value={container}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <PeriodProvider>
            <RealtimeSync />
            <RemindersProvider>{children}</RemindersProvider>
          </PeriodProvider>
        </SessionProvider>
      </QueryClientProvider>
    </ContainerContext.Provider>
    </ThemeProvider>
  );
}
