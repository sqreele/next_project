// lib/auth.ts (or wherever your auth config is)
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

// Enhanced error types for better error handling
const AUTH_ERRORS = {
  INVALID_CREDENTIALS: "InvalidCredentials",
  NETWORK_ERROR: "NetworkError",
  SERVER_ERROR: "ServerError",
  TOKEN_ERROR: "TokenError",
  USER_NOT_FOUND: "UserNotFound",
} as const;

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) {
          throw new Error(AUTH_ERRORS.INVALID_CREDENTIALS);
        }

        try {
          /** 🔹 Step 1: Get authentication tokens from API with timeout */
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

          const tokenResponse = await fetch(`${API_BASE_URL}/api/token/`, {
            method: "POST",
            headers: { 
              "Content-Type": "application/json",
              "User-Agent": "NextAuth-Client/1.0"
            },
            body: JSON.stringify(credentials),
            signal: controller.signal,
          });

          clearTimeout(timeoutId);

          if (!tokenResponse.ok) {
            const errorText = await tokenResponse.text();
            console.error(`Token fetch failed: ${tokenResponse.status} - ${errorText}`);
            
            if (tokenResponse.status === 401) {
              throw new Error(AUTH_ERRORS.INVALID_CREDENTIALS);
            } else if (tokenResponse.status >= 500) {
              throw new Error(AUTH_ERRORS.SERVER_ERROR);
            } else {
              throw new Error(AUTH_ERRORS.NETWORK_ERROR);
            }
          }

          const tokenData = await tokenResponse.json();
          if (!tokenData.access || !tokenData.refresh) {
            throw new Error(AUTH_ERRORS.TOKEN_ERROR);
          }

          /** 🔹 Step 2: Decode JWT token to get user ID and expiry */
          const decoded = jwt.decode(tokenData.access) as JwtPayload;
          if (!decoded || typeof decoded !== "object" || !decoded.user_id) {
            throw new Error(AUTH_ERRORS.TOKEN_ERROR);
          }

          const userId = String(decoded.user_id);
          const accessTokenExpires = decoded.exp ? decoded.exp * 1000 : Date.now() + 60 * 60 * 1000;

          /** 🔹 Step 3: Fetch user from Prisma database */
          let user = await prisma.user.findUnique({
            where: { id: userId },
          });

          /** 🔹 Step 4: Fetch user profile from API with error handling */
          let profileData: Partial<UserProfile> = {};
          try {
            const profileResponse = await fetch(`${API_BASE_URL}/api/user-profiles/${userId}/`, {
              headers: { 
                Authorization: `Bearer ${tokenData.access}`, 
                "Content-Type": "application/json" 
              },
              signal: controller.signal,
            });

            if (profileResponse.ok) {
              profileData = await profileResponse.json();
            } else {
              console.warn(`Profile fetch failed: ${profileResponse.status} - using fallback data`);
            }
          } catch (profileError) {
            console.warn("Profile fetch error, using fallback data:", profileError);
          }

          /** 🔹 Step 5: Create or update user in Prisma with enhanced error handling */
          if (!user) {
            try {
              user = await prisma.user.upsert({
                where: { id: userId },
                update: {
                  username: credentials.username,
                  email: profileData.email || null,
                  profile_image: profileData.profile_image || null,
                  positions: profileData.positions || "User",
                  created_at: profileData.created_at ? new Date(profileData.created_at) : new Date(),
                  accessToken: tokenData.access,
                  refreshToken: tokenData.refresh,
                },
                create: {
                  id: userId,
                  username: credentials.username,
                  email: profileData.email || null,
                  profile_image: profileData.profile_image || null,
                  positions: profileData.positions || "User",
                  created_at: profileData.created_at ? new Date(profileData.created_at) : new Date(),
                  accessToken: tokenData.access,
                  refreshToken: tokenData.refresh,
                },
              });
            } catch (dbError) {
              console.error("Database error during user creation:", dbError);
              // Continue with user object even if DB fails
              user = {
                id: userId,
                username: credentials.username,
                email: profileData.email || null,
                profile_image: profileData.profile_image || null,
                positions: profileData.positions || "User",
                created_at: new Date(),
              } as any;
            }
          } else {
            // Update existing user's tokens
            try {
              await prisma.user.update({
                where: { id: userId },
                data: {
                  accessToken: tokenData.access,
                  refreshToken: tokenData.refresh,
                },
              });
            } catch (updateError) {
              console.warn("Failed to update user tokens:", updateError);
            }
          }

          /** 🔹 Step 6: Normalize properties with enhanced error handling */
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
              console.warn("Failed to get properties, using empty array:", error);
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
            created_at: user.created_at?.toISOString() || profileData.created_at || new Date().toISOString(),
          };

          /** 🔹 Step 8: Return the user object with token expiry time */
          return {
            ...userProfile,
            accessToken: tokenData.access,
            refreshToken: tokenData.refresh,
            accessTokenExpires: accessTokenExpires,
          };
        } catch (error) {
          console.error("Authorization Error:", error);
          
          // Enhanced error handling with specific error types
          if (error instanceof Error) {
            if (error.name === 'AbortError') {
              throw new Error(AUTH_ERRORS.NETWORK_ERROR);
            }
            throw error;
          }
          
          throw new Error(AUTH_ERRORS.SERVER_ERROR);
        }
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user, account, trigger }) {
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
        token.error = undefined; // Clear any previous errors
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
        
        // Update tokens in database
        try {
          await prisma.user.update({
            where: { id: token.id as string },
            data: {
              accessToken: refreshedToken.accessToken,
              refreshToken: refreshedToken.refreshToken || token.refreshToken,
            },
          });
        } catch (dbError) {
          console.warn("Failed to update tokens in database:", dbError);
        }
        
        return {
          ...token,
          accessToken: refreshedToken.accessToken,
          refreshToken: refreshedToken.refreshToken || token.refreshToken,
          accessTokenExpires: refreshedToken.accessTokenExpires,
          error: undefined,
        };
      } catch (error) {
        console.error("Token refresh error:", error);
        return { ...token, error: "RefreshAccessTokenError" };
      }
    },

    async session({ session, token }) {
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

    // Enhanced redirect callback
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
      console.log(`User ${user.id} signed in successfully`);
      
      // Log security events
      if (isNewUser) {
        console.log(`New user registration: ${user.id}`);
      }
    },
    
    async signOut({ session, token }) {
      console.log(`User ${token?.id || 'unknown'} signed out`);
      
      // Clear tokens from database on sign out
      if (token?.id) {
        try {
          await prisma.user.update({
            where: { id: token.id as string },
            data: {
              accessToken: null,
              refreshToken: null,
            },
          });
        } catch (error) {
          console.warn("Failed to clear tokens on sign out:", error);
        }
      }
    },
    
    async session({ session, token }) {
      if (token.error === "RefreshAccessTokenError") {
        console.error(`Session error: Failed to refresh access token for user ${token.id}`);
      }
    },
  },

  pages: { 
    signIn: "/auth/signin",
    error: "/auth/error",
  },
  
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
    updateAge: 24 * 60 * 60, // Refresh every 24 hours
  },
  
  // Enhanced security configuration
  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NODE_ENV !== "production",
  
  // Additional security options
  useSecureCookies: process.env.NODE_ENV === "production",
  cookies: {
    sessionToken: {
      name: process.env.NODE_ENV === "production" ? "__Secure-next-auth.session-token" : "next-auth.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 30 * 24 * 60 * 60, // 30 days
      },
    },
  },
};

export default authOptions;