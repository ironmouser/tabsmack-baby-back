import "server-only";

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type TabSmackDb = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  postgresClient: postgres.Sql | undefined;
  drizzleDb: TabSmackDb | undefined;
};

let prodDb: TabSmackDb | undefined;

function getDb(): TabSmackDb {
  if (globalForDb.drizzleDb) {
    return globalForDb.drizzleDb;
  }
  if (prodDb) {
    return prodDb;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const client =
    globalForDb.postgresClient ??
    postgres(connectionString, {
      prepare: false,
    });

  const instance = drizzle(client, { schema });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.postgresClient = client;
    globalForDb.drizzleDb = instance;
  } else {
    prodDb = instance;
  }

  return instance;
}

export const db: TabSmackDb = new Proxy({} as TabSmackDb, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
