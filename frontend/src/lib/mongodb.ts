import dns from "node:dns";
import mongoose from "mongoose";

/**
 * Global cache prevents creating a new MongoDB connection on every hot reload
 * in development (`next dev`) or across repeated server invocations.
 */
interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis.mongooseCache ?? {
  conn: null,
  promise: null,
};

globalThis.mongooseCache = cached;

const READY_STATE_LABELS: Record<number, string> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

export function isMongoUriConfigured(): boolean {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    return false;
  }

  // Reject unedited placeholder values from .env.example
  if (
    uri.includes("<username>") ||
    uri.includes("<password>") ||
    uri.includes("<cluster-url>")
  ) {
    return false;
  }

  return uri.startsWith("mongodb://") || uri.startsWith("mongodb+srv://");
}

export class DatabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigurationError";
  }
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI?.trim();

  if (!isMongoUriConfigured() || !uri) {
    throw new DatabaseConfigurationError(
      "MONGODB_URI is not configured. Add your MongoDB Atlas connection string to frontend/.env.local and restart the dev server."
    );
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    if (uri.startsWith("mongodb+srv://")) {
      const currentDns = dns.getServers();
      if (
        currentDns.length === 0 ||
        currentDns.every((ip) => ip === "127.0.0.1" || ip === "::1")
      ) {
        dns.setServers(["8.8.8.8", "1.1.1.1"]);
      }
    }

    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 5000,
      })
      .catch((error: unknown) => {
        cached.promise = null;
        throw error;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

export function getDatabaseStatus(): {
  configured: boolean;
  readyState: number;
  status: string;
} {
  const readyState = mongoose.connection.readyState;
  return {
    configured: isMongoUriConfigured(),
    readyState,
    status: READY_STATE_LABELS[readyState] ?? "unknown",
  };
}
