// app/auth/error/page.tsx
'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

// Error information mapping
const ERROR_INFO = {
  session_expired: {
    title: 'Session Expired',
    message: 'Your session has expired for security reasons. Please sign in again to continue.',
    icon: '🔒',
    color: 'text-yellow-600',
    bgColor: 'bg-yellow-50',
    borderColor: 'border-yellow-200',
    action: 'Sign In Again',
    actionUrl: '/auth/signin'
  },
  access_denied: {
    title: 'Access Denied',
    message: 'You do not have permission to access this resource. Please contact support if you believe this is an error.',
    icon: '🚫',
    color: 'text-red-600',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-200',
    action: 'Return to Login',
    actionUrl: '/auth/signin'
  },
  rate_limited: {
    title: 'Too Many Requests',
    message: 'You have made too many requests in a short period. Please wait a few minutes before trying again.',
    icon: '⏰',
    color: 'text-orange-600',
    bgColor: 'bg-orange-50',
    borderColor: 'border-orange-200',
    action: 'Try Again Later',
    actionUrl: '/auth/signin'
  },
  invalid_token: {
    title: 'Invalid Authentication',
    message: 'Your authentication token is invalid or corrupted. Please sign in again.',
    icon: '⚠️',
    color: 'text-red-600',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-200',
    action: 'Sign In',
    actionUrl: '/auth/signin'
  },
  CredentialsSignin: {
    title: 'Invalid Credentials',
    message: 'The username or password you entered is incorrect. Please check your credentials and try again.',
    icon: '🔑',
    color: 'text-red-600',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-200',
    action: 'Try Again',
    actionUrl: '/auth/signin'
  },
  RefreshAccessTokenError: {
    title: 'Session Refresh Failed',
    message: 'We could not refresh your session. This may be due to an expired refresh token or network issues.',
    icon: '🔄',
    color: 'text-orange-600',
    bgColor: 'bg-orange-50',
    borderColor: 'border-orange-200',
    action: 'Sign In Again',
    actionUrl: '/auth/signin'
  },
  OAuthAccountNotLinked: {
    title: 'Account Not Linked',
    message: 'This OAuth account is not linked to any existing user account. Please create an account first.',
    icon: '🔗',
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
    borderColor: 'border-blue-200',
    action: 'Create Account',
    actionUrl: '/auth/register'
  },
  default: {
    title: 'Authentication Error',
    message: 'An unexpected authentication error occurred. Please try signing in again or contact support if the problem persists.',
    icon: '❌',
    color: 'text-gray-600',
    bgColor: 'bg-gray-50',
    borderColor: 'border-gray-200',
    action: 'Sign In',
    actionUrl: '/auth/signin'
  }
} as const;

function ErrorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [countdown, setCountdown] = useState(10);
  const [autoRedirect, setAutoRedirect] = useState(true);

  const errorType = searchParams.get('error') || 'default';
  const callbackUrl = searchParams.get('callbackUrl');
  
  const errorInfo = ERROR_INFO[errorType as keyof typeof ERROR_INFO] || ERROR_INFO.default;

  // Auto-redirect countdown
  useEffect(() => {
    if (!autoRedirect) return;

    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          router.push(errorInfo.actionUrl);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [autoRedirect, errorInfo.actionUrl, router]);

  const handleManualRedirect = () => {
    setAutoRedirect(false);
    router.push(errorInfo.actionUrl);
  };

  const handleCancelRedirect = () => {
    setAutoRedirect(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <div className="text-6xl mb-4">{errorInfo.icon}</div>
          <h2 className="text-3xl font-bold text-gray-900 mb-2">
            {errorInfo.title}
          </h2>
          <p className="text-sm text-gray-600">
            Something went wrong during authentication
          </p>
        </div>

        <div className={`${errorInfo.bgColor} ${errorInfo.borderColor} border rounded-lg p-6`}>
          <div className={`${errorInfo.color} text-sm leading-relaxed`}>
            {errorInfo.message}
          </div>
          
          {callbackUrl && (
            <div className="mt-4 p-3 bg-white rounded border">
              <p className="text-xs text-gray-600 mb-1">You were trying to access:</p>
              <code className="text-xs text-gray-800 break-all">{decodeURIComponent(callbackUrl)}</code>
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="space-y-4">
          <button
            onClick={handleManualRedirect}
            className="w-full flex justify-center py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors duration-200"
          >
            {errorInfo.action}
          </button>

          <div className="flex space-x-3">
            <Link
              href="/auth/signin"
              className="flex-1 text-center py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors duration-200"
            >
              Sign In
            </Link>
            <Link
              href="/auth/register"
              className="flex-1 text-center py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors duration-200"
            >
              Register
            </Link>
          </div>

          <Link
            href="/"
            className="w-full text-center block py-2 px-4 text-sm text-gray-500 hover:text-gray-700 transition-colors duration-200"
          >
            ← Return to Home
          </Link>
        </div>

        {/* Auto-redirect notification */}
        {autoRedirect && countdown > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <svg className="w-5 h-5 text-blue-600 mr-2" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-6-3a2 2 0 11-4 0 2 2 0 014 0zm-2 4a1 1 0 00-1 1v3a1 1 0 002 0v-3a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                <span className="text-sm text-blue-800">
                  Redirecting in {countdown} seconds...
                </span>
              </div>
              <button
                onClick={handleCancelRedirect}
                className="text-xs text-blue-600 hover:text-blue-800 underline"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Help section */}
        <div className="text-center">
          <p className="text-xs text-gray-500 mb-2">
            Need help? Here are some common solutions:
          </p>
          <div className="text-xs text-gray-600 space-y-1">
            <div>• Clear your browser cache and cookies</div>
            <div>• Disable browser extensions temporarily</div>
            <div>• Try using an incognito/private browser window</div>
            <div>• Check your internet connection</div>
          </div>
          <div className="mt-4">
            <Link
              href="/support"
              className="text-xs text-indigo-600 hover:text-indigo-500 underline"
            >
              Contact Support
            </Link>
          </div>
        </div>

        {/* Debug information (development only) */}
        {process.env.NODE_ENV === 'development' && (
          <div className="mt-8 p-4 bg-gray-100 rounded-lg">
            <h3 className="text-sm font-medium text-gray-900 mb-2">Debug Information</h3>
            <div className="text-xs text-gray-600 space-y-1">
              <div><strong>Error Type:</strong> {errorType}</div>
              <div><strong>Callback URL:</strong> {callbackUrl || 'None'}</div>
              <div><strong>Timestamp:</strong> {new Date().toISOString()}</div>
              <div><strong>User Agent:</strong> {navigator.userAgent}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-pulse text-lg font-medium text-gray-500">
          Loading...
        </div>
      </div>
    }>
      <ErrorContent />
    </Suspense>
  );
}