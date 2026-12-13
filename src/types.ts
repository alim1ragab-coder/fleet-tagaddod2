export type TabId =
  | 'homeTab'
  | 'analysisTab'
  | 'dailyClosingTab'
  | 'basculeTollsTab'
  | 'newTripTab'
  | 'extraDayTab'
  | 'locationsTab'
  | 'settlementTab'
  | 'recordsTab'
  | 'dispatchTab'
  | 'adminTab';

export type RecordsSubView = 'home' | 'trips' | 'extra' | 'summary' | 'closings';

export interface Account {
  phone: string;
  name: string;
  role: 'admin' | 'rep' | string;
  firstLogin?: boolean;
  avatar?: string;
}

export interface Trip {
  id: string;
  date: string;
  place: string;
  client: string;
  allowance: number;
  ownerPhone?: string;
  repPhone?: string;
  repName?: string;
  timestamp?: string;
  createdAt?: string;
  status?: string;
  queueRequestId?: string;
  queueItemStatus?: 'queued' | 'failed';
  isLocalQueue?: boolean;
}

export interface ExtraDay {
  id: string;
  date: string;
  reason: string;
  ownerPhone?: string;
  repPhone?: string;
  repName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'sync-pending' | 'sync-failed' | string;
  proofData?: string;
  proofName?: string;
  proofType?: string;
  timestamp?: string;
  createdAt?: string;
  reviewedBy?: string;
  queueRequestId?: string;
  queueItemStatus?: 'queued' | 'failed';
  isLocalQueue?: boolean;
}

export interface SettlementExpense {
  name: string;
  amount: number;
  gratuity?: number;
  type?: 'pounds' | 'cards' | string;
  proofImages?: {dataUrl: string; name: string; type: string}[];
}

export interface Settlement {
  id: string;
  date: string;
  ownerPhone?: string;
  repPhone?: string;
  repName: string;
  receivedToday: number;
  priorBalance: number;
  expenses: SettlementExpense[];
  isCustody?: boolean;
  notes?: string;
  timestamp?: string;
  createdAt?: string;
}

export interface CloseDaySheetRecord {
  id: string;
  ownerPhone?: string;
  repName?: string;
  timestamp?: string;
  date: string;
  client: string;
  receivedQty: number;
  orderQty: number;
  vehicle: string;
  createdAt?: string;
}

export interface DailyClosingRecord {
  id: string;
  date: string;
  clientName: string;
  orderedQuantity: number;
  quantity: number;
  truckOwner: string;
  notes?: string;
  createdAt?: string;
}

export interface BasculeTollProof {
  id?: string;
  dataUrl: string;
  name?: string;
}

export interface BasculeTollItem {
  id?: string;
  clientName: string;
  amount: number;
  proofs?: BasculeTollProof[];
}

export interface TollReceiptItem {
  id?: string;
  label?: string;
  amount: number;
  proofs?: BasculeTollProof[];
}

export interface BasculeTollEntry {
  id: string;
  date: string;
  balanceBefore: number;
  totalDeducted: number;
  balanceAfter: number;
  basculeItems: BasculeTollItem[];
  tollItems: TollReceiptItem[];
  notes?: string;
  createdAt?: string;
}

export interface BasculeTollLedger {
  fixedCustody: number;
  currentBalance: number;
  entries: BasculeTollEntry[];
}

export interface ClientLocation {
  id: string;
  clientName: string;
  place: string;
  mapsUrl: string;
  lat?: number | string;
  lng?: number | string;
  notes?: string;
  ownerPhone?: string;
  createdByPhone?: string;
  createdByName?: string;
  createdAt?: string;
  status?: string;
  queueRequestId?: string;
  queueItemStatus?: 'queued' | 'failed';
  isLocalQueue?: boolean;
}

export interface DispatchRecord {
  id: string;
  date: string;
  vehicleNumber: string;
  vehicleType?: string;
  driverName?: string;
  driverPhone?: string;
  repPhone?: string;
  repName?: string;
  clientName?: string;
  place?: string;
  routeFrom?: string;
  routeTo?: string;
  message?: string;
  notes?: string;
  createdAt?: string;
  timestamp?: string;
}

export interface MonthlySummaryRow {
  month?: string;
  phone: string;
  name: string;
  tripCount?: number;
  tripAllowance?: number;
  approvedExtraCount?: number;
  pendingExtraCount?: number;
  closeDayCount?: number;
  totalReceivedQty?: number;
  totalOrderQty?: number;
  topClients?: {client: string; count: number}[];
}

export interface AdminKpis {
  totalAccounts?: number;
  activeReps?: number;
  monthTrips?: number;
  monthAllowanceTotal?: number;
  pendingExtraCount?: number;
  monthCloseDaysCount?: number;
  monthReceivedQtyTotal?: number;
  totalLocations?: number;
}

export interface LabSampleResult {
  clientName: string;
  vehicleType: string;
  emptyWeight: number;
  beforeBoil: number;
  afterBoil: number;
  sedimentWeight: number;
  waterPct: number;
  sedimentPct: number;
  acidPct: number;
  deductionPerTon: number;
}

export interface QueuedMutation {
  requestId: string;
  action: string;
  payload: Record<string, any>;
  userPhone: string;
  createdAt: string;
  status: 'queued' | 'failed';
  error: string;
  hasAttempted: boolean;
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
  dispatches: DispatchRecord[];
  dispatchesSupported: boolean;
  queueVersion: number;
  allowance: number;
}
