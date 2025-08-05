// middleware.ts - Enhanced authentication middleware
import { withAuth } from "next-auth/middleware";
import { NextResponse, NextRequest } from 'next/server';
import { shouldRefreshToken } from "@/app/lib/auth-helpers";

// Constants for better maintainability
const SIGN_IN_PATH = '/auth/signin';
const ERROR_TYPES = {
  SESSION_EXPIRED: 'session_expired',
  ACCESS_DENIED: 'access_denied',
  REFRESH_TOKEN_ERROR: 'RefreshAccessTokenError',
  RATE_LIMITED: 'rate_limited',
  INVALID_TOKEN: 'invalid_token'
} as const;

// Rate limiting for middleware (simple in-memory store)
const requestCounts = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS = 100; // Max requests per window

// Security headers configuration
const SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'X-XSS-Protection': '1; mode=block',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
} as const;

// Helper function to check rate limiting
function checkRateLimit(identifier: string): boolean {
  const now = Date.now();
  const record = requestCounts.get(identifier);
  
  if (!record || now > record.resetTime) {
    requestCounts.set(identifier, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return true;
  }
  
  if (record.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  
  record.count++;
  return true;
}

// Helper function to get client identifier
function getClientIdentifier(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const realIp = req.headers.get('x-real-ip');
  const clientIp = forwarded?.split(',')[0] || realIp || 'unknown';
  const userAgent = req.headers.get('user-agent') || 'unknown';
  
  // Create a hash-like identifier (simplified)
  return `${clientIp}-${userAgent.slice(0, 50)}`;
}

// Helper function to create redirect URL with proper error handling
function createSignInRedirect(req: NextRequest, error?: string, preserveCallback: boolean = true): NextResponse {
  const signInUrl = new URL(SIGN_IN_PATH, req.url);
  
  if (error) {
    signInUrl.searchParams.set('error', error);
  }
  
  // Preserve the original URL for post-login redirect
  if (preserveCallback && req.nextUrl.pathname !== SIGN_IN_PATH) {
    signInUrl.searchParams.set('callbackUrl', encodeURIComponent(req.url));
  }
  
  const response = NextResponse.redirect(signInUrl);
  
  // Add security headers to redirect response
  Object.entries(SECURITY_HEADERS).forEach(([key, value]) => {
    response.headers.set(key, value);
  });
  
  return response;
}

// Helper function to create response with security headers
function createSecureResponse(response: NextResponse): NextResponse {
  // Add security headers
  Object.entries(SECURITY_HEADERS).forEach(([key, value]) => {
    response.headers.set(key, value);
  });
  
  // Add CSP header for additional security
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    "connect-src 'self' " + (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'),
    "frame-ancestors 'none'",
  ].join('; ');
  
  response.headers.set('Content-Security-Policy', cspDirectives);
  
  return response;
}

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const clientId = getClientIdentifier(req);
    
    // Rate limiting check
    if (!checkRateLimit(clientId)) {
      console.warn(`[Security] Rate limit exceeded for client: ${clientId}`);
      return createSignInRedirect(req, ERROR_TYPES.RATE_LIMITED, false);
    }
    
    // Enhanced token validation
    if (!token) {
      console.log('[Auth] No token found in middleware');
      return createSignInRedirect(req, ERROR_TYPES.SESSION_EXPIRED);
    }
    
    // Handle various token error states
    if (token?.error) {
      console.log(`[Auth] Token error detected: ${token.error}`);
      
      switch (token.error) {
        case ERROR_TYPES.REFRESH_TOKEN_ERROR:
          console.log('Token refresh error detected, redirecting to sign in');
          return createSignInRedirect(req, ERROR_TYPES.SESSION_EXPIRED);
        
        case 'OAuthAccountNotLinked':
        case 'AccessDenied':
          return createSignInRedirect(req, ERROR_TYPES.ACCESS_DENIED);
        
        default:
          console.warn('Unknown token error:', token.error);
          return createSignInRedirect(req, ERROR_TYPES.SESSION_EXPIRED);
      }
    }
    
    // Enhanced token expiry checking
    const now = Date.now();
    const accessTokenExpires = token?.accessTokenExpires as number;
    
    if (accessTokenExpires) {
      if (now >= accessTokenExpires) {
        console.log('[Auth] Access token expired, redirecting to sign in');
        return createSignInRedirect(req, ERROR_TYPES.SESSION_EXPIRED);
      }
      
      // Log warning if token expires soon (for monitoring)
      const timeUntilExpiry = accessTokenExpires - now;
      if (timeUntilExpiry < 5 * 60 * 1000) { // Less than 5 minutes
        console.warn(`[Auth] Token expires soon for user ${token.id}: ${Math.round(timeUntilExpiry / 1000)}s remaining`);
      }
    }
    
    // Validate token structure
    if (!token.id || !token.accessToken) {
      console.error('[Auth] Invalid token structure detected');
      return createSignInRedirect(req, ERROR_TYPES.INVALID_TOKEN);
    }
    
    // Create response with security headers
    const response = NextResponse.next();
    
    // Add security headers
    const secureResponse = createSecureResponse(response);
    
    // Add user info to headers for easier access in components
    if (token.id) {
      secureResponse.headers.set('X-User-ID', token.id);
      secureResponse.headers.set('X-User-Positions', token.positions || 'User');
    }
    
    // Add timing information for performance monitoring
    secureResponse.headers.set('X-Auth-Processing-Time', `${Date.now() - now}ms`);
    
    // Log successful authentication (only in development)
    if (process.env.NODE_ENV === 'development') {
      console.log(`[Auth] Successful authentication for user ${token.id} on ${req.nextUrl.pathname}`);
    }
    
    return secureResponse;
  },
  {
    callbacks: {
      // More robust authorization check
      authorized: ({ token, req }) => {
        const path = req.nextUrl.pathname;
        
        // Allow access to public paths
        const publicPaths = ['/auth/signin', '/auth/register', '/auth/error', '/api/auth'];
        if (publicPaths.some(publicPath => path.startsWith(publicPath))) {
          return true;
        }
        
        // Require token for protected paths
        if (!token) {
          console.log(`[Auth] No token found for protected path: ${path}`);
          return false;
        }
        
        // Check for token errors
        if (token.error) {
          console.log(`[Auth] Token error for path ${path}:`, token.error);
          return false;
        }
        
        // Check if access token is expired
        if (token.accessTokenExpires && Date.now() >= token.accessTokenExpires) {
          console.log(`[Auth] Expired token for path ${path}`);
          return false;
        }
        
        // Validate essential token properties
        if (!token.id || !token.accessToken) {
          console.log(`[Auth] Invalid token structure for path ${path}`);
          return false;
        }
        
        // Role-based access control (if needed)
        // You can add specific role checks here based on the path
        // Example:
        // if (path.startsWith('/admin') && token.positions !== 'Admin') {
        //   console.log(`[Auth] Insufficient permissions for admin path: ${path}`);
        //   return false;
        // }
        
        return true;
      },
    },
    pages: {
      signIn: SIGN_IN_PATH,
      error: '/auth/error',
    },
  }
);

export const config = {
  matcher: [
    // Protected routes
    "/dashboard/:path*",
    "/profile/:path*",
    "/admin/:path*",
    "/api/protected/:path*",
    "/api/user/:path*",
    
    // Exclude public API routes and static files
    "/((?!api/auth|_next/static|_next/image|favicon.ico|public|images|icons).*)",
  ]
};