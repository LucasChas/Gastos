/**
 * Composition Root: el ÚNICO lugar que conoce las implementaciones concretas.
 * Para habilitar un conector nuevo basta con registrar su adaptador acá.
 */
import { ManualExpenseAdapter } from '../adapters/ingestion/ManualExpenseAdapter';
import { RecurringTemplateAdapter } from '../adapters/ingestion/RecurringTemplateAdapter';
import { ApiBankAdapter } from '../adapters/ingestion/automated/ApiBankAdapter';
import { PdfParserAdapter, type PdfTextExtractor } from '../adapters/ingestion/automated/PdfParserAdapter';
import { WebScrapingAdapter } from '../adapters/ingestion/automated/WebScrapingAdapter';
import { STATEMENT_PARSERS } from '../adapters/ingestion/automated/parsers';
import {
  unavailableBankGateway,
  unavailablePdfExtractor,
  unavailableScrapingGateway,
} from '../adapters/ingestion/automated/UnavailableGateways';
import { AdapterRegistry } from '../application/ingestion/AdapterRegistry';
import type { AuthService, AuthUser } from '../application/ports/AuthService';
import { GetMonthlyDashboard } from '../application/use-cases/GetMonthlyDashboard';
import { GetMonthlyStatistics } from '../application/use-cases/GetMonthlyStatistics';
import { IngestExpenses } from '../application/use-cases/IngestExpenses';
import { GetUpcomingDues } from '../application/use-cases/GetUpcomingDues';
import { ManageCatalog } from '../application/use-cases/ManageCatalog';
import { SearchExpenses } from '../application/use-cases/SearchExpenses';
import { ManageExpense } from '../application/use-cases/ManageExpense';
import { ManageAttachments } from '../application/use-cases/ManageAttachments';
import { ImportStatement } from '../application/use-cases/ImportStatement';
import type { ReminderScheduler } from '../application/ports/ReminderScheduler';
import { ExpoReminderScheduler } from '../infrastructure/notifications/ExpoReminderScheduler';
import { PrepareRecurringExpenses } from '../application/use-cases/PrepareRecurringExpenses';
import { RegisterManualExpense } from '../application/use-cases/RegisterManualExpense';
import type {
  AttachmentRepository,
  CategoryRepository,
  ExpenseItemRepository,
  ExpenseChangeFeed,
  ExpenseRepository,
  HouseholdRepository,
  PaymentMethodRepository,
  RecurringTemplateRepository,
} from '../domain/repositories';
import {
  InMemoryAttachmentRepository,
  InMemoryCategoryRepository,
  InMemoryExpenseItemRepository,
  InMemoryExpenseRepository,
  InMemoryHouseholdRepository,
  InMemoryPaymentMethodRepository,
  InMemoryRecurringTemplateRepository,
} from '../infrastructure/memory/InMemoryRepositories';
import {
  BASE_CATEGORIES,
  DEMO_HOUSEHOLD,
  DEMO_PAYMENT_METHODS,
  buildDemoExpenses,
  buildDemoTemplates,
} from '../infrastructure/memory/demoData';
import { readFileBytes } from '../infrastructure/files/readFileBytes';
import { SupabaseAttachmentRepository } from '../infrastructure/supabase/SupabaseAttachmentRepository';
import { SupabaseExpenseItemRepository } from '../infrastructure/supabase/SupabaseExpenseItemRepository';
import { SupabaseAuthService } from '../infrastructure/supabase/SupabaseAuthService';
import { SupabasePdfTextExtractor } from '../infrastructure/supabase/SupabasePdfTextExtractor';
import {
  SupabaseCategoryRepository,
  SupabaseExpenseChangeFeed,
  SupabaseExpenseRepository,
  SupabaseHouseholdRepository,
  SupabasePaymentMethodRepository,
  SupabaseRecurringTemplateRepository,
} from '../infrastructure/supabase/SupabaseRepositories';
import { getSupabase, isSupabaseConfigured } from '../infrastructure/supabase/client';

export interface Repositories {
  expenses: ExpenseRepository;
  categories: CategoryRepository;
  paymentMethods: PaymentMethodRepository;
  templates: RecurringTemplateRepository;
  households: HouseholdRepository;
  attachments: AttachmentRepository;
  expenseItems: ExpenseItemRepository;
  changeFeed: ExpenseChangeFeed;
  auth: AuthService;
  /** Lectura de PDF (Edge Function); en modo demo no está disponible. */
  pdfExtractor: PdfTextExtractor;
}

export interface Container {
  mode: 'supabase' | 'demo';
  repositories: Repositories;
  adapters: AdapterRegistry;
  useCases: {
    ingest: IngestExpenses;
    registerManualExpense: RegisterManualExpense;
    prepareRecurringExpenses: PrepareRecurringExpenses;
    getMonthlyDashboard: GetMonthlyDashboard;
    getMonthlyStatistics: GetMonthlyStatistics;
    manageExpense: ManageExpense;
    getUpcomingDues: GetUpcomingDues;
    searchExpenses: SearchExpenses;
    manageCatalog: ManageCatalog;
    manageAttachments: ManageAttachments;
    importStatement: ImportStatement;
  };
  reminders: ReminderScheduler;
}

function supabaseRepositories(): Repositories {
  const db = getSupabase();
  return {
    expenses: new SupabaseExpenseRepository(db),
    categories: new SupabaseCategoryRepository(db),
    paymentMethods: new SupabasePaymentMethodRepository(db),
    templates: new SupabaseRecurringTemplateRepository(db),
    households: new SupabaseHouseholdRepository(db),
    attachments: new SupabaseAttachmentRepository(db),
    expenseItems: new SupabaseExpenseItemRepository(db),
    changeFeed: new SupabaseExpenseChangeFeed(db),
    auth: new SupabaseAuthService(db),
    pdfExtractor: new SupabasePdfTextExtractor(db, readFileBytes),
  };
}

function demoRepositories(): Repositories {
  const expenses = new InMemoryExpenseRepository(buildDemoExpenses());
  const demoUser: AuthUser = { id: 'demo-user', email: 'demo@local' };
  return {
    expenses,
    categories: new InMemoryCategoryRepository(BASE_CATEGORIES),
    paymentMethods: new InMemoryPaymentMethodRepository([...DEMO_PAYMENT_METHODS]),
    templates: new InMemoryRecurringTemplateRepository(buildDemoTemplates()),
    households: new InMemoryHouseholdRepository([DEMO_HOUSEHOLD]),
    attachments: new InMemoryAttachmentRepository(),
    expenseItems: new InMemoryExpenseItemRepository(),
    changeFeed: expenses,
    pdfExtractor: unavailablePdfExtractor,
    auth: {
      getUser: async () => demoUser,
      onChange: () => () => {},
      signIn: async () => {},
      signUp: async () => ({ needsConfirmation: false }),
      verifyEmailCode: async () => {},
      resendSignupCode: async () => {},
      requestPasswordReset: async () => {},
      updatePassword: async () => {},
      changePassword: async () => {},
      deleteAccount: async () => {
        throw new Error('En el modo demo no hay una cuenta para borrar.');
      },
      signOut: async () => {},
    },
  };
}

export function buildContainer(repositories: Repositories, mode: Container['mode']): Container {
  const pdf = new PdfParserAdapter(repositories.pdfExtractor, STATEMENT_PARSERS);
  const adapters = new AdapterRegistry()
    .register(new ManualExpenseAdapter())
    .register(new RecurringTemplateAdapter(repositories.templates, repositories.expenses))
    // Conectores futuros: firma lista, gateways por implementar (Edge Functions). PDF ya funciona.
    .register(new WebScrapingAdapter(unavailableScrapingGateway))
    .register(new ApiBankAdapter(unavailableBankGateway))
    .register(pdf);

  const ingest = new IngestExpenses(adapters, repositories.expenses, repositories.categories);
  const manageAttachments = new ManageAttachments(repositories.attachments, readFileBytes);

  return {
    mode,
    reminders: new ExpoReminderScheduler(),
    repositories,
    adapters,
    useCases: {
      ingest,
      registerManualExpense: new RegisterManualExpense(ingest, repositories.templates, repositories.expenses),
      prepareRecurringExpenses: new PrepareRecurringExpenses(ingest),
      getMonthlyDashboard: new GetMonthlyDashboard(
        repositories.expenses,
        repositories.categories,
        repositories.paymentMethods,
      ),
      getMonthlyStatistics: new GetMonthlyStatistics(repositories.expenses, repositories.categories),
      manageExpense: new ManageExpense(repositories.expenses, repositories.expenseItems),
      getUpcomingDues: new GetUpcomingDues(repositories.expenses, repositories.categories),
      searchExpenses: new SearchExpenses(repositories.expenses, repositories.categories, repositories.paymentMethods),
      manageCatalog: new ManageCatalog(repositories.categories, repositories.paymentMethods, repositories.templates),
      manageAttachments,
      importStatement: new ImportStatement(
        pdf,
        ingest,
        repositories.expenses,
        repositories.categories,
        repositories.paymentMethods,
        manageAttachments,
        repositories.expenseItems,
      ),
    },
  };
}

export function createContainer(): Container {
  return isSupabaseConfigured
    ? buildContainer(supabaseRepositories(), 'supabase')
    : buildContainer(demoRepositories(), 'demo');
}
