// app/lib/hooks/useAuth.ts
import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { isTokenExpired, isTokenExpiringSoon } from '../auth-helpers';

export interface UseAuthReturn {
  session: any;
  status: 'loading' | 'authenticated' | 'unauthenticated';
  user: any;
  isLoading: boolean;
  isAuthenticated: boolean;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  checkTokenExpiry: () => boolean;
}

export function useAuth(): UseAuthReturn {
  const { data: session, status, update } = useSession();
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status !== 'loading') {
      setIsLoading(false);
    }
  }, [status]);

  const logout = async () => {
    try {
      await signOut({ 
        redirect: true, 
        callbackUrl: '/auth/signin' 
      });
    } catch (error) {
      console.error('Logout error:', error);
      // Force redirect even if signOut fails
      router.push('/auth/signin');
    }
  };

  const refreshSession = async () => {
    try {
      await update();
    } catch (error) {
      console.error('Session refresh error:', error);
    }
  };

  const checkTokenExpiry = (): boolean => {
    if (!session?.user?.accessToken) return true;
    
    // Check if token is expired or expiring soon
    return isTokenExpired(session.user.accessToken) || 
           isTokenExpiringSoon(session.user.accessToken, 5);
  };

  return {
    session,
    status,
    user: session?.user,
    isLoading,
    isAuthenticated: status === 'authenticated',
    logout,
    refreshSession,
    checkTokenExpiry,
  };
}

// Hook for protected routes
export function useProtectedRoute(redirectTo = '/auth/signin') {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push(redirectTo);
    }
  }, [isAuthenticated, isLoading, router, redirectTo]);

  return { isAuthenticated, isLoading };
}

// Hook for checking user permissions
export function useUserPermissions() {
  const { user } = useAuth();
  
  const hasPermission = (permission: string): boolean => {
    if (!user) return false;
    
    // Check user positions for permissions
    const positions = user.positions?.toLowerCase() || '';
    
    // Define permission mappings
    const permissionMap: Record<string, string[]> = {
      'admin': ['admin', 'superuser', 'manager'],
      'manager': ['admin', 'superuser', 'manager', 'supervisor'],
      'user': ['admin', 'superuser', 'manager', 'supervisor', 'user'],
      'read_only': ['admin', 'superuser', 'manager', 'supervisor', 'user', 'viewer'],
    };
    
    return permissionMap[permission]?.some(pos => positions.includes(pos)) || false;
  };

  const hasRole = (role: string): boolean => {
    if (!user) return false;
    return user.positions?.toLowerCase().includes(role.toLowerCase()) || false;
  };

  return {
    hasPermission,
    hasRole,
    userRoles: user?.positions?.split(',').map((r: string) => r.trim()) || [],
  };
}

// Hook for session monitoring
export function useSessionMonitor() {
  const { session, checkTokenExpiry, refreshSession } = useAuth();
  const [isExpiring, setIsExpiring] = useState(false);

  useEffect(() => {
    if (!session?.user?.accessToken) return;

    const checkExpiry = () => {
      const expiring = checkTokenExpiry();
      setIsExpiring(expiring);
      
      if (expiring) {
        // Try to refresh the session
        refreshSession();
      }
    };

    // Check immediately
    checkExpiry();

    // Set up interval to check every minute
    const interval = setInterval(checkExpiry, 60 * 1000);

    return () => clearInterval(interval);
  }, [session, checkTokenExpiry, refreshSession]);

  return { isExpiring };
}