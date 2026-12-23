import React, { createContext, useContext } from 'react';

export type HeaderProfileContextValue = {
  profilePhoto?: string | null;
  photoHeaders?: Record<string, string>;
  profileInitials?: string;
  unreadNotifCount?: number;
  onOpenNotifications?: () => void;
};

const HeaderProfileContext = createContext<HeaderProfileContextValue>({});

export function HeaderProfileProvider({
  value,
  children,
}: {
  value: HeaderProfileContextValue;
  children: React.ReactNode;
}) {
  return (
    <HeaderProfileContext.Provider value={value}>
      {children}
    </HeaderProfileContext.Provider>
  );
}

export function useHeaderProfile(): HeaderProfileContextValue {
  return useContext(HeaderProfileContext);
}
