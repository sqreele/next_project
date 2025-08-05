import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import FormField from './FormField';
import { RegisterFormData, ErrorState } from '@/app/lib/types';
import { validatePasswordStrength, sanitizeInput } from '@/app/lib/auth-helpers';
import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

// Password strength indicator component
function PasswordStrengthIndicator({ password }: { password: string }) {
  if (!password) return null;
  
  const { score, errors } = validatePasswordStrength(password);
  const strengthLabels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong'];
  const strengthColors = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-blue-500', 'bg-green-500'];
  
  return (
    <div className="mt-2">
      <div className="flex items-center space-x-2">
        <div className="flex-1 bg-gray-200 rounded-full h-2">
          <div 
            className={`h-2 rounded-full transition-all duration-300 ${strengthColors[score]}`}
            style={{ width: `${(score / 5) * 100}%` }}
          />
        </div>
        <span className={`text-xs font-medium ${
          score <= 2 ? 'text-red-600' : score <= 3 ? 'text-yellow-600' : 'text-green-600'
        }`}>
          {strengthLabels[score]}
        </span>
      </div>
      {errors.length > 0 && (
        <ul className="mt-1 text-xs text-red-600 space-y-1">
          {errors.map((error, index) => (
            <li key={index}>• {error}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function RegisterForm() { 
  const router = useRouter();
  const [error, setError] = useState<ErrorState | null>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Enhanced form validation
  const validateForm = (data: typeof formData): boolean => {
    setError(null);

    // Sanitize inputs
    const sanitizedData = {
      username: sanitizeInput(data.username),
      email: sanitizeInput(data.email),
      password: data.password, // Don't sanitize password
      confirmPassword: data.confirmPassword
    };

    // Username validation
    if (!sanitizedData.username || sanitizedData.username.length < 3) {
      setError({ message: "Username must be at least 3 characters long", field: "username" });
      return false;
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(sanitizedData.username)) {
      setError({ message: "Username can only contain letters, numbers, hyphens, and underscores", field: "username" });
      return false;
    }

    // Email validation
    if (!sanitizedData.email) {
      setError({ message: "Email is required", field: "email" });
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(sanitizedData.email)) {
      setError({ message: "Please enter a valid email address", field: "email" });
      return false;
    }

    // Password validation
    const passwordValidation = validatePasswordStrength(sanitizedData.password);
    if (!passwordValidation.isValid) {
      setError({ 
        message: passwordValidation.errors[0] || "Password does not meet security requirements", 
        field: "password" 
      });
      return false;
    }

    // Confirm password validation
    if (sanitizedData.password !== sanitizedData.confirmPassword) {
      setError({ message: "Passwords do not match", field: "confirmPassword" });
      return false;
    }

    // Terms agreement validation
    if (!agreedToTerms) {
      setError({ message: "You must agree to the terms and conditions", field: "terms" });
      return false;
    }

    return true;
  };

  const handleInputChange = (field: keyof typeof formData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    
    // Clear field-specific errors when user starts typing
    if (error?.field === field) {
      setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
   
    if (!validateForm(formData)) {
      setLoading(false);
      return;
    }
   
    const registrationData: RegisterFormData = {
      username: sanitizeInput(formData.username),
      email: sanitizeInput(formData.email),
      password: formData.password,
    };
   
    try {
      // Add request timeout and additional headers
      const response = await axios.post(
        `${API_URL}/api/v1/auth/register/`,
        registrationData,
        {
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'NextAuth-Client/1.0',
          },
          timeout: 15000, // 15 second timeout
          withCredentials: true
        }
      );
     
      if (response.data.access) {
        // Don't store tokens in localStorage for security
        // Instead, redirect to login with success message
        console.log('Registration successful, redirecting to login');
        router.push('/auth/signin?registered=success');
      } else {
        setError({ message: 'Registration completed but login tokens not received. Please try logging in.' });
      }
     } catch (error) {
      if (axios.isAxiosError(error)) {
        console.error('Registration error:', error.response?.data);
        const errors = error.response?.data;
        
        // Handle specific error cases
        if (error.code === 'ECONNABORTED') {
          setError({ message: 'Request timeout. Please check your connection and try again.' });
        } else if (error.response?.status === 429) {
          setError({ message: 'Too many registration attempts. Please try again later.' });
        } else if (error.response?.status >= 500) {
          setError({ message: 'Server error. Please try again later.' });
        } else if (typeof errors === 'object' && errors) {
          // Handle field-specific errors
          const firstErrorField = Object.keys(errors)[0];
          const firstError = errors[firstErrorField];
          
          setError({
            message: Array.isArray(firstError) ? firstError[0] : String(firstError),
            field: firstErrorField
          });
        } else {
          setError({ 
            message: errors?.detail || errors?.message || 'Registration failed. Please try again.'
          });
        }
      } else {
        console.error('Unexpected error:', error);
        setError({ message: 'An unexpected error occurred. Please try again.' });
      }
     } finally {
      setLoading(false);
     }
   };

  return (
    <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
      {error && (
        <div className="bg-red-50 text-red-500 p-4 rounded-md border border-red-200">
          <div className="flex items-center">
            <svg className="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            {error.message}
          </div>
        </div>
      )}

      <div className="rounded-md shadow-sm space-y-4">
        <div>
          <FormField 
            id="username" 
            label="Username" 
            value={formData.username}
            onChange={(e) => handleInputChange('username', e.target.value)}
            error={error?.field === 'username' ? error.message : undefined}
            disabled={loading}
            placeholder="Enter a unique username"
            autoComplete="username"
          />
          <p className="mt-1 text-xs text-gray-500">
            3-20 characters, letters, numbers, hyphens, and underscores only
          </p>
        </div>

        <div>
          <FormField 
            id="email" 
            label="Email" 
            type="email" 
            value={formData.email}
            onChange={(e) => handleInputChange('email', e.target.value)}
            error={error?.field === 'email' ? error.message : undefined}
            disabled={loading}
            placeholder="Enter your email address"
            autoComplete="email"
          />
        </div>

        <div>
          <div className="relative">
            <FormField 
              id="password" 
              label="Password" 
              type={showPassword ? "text" : "password"}
              value={formData.password}
              onChange={(e) => handleInputChange('password', e.target.value)}
              error={error?.field === 'password' ? error.message : undefined}
              disabled={loading}
              placeholder="Create a strong password"
              autoComplete="new-password"
            />
            <button
              type="button"
              className="absolute right-3 top-8 text-gray-400 hover:text-gray-600"
              onClick={() => setShowPassword(!showPassword)}
              disabled={loading}
            >
              {showPassword ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              )}
            </button>
          </div>
          <PasswordStrengthIndicator password={formData.password} />
        </div>

        <div>
          <FormField 
            id="confirmPassword" 
            label="Confirm Password" 
            type={showPassword ? "text" : "password"}
            value={formData.confirmPassword}
            onChange={(e) => handleInputChange('confirmPassword', e.target.value)}
            error={error?.field === 'confirmPassword' ? error.message : undefined}
            disabled={loading}
            placeholder="Confirm your password"
            autoComplete="new-password"
          />
        </div>

        <div className="flex items-start">
          <div className="flex items-center h-5">
            <input
              id="terms"
              type="checkbox"
              checked={agreedToTerms}
              onChange={(e) => setAgreedToTerms(e.target.checked)}
              disabled={loading}
              className="w-4 h-4 text-indigo-600 bg-gray-100 border-gray-300 rounded focus:ring-indigo-500 focus:ring-2"
            />
          </div>
          <div className="ml-3 text-sm">
            <label htmlFor="terms" className="text-gray-700">
              I agree to the{' '}
              <Link href="/terms" className="text-indigo-600 hover:text-indigo-500 underline">
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link href="/privacy" className="text-indigo-600 hover:text-indigo-500 underline">
                Privacy Policy
              </Link>
            </label>
            {error?.field === 'terms' && (
              <p className="mt-1 text-sm text-red-600">{error.message}</p>
            )}
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || !agreedToTerms}
        className={`group relative w-full flex justify-center py-3 px-4 border border-transparent text-sm font-medium rounded-md text-white transition-colors duration-200 ${
          loading || !agreedToTerms
            ? "bg-gray-400 cursor-not-allowed" 
            : "bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
        }`}
      >
        {loading ? (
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
            Creating account...
          </span>
        ) : (
          "Create Account"
        )}
      </button>

      <div className="text-center mt-4">
        <Link href="/auth/signin" className="text-sm text-indigo-600 hover:text-indigo-500 transition-colors duration-200">
          Already have an account? Sign in
        </Link>
      </div>
    </form>
  );
}