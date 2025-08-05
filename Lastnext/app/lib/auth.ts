// lib/auth.ts - Enhanced authentication configuration
import NextAuth from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import jwt, { JwtPayload } from "jsonwebtoken";
import { NextAuthOptions } from "next-auth";
import { prisma } from "@/app/lib/prisma";
import { UserProfile, Property } from "@/app/lib/types";
import { getUserProperties } from "./prisma-user-property";
import { refreshAccessToken } from "./auth-helpers";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "https://pmcs.site");

// Security constants
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes

// Rate limiting storage (in production, use Redis or database)
const loginAttempts = new Map<string, { count: number; lastAttempt: number }>();

// Helper function to check rate limiting
function checkRateLimit(identifier: string): boolean {
  const now = Date.now();
  const attempts = loginAttempts.get(identifier);
  
  if (!attempts) {
    loginAttempts.set(identifier, { count: 1, lastAttempt: now });
    return true;
  }
  
  // Reset if lockout period has passed
  if (now - attempts.lastAttempt > LOCKOUT_DURATION) {
    loginAttempts.set(identifier, { count: 1, lastAttempt: now });
    return true;
  }
  
  if (attempts.count >= MAX_LOGIN_ATTEMPTS) {
    return false;
  }
  
  attempts.count++;
  attempts.lastAttempt = now;
  return true;
}

// Helper function to clear rate limit on successful login
function clearRateLimit(identifier: string): void {
  loginAttempts.delete(identifier);
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (!credentials?.username || !credentials?.password) {
          throw new Error("Missing credentials.");
        }

        // Implement rate limiting
        const clientIp = req?.headers?.["x-forwarded-for"] || req?.headers?.["x-real-ip"] || "unknown";
        const rateLimitKey = `${credentials.username}-${clientIp}`;
        
        if (!checkRateLimit(rateLimitKey)) {
          throw new Error("Too many login attempts. Please try again later.");
        }

        try {
          /** 🔹 Step 1: Get authentication tokens from API */
          const tokenResponse = await fetch(`${API_BASE_URL}/api/token/`, {
            method: "POST",
            headers: { 
              "Content-Type": "application/json",
              "User-Agent": "NextAuth-Client/1.0",
              "X-Forwarded-For": clientIp as string,
            },
            body: JSON.stringify(credentials),
          });

          if (!tokenResponse.ok) {
            const errorText = await tokenResponse.text();
            console.error(`Token fetch failed: ${tokenResponse.status} - ${errorText}`);
            
            // Different error messages based on status
            if (tokenResponse.status === 401) {
              throw new Error("Invalid username or password.");
            } else if (tokenResponse.status === 429) {
              throw new Error("Too many requests. Please try again later.");
            } else if (tokenResponse.status >= 500) {
              throw new Error("Server error. Please try again later.");
            }
            
            throw new Error("Authentication failed. Please try again.");
          }

          const tokenData = await tokenResponse.json();
          if (!tokenData.access || !tokenData.refresh) {
            throw new Error("Invalid response from authentication server.");
          }

          /** 🔹 Step 2: Decode and validate JWT token */
          const decoded = jwt.decode(tokenData.access) as JwtPayload;
          if (!decoded || typeof decoded !== "object" || !decoded.user_id) {
            throw new Error("Invalid access token received.");
          }

          const userId = String(decoded.user_id);
          const accessTokenExpires = decoded.exp ? decoded.exp * 1000 : Date.now() + 60 * 60 * 1000;

          // Validate token expiry
          if (accessTokenExpires <= Date.now()) {
            throw new Error("Received expired access token.");
          }

          /** 🔹 Step 3: Fetch user from Prisma database with error handling */
          let user;
          try {
            user = await prisma.user.findUnique({
              where: { id: userId },
              select: {
                id: true,
                username: true,
                email: true,
                profile_image: true,
                positions: true,
                created_at: true,
              }
            });
          } catch (dbError) {
            console.error("Database error during user fetch:", dbError);
            throw new Error("Database connection error. Please try again.");
          }

          /** 🔹 Step 4: Fetch user profile from API with timeout */
          let profileData: Partial<UserProfile> = {};
          try {
            const profileResponse = await fetch(`${API_BASE_URL}/api/user-profiles/${userId}/`, {
              headers: { 
                Authorization: `Bearer ${tokenData.access}`, 
                "Content-Type": "application/json",
                "User-Agent": "NextAuth-Client/1.0",
              },
              signal: AbortSignal.timeout(10000), // 10 second timeout
            });

            if (profileResponse.ok) {
              profileData = await profileResponse.json();
            } else {
              console.warn(`Profile fetch failed: ${profileResponse.status}`);
            }
          } catch (profileError) {
            console.warn("Profile fetch error:", profileError);
            // Continue without profile data
          }

          /** 🔹 Step 5: Create or update user in Prisma with transaction */
          if (!user) {
            try {
              user = await prisma.user.upsert({
                where: { id: userId },
                update: {
                  username: credentials.username,
                  email: profileData.email || null,
                  profile_image: profileData.profile_image || null,
                  positions: profileData.positions || "User",
                },
                create: {
                  id: userId,
                  username: credentials.username,
                  email: profileData.email || null,
                  profile_image: profileData.profile_image || null,
                  positions: profileData.positions || "User",
                  created_at: profileData.created_at ? new Date(profileData.created_at) : new Date(),
                },
                select: {
                  id: true,
                  username: true,
                  email: true,
                  profile_image: true,
                  positions: true,
                  created_at: true,
                }
              });
            } catch (upsertError) {
              console.error("Database error during user upsert:", upsertError);
              throw new Error("Failed to create user record. Please try again.");
            }
          }

          /** 🔹 Step 6: Normalize properties with error handling */
          let normalizedProperties: Property[] = [];
          
          if (profileData.properties && profileData.properties.length > 0) {
            normalizedProperties = profileData.properties.map((prop: any) => ({
              id: String(prop.id),
              property_id: String(prop.property_id || prop.id),
              name: prop.name || `Property ${prop.id}`,
              description: prop.description || "",
              created_at: prop.created_at || new Date().toISOString(),
              users: prop.users || [],
            }));
          } else {
            try {
              normalizedProperties = await getUserProperties(userId);
            } catch (error) {
              console.warn("Failed to get properties:", error);
              normalizedProperties = [];
            }
          }

          /** 🔹 Step 7: Construct user profile */
          const userProfile: UserProfile = {
            id: userId,
            username: credentials.username,
            email: user.email || profileData.email || null,
            profile_image: user.profile_image || profileData.profile_image || null,
            positions: user.positions || profileData.positions || "User",
            properties: normalizedProperties,
            created_at: user.created_at.toISOString() || profileData.created_at || new Date().toISOString(),
          };

          // Clear rate limit on successful authentication
          clearRateLimit(rateLimitKey);

          /** 🔹 Step 8: Return the user object with token expiry time */
          return {
            ...userProfile,
            accessToken: tokenData.access,
            refreshToken: tokenData.refresh,
            accessTokenExpires: accessTokenExpires,
          };
        } catch (error) {
          console.error("Authorization Error:", error);
          
          // Re-throw specific errors, otherwise provide generic message
          if (error instanceof Error) {
            throw error;
          }
          
          throw new Error("Authentication failed. Please check your credentials and try again.");
        }
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user, account, trigger }) {
      // Handle forced refresh
      if (trigger === "update") {
        // You can update specific token properties here if needed
        return token;
      }

      // Initial sign in
      if (user) {
        token.id = user.id;
        token.username = user.username;
        token.email = user.email;
        token.profile_image = user.profile_image;
        token.positions = user.positions;
        token.properties = Array.isArray(user.properties) ? user.properties : [];
        token.created_at = user.created_at;
        token.accessToken = user.accessToken;
        token.refreshToken = user.refreshToken;
        token.accessTokenExpires = user.accessTokenExpires;
        
        // Clear any previous errors
        delete token.error;
      }

      // Return previous token if the access token has not expired yet
      if (Date.now() < (token.accessTokenExpires as number)) {
        return token;
      }

      // Access token has expired, try to update it
      try {
        console.log("Access token has expired. Attempting refresh...");
        const refreshedToken = await refreshAccessToken(token.refreshToken as string);
        
        if (refreshedToken.error) {
          console.error("Error refreshing token:", refreshedToken.error);
          return { ...token, error: "RefreshAccessTokenError" };
        }
        
        console.log("Token refreshed successfully");
        return {
          ...token,
          accessToken: refreshedToken.accessToken,
          refreshToken: refreshedToken.refreshToken || token.refreshToken,
          accessTokenExpires: refreshedToken.accessTokenExpires,
          error: undefined, // Clear any previous errors
        };
      } catch (error) {
        console.error("Token refresh error:", error);
        return { ...token, error: "RefreshAccessTokenError" };
      }
    },

    async session({ session, token }) {
      // Build session from token
      session.user = {
        id: token.id as string,
        username: token.username as string,
        email: token.email as string | null,
        profile_image: token.profile_image as string | null,
        positions: token.positions as string,
        properties: token.properties as Property[],
        created_at: token.created_at as string,
        accessToken: token.accessToken as string,
        refreshToken: token.refreshToken as string,
      };
      
      // Pass error to the session if token refresh failed
      if (token.error) {
        session.error = token.error as string;
      }
      
      return session;
    },

    async redirect({ url, baseUrl }) {
      // Allows relative callback URLs
      if (url.startsWith("/")) return `${baseUrl}${url}`;
      // Allows callback URLs on the same origin
      else if (new URL(url).origin === baseUrl) return url;
      return baseUrl;
    },
  },

  events: {
    async signIn({ user, account, profile, isNewUser }) {
      console.log(`User ${user.id} signed in successfully${isNewUser ? ' (new user)' : ''}`);
      
      // Log security event
      if (process.env.NODE_ENV === "production") {
        // In production, you might want to log this to a security monitoring service
        console.log(`[SECURITY] User login: ${user.id} at ${new Date().toISOString()}`);
      }
    },
    
    async signOut({ token }) {
      if (token?.id) {
        console.log(`User ${token.id} signed out`);
        
        // Clear any stored tokens or sessions if needed
        // In production, you might want to invalidate the token on the backend
      }
    },
    
    async session({ session, token }) {
      if (token.error === "RefreshAccessTokenError") {
        console.error(`Session error for user ${session.user?.id}: Failed to refresh access token`);
      }
    },
  },

  pages: { 
    signIn: "/auth/signin",
    error: "/auth/error", // Custom error page
  },
  
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
    updateAge: 24 * 60 * 60, // Refresh every 24 hours
  },
  
  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NODE_ENV === "development",
  
  // Enhanced security options
  cookies: {
    sessionToken: {
      name: `next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === "production",
      }
    },
    callbackUrl: {
      name: `next-auth.callback-url`,
      options: {
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === "production",
      }
    },
    csrfToken: {
      name: `next-auth.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === "production",
      }
    },
  },
};

export default authOptions;