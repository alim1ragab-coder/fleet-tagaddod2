import {ReactNode, createContext, useContext} from 'react';

interface AdminPinContextValue {
  /** The signed-in account's phone, used to confirm the PIN with the server. */
  phone: string;
  /** Only an admin session is asked to re-confirm a destructive action. */
  isAdmin: boolean;
}

const AdminPinContext = createContext<AdminPinContextValue>({phone: '', isAdmin: false});

/**
 * Carries the signed-in admin's phone down to the shared confirmation dialog so
 * destructive admin actions can ask for the PIN again at the moment they run.
 * A rep session keeps the old flow: no PIN prompt anywhere.
 */
export function AdminPinProvider({
  phone,
  isAdmin,
  children,
}: {
  phone: string;
  isAdmin: boolean;
  children: ReactNode;
}) {
  return (
    <AdminPinContext.Provider value={{phone, isAdmin}}>{children}</AdminPinContext.Provider>
  );
}

export function useAdminPin(): AdminPinContextValue {
  return useContext(AdminPinContext);
}
