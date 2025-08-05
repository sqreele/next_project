// app/lib/auth-helpers.ts

import { jwtDecode } from "jwt-decode";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "https://pmcs.site");

// Enhanced error types
export const AUTH_ERRORS = {
  REFRESH_TOKEN_EXPIRED: "RefreshTokenExpired",
  NETWORK_ERROR: "NetworkError",
  SERVER_ERROR: "ServerError",
  INVALID_RESPONSE: "InvalidResponse",
} as const;

/**
 * Helper function to refresh the access token using the refresh token
 * with enhanced error handling and retry logic
 */
export async function refreshAccessToken(refreshToken: string, retryCount = 0): Promise<{
  accessToken?: string;
  refreshToken?: string;
  accessTokenExpires?: number;
  error?: string;
}> {
  const maxRetries = 2;
  const timeout = 8000; // 8 seconds timeout

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    const response = await fetch(`${API_BASE_URL}/api/token/refresh/`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'User-Agent': 'NextAuth-Client/1.0'
      },
      body: JSON.stringify({ refresh: refreshToken }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Refresh token failed: ${response.status} - ${errorText}`);
      
      // Handle specific error cases
      if (response.status === 401) {
        return { error: AUTH_ERRORS.REFRESH_TOKEN_EXPIRED };
      } else if (response.status >= 500) {
        return { error: AUTH_ERRORS.SERVER_ERROR };
      } else {
        return { error: AUTH_ERRORS.NETWORK_ERROR };
      }
    }

    const refreshedTokens = await response.json();

    if (!refreshedTokens.access) {
      console.error('Refresh response did not contain access token');
      return { error: AUTH_ERRORS.INVALID_RESPONSE };
    }

    // Calculate expiry time from JWT
    try {
      const decoded = jwtDecode(refreshedTokens.access);
      const expiresAt = decoded.exp ? decoded.exp * 1000 : Date.now() + 60 * 60 * 1000; // Default 1 hour

      return {
        accessToken: refreshedTokens.access,
        refreshToken: refreshedTokens.refresh || refreshToken, // Use new refresh token if provided
        accessTokenExpires: expiresAt,
      };
    } catch (decodeError) {
      console.error('Failed to decode refreshed token:', decodeError);
      return { error: AUTH_ERRORS.INVALID_RESPONSE };
    }
  } catch (error) {
    console.error('Error refreshing access token:', error);
    
    // Retry logic for network errors
    if (error instanceof Error && error.name === 'AbortError' && retryCount < maxRetries) {
      console.log(`Retrying token refresh (attempt ${retryCount + 1}/${maxRetries})`);
      return refreshAccessToken(refreshToken, retryCount + 1);
    }
    
    return { error: AUTH_ERRORS.NETWORK_ERROR };
  }
}

/**
 * Helper function to validate token expiry
 */
export function isTokenExpired(token: string): boolean {
  try {
    const decoded = jwtDecode(token);
    const currentTime = Date.now() / 1000;
    return decoded.exp ? decoded.exp < currentTime : true;
  } catch (error) {
    console.error('Error validating token:', error);
    return true; // Consider invalid tokens as expired
  }
}

/**
 * Helper function to get token expiry time
 */
export function getTokenExpiry(token: string): number | null {
  try {
    const decoded = jwtDecode(token);
    return decoded.exp ? decoded.exp * 1000 : null;
  } catch (error) {
    console.error('Error getting token expiry:', error);
    return null;
  }
}

/**
 * Helper function to check if token will expire soon (within 5 minutes)
 */
export function isTokenExpiringSoon(token: string, bufferMinutes = 5): boolean {
  try {
    const decoded = jwtDecode(token);
    const currentTime = Date.now() / 1000;
    const bufferTime = bufferMinutes * 60; // Convert minutes to seconds
    return decoded.exp ? (decoded.exp - currentTime) < bufferTime : true;
  } catch (error) {
    console.error('Error checking token expiry:', error);
    return true;
  }
}

/**
 * Helper function to extract user ID from token
 */
export function getUserIdFromToken(token: string): string | null {
  try {
    const decoded = jwtDecode(token) as any;
    return decoded.user_id ? String(decoded.user_id) : null;
  } catch (error) {
    console.error('Error extracting user ID from token:', error);
    return null;
  }
}

/**
 * Helper function to make authenticated API requests with automatic token refresh
 */
export async function authenticatedFetch(
  url: string, 
  options: RequestInit = {}, 
  accessToken: string,
  refreshToken: string,
  onTokenRefresh?: (newTokens: { accessToken: string; refreshToken: string }) => void
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

  try {
    const response = await fetch(url, {
      ...options,
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    // If token is expired, try to refresh and retry the request
    if (response.status === 401) {
      console.log('Token expired, attempting refresh...');
      const refreshedTokens = await refreshAccessToken(refreshToken);
      
      if (refreshedTokens.error || !refreshedTokens.accessToken) {
        throw new Error('Failed to refresh token');
      }

      // Call the callback to update tokens
      if (onTokenRefresh) {
        onTokenRefresh({
          accessToken: refreshedTokens.accessToken,
          refreshToken: refreshedTokens.refreshToken || refreshToken,
        });
      }

      // Retry the request with new token
      return fetch(url, {
        ...options,
        headers: {
          'Authorization': `Bearer ${refreshedTokens.accessToken}`,
          'Content-Type': 'application/json',
          ...options.headers,
        },
      });
    }

    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}
