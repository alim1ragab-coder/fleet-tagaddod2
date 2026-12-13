import React from 'react';
import {
  Banknote,
  CalendarPlus,
  ClipboardCheck,
  FileSpreadsheet,
  FlaskConical,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  Route,
  Scale,
  Send,
  ShieldCheck,
  Sun,
  Truck,
  UserCheck,
} from 'lucide-react';

interface IconProps {
  className?: string;
}

export function TankerTruckIcon({className = 'w-5 h-5'}: IconProps) {
  return <Truck className={className} />;
}

export function OilBeakerIcon({className = 'w-5 h-5'}: IconProps) {
  return <FlaskConical className={className} />;
}

export function DailyClosingIcon({className = 'w-5 h-5'}: IconProps) {
  return <ClipboardCheck className={className} />;
}

export function BasculeTollIcon({className = 'w-5 h-5'}: IconProps) {
  return <Scale className={className} />;
}

export function RouteAllowanceIcon({className = 'w-5 h-5'}: IconProps) {
  return <Route className={className} />;
}

export function ExtraShiftIcon({className = 'w-5 h-5'}: IconProps) {
  return <CalendarPlus className={className} />;
}

export function ClientGpsIcon({className = 'w-5 h-5'}: IconProps) {
  return <MapPin className={className} />;
}

export function SettlementWalletIcon({className = 'w-5 h-5'}: IconProps) {
  return <Banknote className={className} />;
}

export function RecordsLedgerIcon({className = 'w-5 h-5'}: IconProps) {
  return <FileSpreadsheet className={className} />;
}

export function DispatchSendIcon({className = 'w-5 h-5'}: IconProps) {
  return <Send className={className} />;
}

export function FleetAdminIcon({className = 'w-5 h-5'}: IconProps) {
  return <ShieldCheck className={className} />;
}

export function HeaderSunBadgeIcon({className = 'w-6 h-6'}: IconProps) {
  return <Sun className={className} />;
}

export function HeaderMoonBadgeIcon({className = 'w-6 h-6'}: IconProps) {
  return <Moon className={className} />;
}

export function HeaderUpdateBadgeIcon({className = 'w-6 h-6'}: IconProps) {
  return <RefreshCw className={className} />;
}

export function HeaderProfileBadgeIcon({className = 'w-6 h-6'}: IconProps) {
  return <UserCheck className={className} />;
}

export function HeaderLogoutBadgeIcon({className = 'w-6 h-6'}: IconProps) {
  return <LogOut className={className} />;
}
