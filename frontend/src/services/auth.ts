import { createClient, type Session } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
const authProvider = import.meta.env.VITE_AUTH_PROVIDER || 'supabase';
const authRedirectUrl = import.meta.env.VITE_SUPABASE_REDIRECT_URL || window.location.origin;

export const authConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const configuredAuthProvider = authProvider;
export const supabase = authConfigured ? createClient(supabaseUrl!, supabaseAnonKey!) : null;

const LOCAL_SESSION_KEY = 'kairon_session_user';
const LEGACY_DEMO_KEY = 'kairon_demo_user';
const REGISTERED_ACCOUNTS_KEY = 'kairon_registered_accounts';

export interface RegisteredUser {
  id: string;
  email: string;
  name: string;
  password?: string;
  workspaceName: string;
  role: string;
  createdAt: string;
  provider?: 'password' | 'google' | 'github';
  avatarUrl?: string;
  twoFactorVerified?: boolean;
  securityPin?: string;
}

export function getRegisteredUsers(): RegisteredUser[] {
  try {
    const raw = localStorage.getItem(REGISTERED_ACCOUNTS_KEY);
    if (raw === null) {
      return [];
    }
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveRegisteredUsers(users: RegisteredUser[]): void {
  localStorage.setItem(REGISTERED_ACCOUNTS_KEY, JSON.stringify(users));
}

export function deleteRegisteredUser(email: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  const current = getRegisteredUsers();
  const filtered = current.filter(u => u.email.toLowerCase() !== clean);
  saveRegisteredUsers(filtered);

  const session = getSessionUser();
  if (session && session.email.toLowerCase() === clean) {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    localStorage.removeItem(LEGACY_DEMO_KEY);
    localStorage.removeItem(CUSTOM_USERNAME_KEY);
    localStorage.removeItem('kairon_workspace_name');
    window.dispatchEvent(new CustomEvent('kairon-auth-change'));
  }
  return true;
}

export function findRegisteredUser(email: string): RegisteredUser | undefined {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return undefined;
  return getRegisteredUsers().find(u => u.email.toLowerCase() === clean);
}

export function registerUser(name: string, email: string, password: string, workspaceName?: string, securityPin?: string): RegisteredUser {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanName = (name || '').trim();
  const cleanPass = (password || '').trim();

  if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
    throw new Error('Please enter a valid work email address.');
  }
  if (!cleanName) {
    throw new Error('Please enter your full name.');
  }
  if (!cleanPass || cleanPass.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const existing = findRegisteredUser(cleanEmail);
  if (existing) {
    throw new Error(`An account with email "${cleanEmail}" already exists. Please sign in or use Forgot Password.`);
  }

  const cleanWs = (workspaceName || '').trim() || `${cleanName.split(' ')[0]}'s Workspace`;
  const cleanPin = (securityPin || '1234').replace(/\D/g, '').slice(0, 4) || '1234';

  const newUser: RegisteredUser = {
    id: 'user-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    email: cleanEmail,
    name: cleanName,
    password: cleanPass,
    workspaceName: cleanWs,
    role: 'Customer Success Lead',
    createdAt: new Date().toISOString(),
    provider: 'password',
    twoFactorVerified: true,
    securityPin: cleanPin
  };

  const currentList = getRegisteredUsers();
  currentList.push(newUser);
  saveRegisteredUsers(currentList);

  // Sync to session
  saveLocalSession(newUser.name, newUser.email, newUser.workspaceName);
  return newUser;
}

export function authenticateUser(email: string, password: string, securityPin?: string): RegisteredUser {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPass = (password || '').trim();
  const cleanPin = (securityPin || '').replace(/\D/g, '').slice(0, 4);

  if (!cleanEmail) {
    throw new Error('Please enter your work email.');
  }
  if (!cleanPass) {
    throw new Error('Please enter your password.');
  }

  const user = findRegisteredUser(cleanEmail);
  if (!user) {
    throw new Error(`No account found for "${cleanEmail}". Please check your email or create an account.`);
  }

  if (user.password && user.password !== cleanPass) {
    throw new Error('Incorrect password. Please verify your password or use Forgot password.');
  }

  // Validate 4-digit Security PIN if configured
  if (user.securityPin && cleanPin) {
    if (user.securityPin !== cleanPin) {
      throw new Error('Incorrect 4-digit security PIN. Please enter your valid 4-digit PIN.');
    }
  }

  // Update session
  saveLocalSession(user.name, user.email, user.workspaceName);
  return user;
}

export function resetUserPassword(email: string, newPassword: string): RegisteredUser {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPass = (newPassword || '').trim();

  if (!cleanEmail) throw new Error('Please enter your email address.');
  if (!cleanPass || cleanPass.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const users = getRegisteredUsers();
  const index = users.findIndex(u => u.email.toLowerCase() === cleanEmail);
  if (index === -1) {
    throw new Error(`No registered account found with email "${cleanEmail}".`);
  }

  users[index].password = cleanPass;
  saveRegisteredUsers(users);
  return users[index];
}

export function syncGoogleUser(
  email: string,
  name?: string,
  workspaceName?: string,
  provider: 'google' | 'github' = 'google',
): RegisteredUser {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid account email address.');
  }

  const existing = findRegisteredUser(cleanEmail);
  if (existing) {
    if (name?.trim() && !existing.name) {
      existing.name = name.trim();
    }
    if (existing.provider !== provider) {
      existing.provider = provider;
    }
    saveRegisteredUsers(getRegisteredUsers().map(u => (u.email.toLowerCase() === cleanEmail ? existing : u)));
    saveLocalSession(existing.name, existing.email, existing.workspaceName);
    return existing;
  }

  const cleanName = (name || '').trim() || parseNameFromEmail(cleanEmail);
  const cleanWs = (workspaceName || '').trim() || `${cleanName.split(' ')[0]}'s Workspace`;

  const newUser: RegisteredUser = {
    id: `user-${provider}-` + Date.now().toString(36),
    email: cleanEmail,
    name: cleanName,
    password: '',
    workspaceName: cleanWs,
    role: 'Customer Success Lead',
    createdAt: new Date().toISOString(),
    provider
  };

  const list = getRegisteredUsers();
  list.push(newUser);
  saveRegisteredUsers(list);

  saveLocalSession(newUser.name, newUser.email, newUser.workspaceName);
  return newUser;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export type DemoUser = SessionUser;

export function getSessionUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY) || localStorage.getItem(LEGACY_DEMO_KEY);
    if (raw) return JSON.parse(raw);
    return null;
  } catch {
    return null;
  }
}

export const getDemoUser = getSessionUser;

export function isLocalSession(): boolean {
  return Boolean(getSessionUser());
}

export const isDemoSession = isLocalSession;

export function parseNameFromEmail(email: string): string {
  const prefix = (email || '').split('@')[0] || 'User';
  return prefix
    .replace(/[._-]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ') || 'Workspace Member';
}

const CUSTOM_USERNAME_KEY = 'kairon_custom_username';

export function getStoredCustomUsername(): string | null {
  return localStorage.getItem(CUSTOM_USERNAME_KEY);
}

export function setStoredCustomUsername(username: string): void {
  if (username && username.trim()) {
    localStorage.setItem(CUSTOM_USERNAME_KEY, username.trim());
    const existing = getSessionUser();
    if (existing) {
      existing.name = username.trim();
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(existing));
    }
    window.dispatchEvent(new CustomEvent('kairon-auth-change'));
  }
}

export function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return ((name || 'WM').slice(0, 2)).toUpperCase();
}

export function saveLocalSession(name?: string, email?: string, workspaceName?: string) {
  localStorage.removeItem('kairon_explicit_logout');
  const cleanEmail = email?.trim() || '';
  const customSaved = getStoredCustomUsername();
  const cleanName = name?.trim() || customSaved || parseNameFromEmail(cleanEmail);
  if (name?.trim()) {
    localStorage.setItem(CUSTOM_USERNAME_KEY, name.trim());
  }
  if (workspaceName?.trim()) {
    localStorage.setItem('kairon_workspace_name', workspaceName.trim());
  }
  const user: SessionUser = {
    id: 'user-' + Date.now().toString(36),
    email: cleanEmail,
    name: cleanName,
    role: 'Customer Success Manager'
  };
  localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(user));
  localStorage.removeItem(LEGACY_DEMO_KEY);
  window.dispatchEvent(new CustomEvent('kairon-auth-change'));
  return user;
}

export const signInDemo = saveLocalSession;

export async function getAuthSession(): Promise<Session | null> {
  const demo = getDemoUser();
  const customSaved = getStoredCustomUsername();
  if (demo) {
    const effectiveName = customSaved || demo.name;
    const ws = localStorage.getItem('kairon_workspace_name') || 'My Workspace';
    return {
      access_token: 'local-session-token',
      token_type: 'bearer',
      expires_in: 86400,
      refresh_token: 'local-refresh-token',
      user: {
        id: demo.id,
        app_metadata: {},
        user_metadata: { full_name: effectiveName, role: demo.role, workspace_name: ws },
        aud: 'authenticated',
        created_at: new Date().toISOString(),
        email: demo.email
      }
    } as unknown as Session;
  }
  if (!supabase) return null;
  try {
    const sessionPromise = supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      if (data.session?.user && customSaved) {
        data.session.user.user_metadata = {
          ...data.session.user.user_metadata,
          full_name: customSaved
        };
      }
      return data.session;
    });

    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 800);
    });

    return await Promise.race([sessionPromise, timeoutPromise]);
  } catch (err) {
    console.warn('Supabase session initialization skipped (offline/unreachable):', err);
    return null;
  }
}

export function subscribeToAuthState(onSessionChange: (session: Session | null) => void) {
  const handleDemoChange = () => {
    void getAuthSession().then(onSessionChange);
  };
  window.addEventListener('kairon-auth-change', handleDemoChange);
  
  let unsubscribeSupabase = () => {};
  if (supabase) {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isDemoSession()) {
        onSessionChange(session);
      }
    });
    unsubscribeSupabase = () => data.subscription.unsubscribe();
  }

  return () => {
    window.removeEventListener('kairon-auth-change', handleDemoChange);
    unsubscribeSupabase();
  };
}

export function createLocalSession(name?: string, email?: string, workspaceName?: string): Session {
  const user = saveLocalSession(name, email, workspaceName);
  const ws = workspaceName || localStorage.getItem('kairon_workspace_name') || 'My Workspace';
  return {
    access_token: 'local-session-token',
    token_type: 'bearer',
    expires_in: 86400,
    refresh_token: 'local-refresh-token',
    user: {
      id: user.id,
      app_metadata: {},
      user_metadata: { full_name: user.name, role: user.role, workspace_name: ws },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
      email: user.email
    }
  } as unknown as Session;
}

export async function signInWithPassword(email: string, password: string, customUsername?: string, securityPin?: string): Promise<Session | null> {
  const cleanEmail = email.trim();
  if (customUsername?.trim()) {
    localStorage.setItem(CUSTOM_USERNAME_KEY, customUsername.trim());
  }
  if (!supabase || configuredAuthProvider === 'local' || !authConfigured) {
    const user = authenticateUser(cleanEmail, password, securityPin);
    return createLocalSession(user.name, user.email, user.workspaceName);
  }
  try {
    const signInPromise = supabase.auth.signInWithPassword({ email: cleanEmail, password });
    const timeoutPromise = new Promise<{ data: any; error: any }>((resolve) => {
      setTimeout(() => resolve({ data: null, error: new Error('Network timeout') }), 1000);
    });
    const { data, error } = await Promise.race([signInPromise, timeoutPromise]);
    if (!error && data?.session) {
      if (customUsername?.trim()) {
        try {
          await supabase.auth.updateUser({ data: { full_name: customUsername.trim() } });
        } catch {}
      }
      localStorage.removeItem(LOCAL_SESSION_KEY);
      localStorage.removeItem(LEGACY_DEMO_KEY);
      return data.session;
    }
    throw new Error(error?.message || 'Authentication rejected');
  } catch (err: any) {
    // If Supabase rejected or was unreachable, authenticate against local registered accounts
    const user = authenticateUser(cleanEmail, password, securityPin);
    return createLocalSession(user.name, user.email, user.workspaceName);
  }
}

export async function signUpWithPassword(email: string, password: string, name: string, workspaceName?: string, securityPin?: string): Promise<Session | null> {
  const cleanEmail = email.trim();
  const cleanName = name.trim() || getStoredCustomUsername() || parseNameFromEmail(cleanEmail);
  if (name.trim()) {
    localStorage.setItem(CUSTOM_USERNAME_KEY, name.trim());
  }
  if (!supabase || configuredAuthProvider === 'local' || !authConfigured) {
    const user = registerUser(cleanName, cleanEmail, password, workspaceName, securityPin);
    return createLocalSession(user.name, user.email, user.workspaceName);
  }
  try {
    const signUpPromise = supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: { data: { full_name: cleanName }, emailRedirectTo: authRedirectUrl }
    });
    const timeoutPromise = new Promise<{ data: any; error: any }>((resolve) => {
      setTimeout(() => resolve({ data: null, error: new Error('Network timeout') }), 1000);
    });
    const { data, error } = await Promise.race([signUpPromise, timeoutPromise]);
    if (!error && data?.session) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
      localStorage.removeItem(LEGACY_DEMO_KEY);
      return data.session;
    }
    throw new Error(error?.message || 'Sign up rejected');
  } catch (err: any) {
    const user = registerUser(cleanName, cleanEmail, password, workspaceName);
    return createLocalSession(user.name, user.email, user.workspaceName);
  }
}

export async function signInWithGoogle(): Promise<void> {
  if (supabase && authProvider === 'supabase') {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: authRedirectUrl }
      });
      if (!error) return;
      console.warn('Supabase Google OAuth error:', error.message);
    } catch (err) {
      console.warn('Supabase Google OAuth exception:', err);
    }
  }
}

export async function signInWithGithub(): Promise<void> {
  if (supabase && authProvider === 'supabase') {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'github',
        options: { redirectTo: authRedirectUrl }
      });
      if (!error) return;
      console.warn('Supabase GitHub OAuth error:', error.message);
    } catch (err) {
      console.warn('Supabase GitHub OAuth exception:', err);
    }
  }
}

export async function signOutUser() {
  localStorage.setItem('kairon_explicit_logout', 'true');
  localStorage.removeItem(LOCAL_SESSION_KEY);
  localStorage.removeItem(LEGACY_DEMO_KEY);
  localStorage.removeItem(CUSTOM_USERNAME_KEY);
  localStorage.removeItem('kairon_workspace_name');
  window.dispatchEvent(new CustomEvent('kairon-auth-change'));
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

