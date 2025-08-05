// middleware.ts
import { withAuth } from "next-auth/middleware";
import { NextResponse, NextRequest } from 'next/server';

// Constants for better maintainability
const SIGN_IN_PATH = '/auth/signin';
const ERROR_TYPES = {
  SESSION_EXPIRED: 'session_expired',
  ACCESS_DENIED: 'access_denied',
  REFRESH_TOKEN_ERROR: 'RefreshAccessTokenError',
  RATE_LIMIT_EXCEEDED: 'rate_limit_exceeded',
  MAINTENANCE_MODE: 'maintenance_mode',
} as const;

// Rate limiting store (in production, use Redis or similar)
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

// Rate limiting configuration
const RATE_LIMIT = {
  WINDOW_MS: 15 * 60 * 1000, // 15 minutes
  MAX_REQUESTS: 100, // 100 requests per window
};

// Helper function to check rate limit
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const userData = rateLimitStore.get(ip);
  
  if (!userData || now > userData.resetTime) {
    rateLimitStore.set(ip, { count: 1, resetTime: now + RATE_LIMIT.WINDOW_MS });
    return true;
  }
  
  if (userData.count >= RATE_LIMIT.MAX_REQUESTS) {
    return false;
  }
  
  userData.count++;
  return true;
}

// Helper function to create redirect URL with proper error handling
function createSignInRedirect(req: NextRequest, error?: string): NextResponse {
  const signInUrl = new URL(SIGN_IN_PATH, req.url);
  
  if (error) {
    signInUrl.searchParams.set('error', error);
  }
  
  // Preserve the original URL for post-login redirect
  signInUrl.searchParams.set('callbackUrl', encodeURIComponent(req.url));
  
  return NextResponse.redirect(signInUrl);
}

// Helper function to add security headers
function addSecurityHeaders(response: NextResponse): NextResponse {
  // Prevent embedding in frames (clickjacking protection)
  response.headers.set('X-Frame-Options', 'DENY');
  
  // XSS protection
  response.headers.set('X-Content-Type-Options', 'nosniff');
  
  // Prevent MIME type sniffing
  response.headers.set('X-Download-Options', 'noopen');
  
  // Referrer policy
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  
  // Content Security Policy (basic)
  response.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https:;"
  );
  
  // Permissions Policy
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=()'
  );
  
  return response;
}

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const clientIP = req.ip || req.headers.get('x-forwarded-for') || 'unknown';
    
    // Check rate limiting
    if (!checkRateLimit(clientIP)) {
      console.warn(`Rate limit exceeded for IP: ${clientIP}`);
      return createSignInRedirect(req, ERROR_TYPES.RATE_LIMIT_EXCEEDED);
    }
    
    // Check for maintenance mode (optional)
    if (process.env.MAINTENANCE_MODE === 'true' && !req.nextUrl.pathname.startsWith('/auth')) {
      return createSignInRedirect(req, ERROR_TYPES.MAINTENANCE_MODE);
    }
    
    // Handle various token error states
    if (token?.error) {
      switch (token.error) {
        case ERROR_TYPES.REFRESH_TOKEN_ERROR:
          console.log('Token refresh error detected, redirecting to sign in');
          return createSignInRedirect(req, ERROR_TYPES.SESSION_EXPIRED);
        
        case 'OAuthAccountNotLinked':
        case 'AccessDenied':
          return createSignInRedirect(req, ERROR_TYPES.ACCESS_DENIED);
        
        default:
          // Log unknown errors for debugging
          console.warn('Unknown token error:', token.error);
          return createSignInRedirect(req, ERROR_TYPES.SESSION_EXPIRED);
      }
    }
    
    // Optional: Add session expiry check with buffer time
    if (token?.accessTokenExpires) {
      const bufferTime = 5 * 60 * 1000; // 5 minutes buffer
      if (Date.now() >= (token.accessTokenExpires - bufferTime)) {
        console.log('Access token expiring soon, redirecting to sign in');
        return createSignInRedirect(req, ERROR_TYPES.SESSION_EXPIRED);
      }
    }
    
    // Create response with security headers
    const response = NextResponse.next();
    addSecurityHeaders(response);
    
    // Add user info to headers for easier access in components (optional)
    if (token?.id) {
      response.headers.set('X-User-ID', token.id);
      response.headers.set('X-User-Username', token.username || '');
      response.headers.set('X-User-Positions', token.positions || '');
    }
    
    // Add request tracking headers
    response.headers.set('X-Request-ID', crypto.randomUUID());
    response.headers.set('X-Client-IP', clientIP);
    
    return response;
  },
  {
    callbacks: {
      // More robust authorization check
      authorized: ({ token, req }) => {
        // Allow access if token exists and is not expired
        if (!token) {
          console.log('No token found, denying access');
          return false;
        }
        
        // Check for token errors
        if (token.error) {
          console.log('Token error detected:', token.error);
          return false;
        }
        
        // Check if access token is expired or expiring soon
        if (token.accessTokenExpires) {
          const bufferTime = 5 * 60 * 1000; // 5 minutes buffer
          if (Date.now() >= (token.accessTokenExpires - bufferTime)) {
            console.log('Access token expired or expiring soon');
            return false;
          }
        }
        
        return true;
      },
    },
    pages: {
      signIn: SIGN_IN_PATH,
      error: '/auth/error', // Custom error page
    },
  }
);

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/profile/:path*",
    "/api/protected/:path*",
    // Add other protected routes as needed
    "/admin/:path*",
    "/settings/:path*",
    // Exclude auth routes and public assets
    "/((?!auth|api/auth|_next/static|_next/image|favicon.ico).*)",
  ]
};