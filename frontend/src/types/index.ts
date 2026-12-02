export interface AuthUser {
  id: number;
  email: string;
  username: string;
  fullName: string;
  phone?: string | null;
  roleId: number;
  roleName: string;
  roleDisplayName: string;
  permissions: string[];
  technicianId?: number | null;
}

export type DeviceCategory = string;

export interface DeviceCategoryOption {
  id?: number;
  value: string;
  label: string;
  isSystem?: boolean;
}

export type JobStatus =
  | 'RECEIVED'
  | 'UNDER_INSPECTION'
  | 'ESTIMATE_PENDING'
  | 'WAITING_FOR_APPROVAL'
  | 'WAITING_FOR_PARTS'
  | 'IN_PROGRESS'
  | 'TESTING'
  | 'READY_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type JobPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type GstType = 'NONE' | 'CGST_SGST' | 'IGST';
export type PaymentMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'OTHER';
export type PaymentType = 'ADVANCE' | 'PARTIAL' | 'FINAL' | 'REFUND';

export const DEVICE_CATEGORIES: DeviceCategoryOption[] = [
  { value: 'DESKTOP_COMPUTER', label: 'Desktop Computer' },
  { value: 'LAPTOP', label: 'Laptop' },
  { value: 'PRINTER', label: 'Printer' },
  { value: 'SERVER', label: 'Server' },
  { value: 'NAS_STORAGE', label: 'NAS Storage' },
  { value: 'CCTV_CAMERA', label: 'CCTV Camera' },
  { value: 'DVR_NVR', label: 'DVR / NVR' },
  { value: 'MONITOR', label: 'Monitor' },
  { value: 'UPS', label: 'UPS' },
  { value: 'NETWORKING_DEVICES', label: 'Networking Devices' },
  { value: 'ROUTER', label: 'Router' },
  { value: 'SWITCH', label: 'Switch' },
  { value: 'SCANNER', label: 'Scanner' },
  { value: 'PROJECTOR', label: 'Projector' },
  { value: 'KEYBOARD_MOUSE', label: 'Keyboard / Mouse' },
  { value: 'OTHER_DEVICES', label: 'Other Devices' },
];

export const JOB_STATUSES: { value: JobStatus; label: string }[] = [
  { value: 'RECEIVED', label: 'Received' },
  { value: 'UNDER_INSPECTION', label: 'Under Inspection' },
  { value: 'ESTIMATE_PENDING', label: 'Estimate Pending' },
  { value: 'WAITING_FOR_APPROVAL', label: 'Waiting for Customer Approval' },
  { value: 'WAITING_FOR_PARTS', label: 'Waiting for Spare Parts' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'TESTING', label: 'Testing' },
  { value: 'READY_FOR_DELIVERY', label: 'Ready for Delivery' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CREDIT_CARD', label: 'Credit Card' },
  { value: 'DEBIT_CARD', label: 'Debit Card' },
  { value: 'OTHER', label: 'Other' },
];

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
  'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan',
  'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Chandigarh', 'Puducherry',
];

export interface Customer {
  id: number;
  customerCode: string;
  name: string;
  mobile: string;
  whatsappNumber?: string | null;
  alternateNumber?: string | null;
  email?: string | null;
  gstNumber?: string | null;
  companyName?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  notes?: string | null;
  registrationDate: string;
  outstandingBalance?: number;
  totalBilled?: number;
  _count?: { devices: number; jobCards: number; payments: number };
}

export interface Device {
  id: number;
  customerId: number;
  category: DeviceCategory;
  brand: string;
  modelNumber: string;
  serialNumber?: string | null;
  productDescription?: string | null;
  accessoriesReceived?: string | null;
  physicalCondition?: string | null;
  warrantyStatus?: string | null;
  purchaseDate?: string | null;
  customer?: { id: number; customerCode: string; name: string; mobile: string };
  _count?: { jobCards: number };
}

export interface Technician {
  id: number;
  userId?: number | null;
  employeeCode: string;
  name: string;
  mobile: string;
  email?: string | null;
  specialization?: string | null;
  isActive: boolean;
  joinedDate: string;
  notes?: string | null;
  user?: { id: number; username: string; email: string; isActive: boolean } | null;
  stats?: {
    totalAssigned: number;
    completed: number;
    pending: number;
    cancelled: number;
    completionRate: number;
    revenueGenerated: number;
  };
}

export interface InventoryItem {
  id: number;
  productCode: string;
  productName: string;
  category: string;
  brand?: string | null;
  purchasePrice: number | string;
  sellingPrice: number | string;
  gstRate: number | string;
  currentStock: number;
  minStock: number;
  supplier?: string | null;
  stockLocation?: string | null;
  unit: string;
  isActive: boolean;
}

export interface CompanySettings {
  id: number;
  appName?: string;
  companyName: string;
  logoUrl?: string | null;
  address: string;
  city: string;
  state: string;
  pincode: string;
  mobile: string;
  whatsappNumber: string;
  email: string;
  website?: string | null;
  gstin?: string | null;
  invoicePrefix: string;
  jobCardPrefix: string;
  receiptPrefix: string;
  termsAndConditions: string;
  currency: string;
  currencySymbol: string;
  dateFormat: string;
  timezone: string;
  defaultLanguage?: string;
  defaultGstRate: number | string;
  enableGst: boolean;
  defaultReceiptFormat: 'A4' | 'THERMAL_80' | 'THERMAL_58';
  defaultPrinterFormat: 'A4' | 'THERMAL_80' | 'THERMAL_58';
  whatsappEnabled: boolean;
  whatsappDeliveryMode?: 'CLOUD_API' | 'WHATSAPP_WEB' | 'WHATSAPP_APP';
  whatsappAutoNotify: boolean;
  whatsappPhoneNumberId?: string | null;
  whatsappBusinessAccountId?: string | null;
  whatsappWebhookVerifyToken?: string | null;
  hasWhatsappAccessToken?: boolean;
  notifyOnStatuses: string[];
}

export type ReplacementStatus =
  | 'RECEIVED'
  | 'UNDER_INSPECTION'
  | 'UNDER_PROCESS'
  | 'WAITING_FOR_APPROVAL'
  | 'WAITING_FOR_PARTS'
  | 'READY_FOR_COLLECTION'
  | 'COMPLETED'
  | 'DELIVERED'
  | 'CANCELLED';

export const REPLACEMENT_STATUSES: { value: ReplacementStatus; label: string; color: string }[] = [
  { value: 'RECEIVED', label: 'Product Received', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' },
  { value: 'UNDER_INSPECTION', label: 'Under Inspection', color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300' },
  { value: 'UNDER_PROCESS', label: 'Under Process', color: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  { value: 'WAITING_FOR_APPROVAL', label: 'Waiting Approval', color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300' },
  { value: 'WAITING_FOR_PARTS', label: 'Waiting for Parts', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300' },
  { value: 'READY_FOR_COLLECTION', label: 'Ready for Collection', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  { value: 'COMPLETED', label: 'Replacement Completed', color: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300' },
  { value: 'DELIVERED', label: 'Delivered to Customer', color: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' },
  { value: 'CANCELLED', label: 'Cancelled / Rejected', color: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300' },
];

export interface ReplacementItem {
  id: number;
  replacementId: number;
  itemDescription: string;
  oldSerialNo?: string | null;
  newSerialNo?: string | null;
  quantity: number;
  status: string;
  notes?: string | null;
}

export interface Replacement {
  id: number;
  ticketNumber: string;
  customerId: number;
  customer?: Customer;
  assignedUserId?: number | null;
  assignedUser?: { id: number; fullName: string; username?: string; email?: string } | null;
  createdById?: number | null;
  createdBy?: { id: number; fullName: string } | null;
  status: ReplacementStatus;
  priority: JobPriority;
  productName: string;
  brand?: string | null;
  model?: string | null;
  oldSerialNo?: string | null;
  newSerialNo?: string | null;
  reportedIssue: string;
  diagnosisRemarks?: string | null;
  replacementReason?: string | null;
  warrantyStatus?: string | null;
  purchaseInvoiceNo?: string | null;
  purchaseDate?: string | null;
  receivedDate: string;
  expectedDate?: string | null;
  completedDate?: string | null;
  deliveredDate?: string | null;
  receiptPdfUrl?: string | null;
  customerNotes?: string | null;
  internalNotes?: string | null;
  createdAt: string;
  items?: ReplacementItem[];
  _count?: {
    messages?: number;
    conversations?: number;
  };
}

export interface WhatsAppContact {
  id: number;
  phone: string;
  name: string;
  profilePicUrl?: string | null;
  customerId?: number | null;
  customer?: Customer | null;
  notes?: string | null;
}

export interface WhatsAppLabel {
  id: number;
  name: string;
  color: string;
  description?: string | null;
  isSystem?: boolean;
}

export interface WhatsAppConversationLabel {
  conversationId: number;
  labelId: number;
  label: WhatsAppLabel;
}

export interface WhatsAppInternalNote {
  id: number;
  conversationId: number;
  authorId: number;
  author: { id: number; fullName: string; username: string };
  note: string;
  isPinned: boolean;
  createdAt: string;
}

export interface WhatsAppMedia {
  id: number;
  messageId: number;
  metaMediaId?: string | null;
  mediaType: string;
  mimeType: string;
  fileName?: string | null;
  fileSize?: number | null;
  fileUrl: string;
  caption?: string | null;
}

export interface WhatsAppMessage {
  id: number;
  conversationId: number;
  customerId?: number | null;
  replacementId?: number | null;
  senderId?: number | null;
  sender?: { id: number; fullName: string; username: string } | null;
  metaMessageId?: string | null;
  direction: 'INBOUND' | 'OUTBOUND';
  messageType: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'TEMPLATE' | 'QUICK_REPLY' | 'INTERACTIVE' | 'LOCATION' | 'CONTACT';
  body?: string | null;
  caption?: string | null;
  contextMessageId?: string | null;
  isForwarded?: boolean;
  templateCode?: string | null;
  templateParams?: Record<string, string> | null;
  status: 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  errorCode?: string | null;
  errorMessage?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  createdAt: string;
  media?: WhatsAppMedia | null;
  replyToMessageId?: number | null;
  replyToMessage?: WhatsAppMessage | null;
}

export interface WhatsAppConversation {
  id: number;
  accountId?: number | null;
  contactId: number;
  contact: WhatsAppContact;
  customerId?: number | null;
  customer?: Customer | null;
  replacementId?: number | null;
  replacement?: Replacement | null;
  assignedStaffId?: number | null;
  assignedStaff?: { id: number; fullName: string; username: string } | null;
  status: 'OPEN' | 'PENDING' | 'RESOLVED' | 'CLOSED';
  isPinned: boolean;
  isArchived: boolean;
  unreadCount: number;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  lastMessageDirection?: 'INBOUND' | 'OUTBOUND' | null;
  lastCustomerMessageAt?: string | null;
  serviceWindowExpiresAt?: string | null;
  createdAt: string;
  labels?: WhatsAppConversationLabel[];
  internalNotes?: WhatsAppInternalNote[];
  messages?: WhatsAppMessage[];
  serviceWindow?: {
    isOpen: boolean;
    remainingMs: number;
    remainingHours: number;
    remainingMinutes: number;
    expiresAt: string | null;
  };
}

export interface WhatsAppTemplate {
  id: number;
  code: string;
  name: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  language: string;
  headerType?: string | null;
  headerContent?: string | null;
  body: string;
  footer?: string | null;
  buttons?: any;
  exampleVariables?: any;
  triggerStatus?: ReplacementStatus | null;
  status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  isSystem?: boolean;
}

export interface WhatsAppQuickReply {
  id: number;
  shortcut: string;
  title: string;
  category: string;
  content: string;
  variables?: string[];
  usageCount: number;
  isActive: boolean;
}
