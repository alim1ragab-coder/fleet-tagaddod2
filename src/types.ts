export type Role = 'admin' | 'rep';

export type ReviewStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'sync-pending'
  | 'sync-failed';

export type TabId =
  | 'homeTab'
  | 'analysisTab'
  | 'dailyClosingTab'
  | 'basculeTollsTab'
  | 'newTripTab'
  | 'extraDayTab'
  | 'locationsTab'
  | 'recordsTab'
  | 'settlementTab'
  | 'dispatchTab'
  | 'repExitDetailsTab'
  | 'movementReportTab'
  | 'analysesTab'
  | 'adminTab';

export type RecordsSubView = 'home' | 'trips' | 'extra';

export interface Account {
  id: string;
  name: string;
  phone: string;
  role: Role;
  avatar: string;
  firstLogin?: boolean;
  /** ISO time the account last opened the app, stamped by Code.gs. */
  lastSeenAt?: string;
  /** Where that open happened, when the phone had a fix. */
  lastSeenLat?: string | number;
  lastSeenLng?: string | number;
  lastSeenAcc?: string | number;
}

export interface Trip {
  id: string;
  ownerPhone: string;
  repPhone?: string;
  repName: string;
  timestamp: string;
  date: string;
  place: string;
  client: string;
  allowance: number;
  createdAt?: string;
  status?: ReviewStatus;
  isLocalQueue?: boolean;
  queueRequestId?: string;
  queueItemStatus?: 'queued' | 'failed';
}

export interface ExtraDay {
  id: string;
  ownerPhone: string;
  repName: string;
  timestamp: string;
  date: string;
  reason: string;
  proofUrl?: string;
  proofData?: string;
  createdAt?: string;
  status: ReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  isLocalQueue?: boolean;
  queueRequestId?: string;
  queueItemStatus?: 'queued' | 'failed';
}

export interface ClientLocation {
  id: string;
  clientName: string;
  place: string;
  mapsUrl: string;
  lat?: number | string;
  lng?: number | string;
  notes: string;
  createdByPhone: string;
  createdByName: string;
  createdAt: string;
  isLocalQueue?: boolean;
  queueRequestId?: string;
  queueItemStatus?: 'queued' | 'failed';
}

export interface SettlementProofImage {
  name: string;
  url?: string;
  dataUrl?: string;
  type?: string;
}

export interface SettlementExpense {
  name: string;
  amount: number;
  gratuity: number;
  type?: 'pounds' | 'cards' | 'other';
  proofImages?: SettlementProofImage[];
}

export interface Settlement {
  id: string;
  ownerPhone?: string;
  repName: string;
  date: string;
  receivedToday: number;
  priorBalance: number;
  totalCash: number;
  expenses: SettlementExpense[];
  spent: number;
  remaining: number;
  createdAt?: string;
  isCustody?: boolean;
  localQueueItem?: QueuedMutation | null;
}

export interface CloseDayInvoiceImage {
  name: string;
  url: string;
}

export interface CloseDaySheetRecord {
  id: string;
  ownerPhone: string;
  repName: string;
  timestamp: string;
  date: string;
  client: string;
  receivedQty: number;
  orderQty: number;
  vehicle: string;
  createdAt?: string;
  invoiceImages?: CloseDayInvoiceImage[];
}

export interface MonthlySummaryRow {
  repPhone: string;
  repName: string;
  days: number;
  allowance: number;
}

export interface AdminKpis {
  monthTripsCount: number;
  monthAllowanceTotal: number;
  activeRepsCount: number;
  locationsCount: number;
}

export interface QueuedMutation {
  requestId: string;
  action: string;
  payload: Record<string, any>;
  userPhone: string;
  createdAt: string;
  status: 'queued' | 'saving' | 'failed';
  error?: string;
  hasAttempted?: boolean;
  failCount?: number;
  queuedOffline?: boolean;
  localRecordId?: string;
}

export interface AppState {
  user: Account | null;
  accounts: Account[];
  trips: Trip[];
  extraDays: ExtraDay[];
  settlements: Settlement[];
  custodySettlements: Settlement[];
  closeDays: CloseDaySheetRecord[];
  custodyBalances: Record<string, number>;
  dispatches?: DispatchHistoryItem[];
  dispatchesSupported?: boolean;
  dispatchVehicles?: DispatchVehicleMapping[];
  dismissedDispatchVehicles?: string[];
  movementReports?: MovementReport[];
  monthlySummary: MonthlySummaryRow[];
  summaryMonth: string;
  adminKpis: AdminKpis | null;
  savedPlaces: string[];
  savedClients: string[];
  clientLocations: ClientLocation[];
  tripCount: number;
  tripAllowanceTotal: number;
  extraCount: number;
  pendingExtraCount: number;
  pendingExtraIds: string[];
  queueVersion: number;
  allowance: number;
}

export interface LabSampleResult {
  clientName: string;
  vehicleType?: string;
  emptyWeight: number;
  beforeBoil: number;
  afterBoil: number;
  sedimentWeight: number;
  waterPct: number;
  sedimentPct: number;
  acidPct: number;
  deductionPerTon: number;
}

/** A saved sample analysis: the figures a trip's shared image carries. */
export interface AnalysisRecord {
  id: string;
  /** YYYY-MM-DD — the day the analysis belongs to. */
  date: string;
  clientName: string;
  vehicleType: string;
  repName: string;
  repPhone?: string;
  emptyWeight: number;
  beforeBoil: number;
  afterBoil: number;
  sedimentWeight: number;
  waterPct: number;
  sedimentPct: number;
  acidPct: number;
  deductionPerTon: number;
  createdAt: string;
  /**
   * When the rep shared this analysis's image.
   * A string means shared, null means saved but never shared, and a record with
   * no value at all was stored before this field existed, so it cannot be classified.
   */
  sharedAt?: string | null;
}

export interface DailyClosingRecord {
  id: string;
  date: string;
  clientName?: string;
  quantity: string;
  orderedQuantity?: string;
  unit?: string;
  truckOwner: string;
  repName?: string;
  repPhone?: string;
  invoiceDataUrl: string;
  invoiceName: string;
  invoicePhotos?: ProofPhotoItem[];
  /** The analysis whose figures ride on this close's shared image. */
  analysisId?: string;
  /** The rep adopted the factory analysis instead: the strip carries words, not figures. */
  factoryAnalysis?: boolean;
  createdAt: string;
}

export interface ProofPhotoItem {
  id: string;
  dataUrl: string;
  name: string;
  url?: string;
  /** Server-side image id. When present without dataUrl, the bytes are fetched on demand. */
  imageId?: string;
}

export interface BasculeClientItem {
  id: string;
  clientName: string;
  amount: number;
  proofDataUrl: string;
  proofName: string;
  proofs?: ProofPhotoItem[];
}

export interface TollExpenseItem {
  id: string;
  label: string;
  amount: number;
  proofDataUrl: string;
  proofName: string;
  proofs?: ProofPhotoItem[];
}

export interface BasculeTollEntry {
  id: string;
  date: string;
  clientName: string;
  basculeAmount: number;
  tollAmount: number;
  basculeItems?: BasculeClientItem[];
  tollItems?: TollExpenseItem[];
  totalDeducted: number;
  balanceBefore: number;
  balanceAfter: number;
  notes: string;
  basculeProofDataUrl: string;
  basculeProofName: string;
  tollProofDataUrl: string;
  tollProofName: string;
  createdAt: string;
}

export interface BasculeTollLedger {
  fixedCustody: number;
  currentBalance: number;
  entries: BasculeTollEntry[];
}

export interface DispatchVehicleMapping {
  vehicleNumber: string;
  vehicleType: string;
  driverName: string;
  driverPhone: string;
  updatedAt: string;
}

export interface DispatchHistoryItem {
  id: string;
  vehicleType: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  driverName: string;
  driverPhone: string;
  hasRep: boolean;
  repName: string;
  repPhone: string;
  message: string;
  createdAt: string;
}

export type MovementReportType = 'departure' | 'return';

export interface MovementReport {
  id: string;
  type: MovementReportType;
  repName: string;
  ownerPhone?: string;
  reportedAt: string;
  moved: boolean | null;
  destinationTo: string;
  orderClient: string;
  vehicleType: string;
  papersOk: boolean | null;
  licencesOk: boolean | null;
  returned: boolean | null;
  hasProblems: boolean | null;
  notes: string;
  photoDataUrl?: string;
  photoUrl?: string;
  source?: string;
  day: string;
}

