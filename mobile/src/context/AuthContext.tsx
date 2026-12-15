import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { setAuthToken, setUnauthorizedHandler } from '@/services/ApiService';

export type Role = 'penumpang' | 'operator';

export type User = { id: string; name: string; email: string; role: Role };
export type Session = { token: string; user: User };

type AuthValue = {
  user: User | null;
  token: string | null;
  photoUri: string | null;
  setPhotoUri: (uri: string | null) => void;
  sessionExpired: boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setPhotoUri(null);
      setSession(null);
      setSessionExpired(true);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      photoUri,
      setPhotoUri,
      sessionExpired,
      signIn: (s: Session) => {
        setAuthToken(s.token);
        setSessionExpired(false);
        setSession(s);
      },
      signOut: () => {
        setAuthToken(null);
        setPhotoUri(null);
        setSession(null);
      },
    }),
    [session, photoUri, sessionExpired],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return ctx;
}
