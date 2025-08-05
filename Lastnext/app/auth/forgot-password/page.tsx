'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { sanitizeInput } from '@/app/lib/auth-helpers';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface FormState {
  email: string;
  isSubmitted: boolean;
  isLoading: boolean;
  error: string | null;
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [formState, setFormState] = useState<FormState>({
    email: '',
    isSubmitted: false,
    isLoading: false,
    error: null,
  });

  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    
    const sanitizedEmail = sanitizeInput(formState.email);
    
    // Validate email
    if (!sanitizedEmail) {
      setFormState(prev => ({ ...prev, error: 'Email address is required' }));
      return;
    }

    if (!validateEmail(sanitizedEmail)) {
      setFormState(prev => ({ ...prev, error: 'Please enter a valid email address' }));
      return;
    }

    setFormState(prev => ({ ...prev, isLoading: true, error: null }));

    try {
      const response = await fetch(`${API_URL}/api/auth/password-reset/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'NextAuth-Client/1.0',
        },
        body: JSON.stringify({ email: sanitizedEmail }),
      });

      // Always show success message for security (don't reveal if email exists)
      setFormState(prev => ({ 
        ...prev, 
        isSubmitted: true, 
        isLoading: false,
        error: null 
      }));

    } catch (error) {
      console.error('Password reset request failed:', error);
      // Show generic error message for security
      setFormState(prev => ({ 
        ...prev, 
        isLoading: false,
        error: 'Unable to process request. Please try again later.' 
      }));
    }
  };

  const handleEmailChange = (email: string) => {
    setFormState(prev => ({ 
      ...prev, 
      email, 
      error: null // Clear error when user starts typing
    }));
  };

  if (formState.isSubmitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8 p-8 bg-white rounded-lg shadow-lg">
          <div className="text-center">
            <div className="text-6xl mb-4">📧</div>
            <h2 className="text-3xl font-bold text-gray-900 mb-2">
              Check Your Email
            </h2>
            <p className="text-sm text-gray-600">
              If an account with that email exists, we've sent you a password reset link.
            </p>
          </div>

          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <div className="flex items-center">
              <svg className="w-5 h-5 text-green-600 mr-2" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              <div className="text-sm text-green-800">
                <p className="font-medium">Reset link sent!</p>
                <p className="mt-1">Please check your email and follow the instructions to reset your password.</p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="text-center text-sm text-gray-600">
              <p>Didn't receive the email?</p>
              <ul className="mt-2 space-y-1 text-xs">
                <li>• Check your spam/junk folder</li>
                <li>• Make sure you entered the correct email address</li>
                <li>• Wait a few minutes and check again</li>
              </ul>
            </div>

            <button
              onClick={() => setFormState({ email: '', isSubmitted: false, isLoading: false, error: null })}
              className="w-full py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors duration-200"
            >
              Try Different Email
            </button>

            <Link
              href="/auth/signin"
              className="w-full block text-center py-2 px-4 text-sm text-indigo-600 hover:text-indigo-500 transition-colors duration-200"
            >
              ← Back to Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 p-8 bg-white rounded-lg shadow-lg">
        <div className="text-center">
          <div className="text-6xl mb-4">🔑</div>
          <h2 className="text-3xl font-bold text-gray-900 mb-2">
            Reset Your Password
          </h2>
          <p className="text-sm text-gray-600">
            Enter your email address and we'll send you a link to reset your password.
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {formState.error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <div className="flex items-center">
                <svg className="w-5 h-5 text-red-600 mr-2" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                <span className="text-sm text-red-800">{formState.error}</span>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
              Email Address
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={formState.email}
              onChange={(e) => handleEmailChange(e.target.value)}
              autoComplete="email"
              required
              disabled={formState.isLoading}
              className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:bg-gray-100 disabled:cursor-not-allowed sm:text-sm"
              placeholder="Enter your email address"
            />
            <p className="mt-1 text-xs text-gray-500">
              We'll send a secure reset link to this email address
            </p>
          </div>

          <button
            type="submit"
            disabled={formState.isLoading || !formState.email}
            className={`w-full flex justify-center py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white transition-colors duration-200 ${
              formState.isLoading || !formState.email
                ? 'bg-gray-400 cursor-not-allowed'
                : 'bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500'
            }`}
          >
            {formState.isLoading ? (
              <span className="flex items-center">
                <svg
                  className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8v8h-8z"
                  />
                </svg>
                Sending Reset Link...
              </span>
            ) : (
              'Send Reset Link'
            )}
          </button>

          <div className="text-center space-y-2">
            <Link
              href="/auth/signin"
              className="text-sm text-indigo-600 hover:text-indigo-500 transition-colors duration-200"
            >
              ← Back to Sign In
            </Link>
            <div className="text-xs text-gray-500">
              Don't have an account?{' '}
              <Link href="/auth/register" className="text-indigo-600 hover:text-indigo-500">
                Sign up
              </Link>
            </div>
          </div>
        </form>

        {/* Security notice */}
        <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <div className="flex items-start">
            <svg className="w-5 h-5 text-blue-600 mr-2 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
            </svg>
            <div className="text-xs text-blue-800">
              <p className="font-medium mb-1">Security Notice</p>
              <ul className="space-y-1">
                <li>• Reset links expire after 1 hour for security</li>
                <li>• Only one reset link is active at a time</li>
                <li>• We never ask for passwords via email</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}