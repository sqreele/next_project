# Authentication System Documentation

## Overview

This Next.js application uses NextAuth.js v4 with a custom credentials provider to handle authentication. The system integrates with an external API for user authentication and maintains user data in a PostgreSQL database using Prisma.

## Architecture

### Components

1. **NextAuth.js Configuration** (`app/lib/auth.ts`)
   - Custom credentials provider
   - JWT strategy with automatic token refresh
   - Session management and callbacks

2. **Middleware** (`app/middleware.ts`)
   - Route protection
   - Security headers
   - Rate limiting
   - Session validation

3. **Authentication Helpers** (`app/lib/auth-helpers.ts`)
   - Token refresh logic
   - Token validation utilities
   - Authenticated API requests

4. **Custom Hooks** (`app/lib/hooks/useAuth.ts`)
   - Session management
   - Permission checking
   - Session monitoring

5. **UI Components**
   - Sign-in page with enhanced UX
   - Session expiry notifications
   - Error handling

## Features

### ✅ Implemented Features

- **Secure Authentication**: JWT-based authentication with automatic token refresh
- **Session Management**: 30-day sessions with 24-hour refresh intervals
- **Route Protection**: Middleware-based route protection with comprehensive error handling
- **Security Headers**: XSS protection, clickjacking prevention, CSP headers
- **Rate Limiting**: Built-in rate limiting for API requests
- **Error Handling**: Comprehensive error handling with user-friendly messages
- **Token Management**: Automatic token refresh with fallback mechanisms
- **Database Integration**: User data persistence with Prisma
- **Permission System**: Role-based access control
- **Session Monitoring**: Real-time session expiry monitoring
- **Enhanced UX**: Password visibility toggle, loading states, error feedback

### 🔧 Configuration

#### Environment Variables

```env
# Required
NEXTAUTH_SECRET=your-secret-key-here
NEXTAUTH_URL=http://localhost:3000

# Database
DATABASE_URL=postgresql://user:password@localhost:5432/dbname

# API Configuration
NEXT_PUBLIC_API_URL=http://localhost:8000

# Optional
MAINTENANCE_MODE=false
```

#### Security Configuration

- **Session Strategy**: JWT with secure cookies in production
- **Token Expiry**: 30 days with automatic refresh
- **Rate Limiting**: 100 requests per 15-minute window
- **Security Headers**: Comprehensive security headers implementation

## Usage

### Basic Authentication

```typescript
import { useAuth } from '@/app/lib/hooks/useAuth';

function MyComponent() {
  const { user, isAuthenticated, logout } = useAuth();

  if (!isAuthenticated) {
    return <div>Please log in</div>;
  }

  return (
    <div>
      <h1>Welcome, {user.username}!</h1>
      <button onClick={logout}>Logout</button>
    </div>
  );
}
```

### Protected Routes

```typescript
import { useProtectedRoute } from '@/app/lib/hooks/useAuth';

function ProtectedPage() {
  const { isAuthenticated, isLoading } = useProtectedRoute();

  if (isLoading) {
    return <div>Loading...</div>;
  }

  if (!isAuthenticated) {
    return null; // Will redirect automatically
  }

  return <div>Protected content</div>;
}
```

### Permission Checking

```typescript
import { useUserPermissions } from '@/app/lib/hooks/useAuth';

function AdminPanel() {
  const { hasPermission, hasRole } = useUserPermissions();

  if (!hasPermission('admin')) {
    return <div>Access denied</div>;
  }

  return (
    <div>
      <h1>Admin Panel</h1>
      {hasRole('superuser') && <SuperUserFeatures />}
    </div>
  );
}
```

### Session Monitoring

```typescript
import { useSessionMonitor } from '@/app/lib/hooks/useAuth';
import SessionExpiryNotification from '@/app/components/SessionExpiryNotification';

function App() {
  const { isExpiring } = useSessionMonitor();

  return (
    <div>
      <main>Your app content</main>
      <SessionExpiryNotification 
        warningMinutes={5}
        onSessionExpiry={() => {
          // Handle session expiry
          window.location.reload();
        }}
      />
    </div>
  );
}
```

## API Integration

### External API Authentication

The system integrates with an external API for authentication:

1. **Token Endpoint**: `POST /api/token/`
2. **Token Refresh**: `POST /api/token/refresh/`
3. **User Profile**: `GET /api/user-profiles/{userId}/`

### Authenticated Requests

```typescript
import { authenticatedFetch } from '@/app/lib/auth-helpers';

const response = await authenticatedFetch(
  'https://api.example.com/data',
  { method: 'GET' },
  accessToken,
  refreshToken,
  (newTokens) => {
    // Handle token refresh
    console.log('Tokens refreshed:', newTokens);
  }
);
```

## Error Handling

### Error Types

- `InvalidCredentials`: Invalid username/password
- `NetworkError`: Network connection issues
- `ServerError`: Server-side errors
- `TokenError`: Token-related errors
- `RefreshAccessTokenError`: Token refresh failures
- `rate_limit_exceeded`: Rate limiting violations
- `maintenance_mode`: System maintenance

### Error Messages

All error messages are user-friendly and provide actionable guidance:

```typescript
const ERROR_MESSAGES = {
  session_expired: 'Your session has expired. Please log in again to continue.',
  CredentialsSignin: 'Invalid username or password. Please check your credentials and try again.',
  NetworkError: 'Network connection error. Please check your internet connection and try again.',
  // ... more error messages
};
```

## Security Features

### Security Headers

- `X-Frame-Options: DENY` - Clickjacking protection
- `X-Content-Type-Options: nosniff` - MIME type sniffing prevention
- `Content-Security-Policy` - XSS protection
- `Referrer-Policy` - Referrer information control
- `Permissions-Policy` - Feature policy enforcement

### Rate Limiting

- **Window**: 15 minutes
- **Limit**: 100 requests per window
- **Storage**: In-memory (use Redis in production)

### Token Security

- **Access Token**: Short-lived (1 hour)
- **Refresh Token**: Long-lived (30 days)
- **Automatic Refresh**: 5-minute buffer before expiry
- **Secure Storage**: Database persistence with encryption

## Database Schema

### User Model

```prisma
model User {
  id            String   @id @default(uuid())
  username      String   @unique
  email         String?  @unique
  profile_image String?
  positions     String   @default("User")
  created_at    DateTime @default(now())
  accessToken   String?
  refreshToken  String?
  sessionToken  String?
  accounts      Account[]
  sessions      Session[]
  properties    UserProperty[]
}
```

## Deployment Considerations

### Production Setup

1. **Environment Variables**: Ensure all required environment variables are set
2. **Database**: Use production-grade PostgreSQL
3. **Rate Limiting**: Implement Redis-based rate limiting
4. **Monitoring**: Add logging and monitoring for authentication events
5. **SSL**: Ensure HTTPS is enabled
6. **Secrets**: Use secure secret management

### Security Checklist

- [ ] `NEXTAUTH_SECRET` is set and secure
- [ ] `NEXTAUTH_URL` matches your domain
- [ ] Database connection is secure
- [ ] API endpoints are protected
- [ ] Rate limiting is configured
- [ ] Security headers are enabled
- [ ] HTTPS is enforced
- [ ] Error logging is configured

## Troubleshooting

### Common Issues

1. **Session Expiry**: Check token refresh configuration
2. **Rate Limiting**: Verify rate limit settings
3. **Database Errors**: Check Prisma connection and schema
4. **API Errors**: Verify external API connectivity
5. **CORS Issues**: Check API CORS configuration

### Debug Mode

Enable debug mode for development:

```typescript
// In auth.ts
debug: process.env.NODE_ENV !== "production",
```

### Logging

The system includes comprehensive logging for:
- Authentication events
- Token refresh attempts
- Error conditions
- Security violations

## Future Enhancements

### Planned Features

- [ ] Multi-factor authentication (MFA)
- [ ] Social login providers
- [ ] Advanced permission system
- [ ] Audit logging
- [ ] Session analytics
- [ ] Password policies
- [ ] Account lockout mechanisms

### Performance Optimizations

- [ ] Redis session storage
- [ ] Token caching
- [ ] Database query optimization
- [ ] CDN integration

## Support

For issues or questions about the authentication system:

1. Check the error logs
2. Verify environment configuration
3. Test API connectivity
4. Review security settings
5. Consult this documentation

---

**Last Updated**: December 2024
**Version**: 2.0.0