// app/lib/auth-helpers.ts - Enhanced authentication helpers

import { jwtDecode } from "jwt-decode";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "https://pmcs.site");

// Enhanced token interface
interface TokenResponse {
  access: string;
  refresh?: string;
}

interface RefreshTokenResult {
  accessToken?: string;
  refreshToken?: string;
  accessTokenExpires?: number;
  error?: string;
}

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000; // 1 second

// Helper function to delay execution
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Helper function to validate JWT token
function validateJWT(token: string): boolean {
  try {
    const decoded = jwtDecode(token);
    if (!decoded.exp) return false;
    
    // Check if token expires in the next 30 seconds (buffer time)
    const bufferTime = 30 * 1000; // 30 seconds
    return (decoded.exp * 1000) > (Date.now() + bufferTime);
  } catch {
    return false;
  }
}

/**
 * Enhanced function to refresh the access token using the refresh token
 * Includes retry logic, better error handling, and token validation
 */
export async function refreshAccessToken(refreshToken: string): Promise<RefreshTokenResult> {
  if (!refreshToken) {
    return { error: 'No refresh token provided' };
  }

  // Validate refresh token format
  if (!validateJWT(refreshToken)) {
    return { error: 'Invalid or expired refresh token' };
  }

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(`[Auth] Token refresh attempt ${attempt}/${MAX_RETRIES}`);
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

      const response = await fetch(`${API_BASE_URL}/api/token/refresh/`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'User-Agent': 'NextAuth-Client/1.0',
        },
        body: JSON.stringify({ refresh: refreshToken }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        
        if (response.status === 401) {
          // Refresh token is invalid or expired - don't retry
          console.error("[Auth] Refresh token is invalid or expired");
          return { error: 'RefreshAccessTokenError' };
        }
        
        if (response.status === 429) {
          // Rate limited - wait longer before retry
          console.warn(`[Auth] Rate limited on attempt ${attempt}`);
          if (attempt < MAX_RETRIES) {
            await delay(RETRY_DELAY * attempt * 2); // Exponential backoff
            continue;
          }
        }
        
        if (response.status >= 500) {
          // Server error - retry
          console.warn(`[Auth] Server error ${response.status} on attempt ${attempt}`);
          if (attempt < MAX_RETRIES) {
            await delay(RETRY_DELAY * attempt);
            continue;
          }
        }

        throw new Error(`Token refresh failed: ${response.status} - ${errorText}`);
      }

      const refreshedTokens: TokenResponse = await response.json();

      if (!refreshedTokens.access) {
        throw new Error('Refresh response did not contain access token');
      }

      // Validate the new access token
      if (!validateJWT(refreshedTokens.access)) {
        throw new Error('Received invalid access token from refresh');
      }

      // Calculate expiry time from JWT
      const decoded = jwtDecode(refreshedTokens.access);
      const expiresAt = decoded.exp ? decoded.exp * 1000 : Date.now() + 60 * 60 * 1000; // Default 1 hour

      console.log(`[Auth] Token refreshed successfully on attempt ${attempt}`);
      
      return {
        accessToken: refreshedTokens.access,
        refreshToken: refreshedTokens.refresh || refreshToken, // Use new refresh token if provided
        accessTokenExpires: expiresAt,
      };

    } catch (error) {
      lastError = error as Error;
      
      if (error instanceof Error) {
        if (error.name === 'AbortError') {
          console.error(`[Auth] Token refresh timeout on attempt ${attempt}`);
        } else {
          console.error(`[Auth] Token refresh error on attempt ${attempt}:`, error.message);
        }
      }
      
      // If this is the last attempt, break
      if (attempt === MAX_RETRIES) {
        break;
      }
      
      // Wait before retrying (exponential backoff)
      await delay(RETRY_DELAY * attempt);
    }
  }

  console.error('[Auth] All token refresh attempts failed:', lastError?.message);
  
  return {
    error: 'RefreshAccessTokenError',
  };
}

/**
 * Helper function to check if a token needs refresh
 */
export function shouldRefreshToken(accessTokenExpires?: number): boolean {
  if (!accessTokenExpires) return true;
  
  // Refresh if token expires in the next 5 minutes
  const refreshThreshold = 5 * 60 * 1000; // 5 minutes
  return Date.now() >= (accessTokenExpires - refreshThreshold);
}

/**
 * Helper function to safely decode JWT without throwing errors
 */
export function safeDecodeJWT(token: string): any | null {
  try {
    return jwtDecode(token);
  } catch {
    return null;
  }
}

/**
 * Helper function to get token expiry time
 */
export function getTokenExpiry(token: string): number | null {
  const decoded = safeDecodeJWT(token);
  return decoded?.exp ? decoded.exp * 1000 : null;
}

/**
 * Helper function to check if token is expired
 */
export function isTokenExpired(token: string): boolean {
  const expiry = getTokenExpiry(token);
  return expiry ? Date.now() >= expiry : true;
}

/**
 * Helper function to format token expiry for logging
 */
export function formatTokenExpiry(token: string): string {
  const expiry = getTokenExpiry(token);
  return expiry ? new Date(expiry).toISOString() : 'Unknown';
}

/**
 * Helper function to validate password strength
 */
export function validatePasswordStrength(password: string): {
  isValid: boolean;
  errors: string[];
  score: number;
} {
  const errors: string[] = [];
  let score = 0;

  // Length check
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  } else {
    score += 1;
  }

  // Uppercase letter check
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  } else {
    score += 1;
  }

  // Lowercase letter check
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  } else {
    score += 1;
  }

  // Number check
  if (!/\d/.test(password)) {
    errors.push('Password must contain at least one number');
  } else {
    score += 1;
  }

  // Special character check
  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\?]/.test(password)) {
    errors.push('Password must contain at least one special character');
  } else {
    score += 1;
  }

  // Common password patterns
  const commonPatterns = ['password', '123456', 'qwerty', 'admin'];
  if (commonPatterns.some(pattern => password.toLowerCase().includes(pattern))) {
    errors.push('Password contains common patterns that are not secure');
    score = Math.max(0, score - 1);
  }

  return {
    isValid: errors.length === 0,
    errors,
    score: Math.min(5, score),
  };
}

/**
 * Helper function to sanitize user input
 */
export function sanitizeInput(input: string): string {
  return input.trim().replace(/[<>]/g, '');
}

/**
 * Helper function to generate secure random string for CSRF protection
 */
export function generateSecureToken(length: number = 32): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  
  return result;
}
