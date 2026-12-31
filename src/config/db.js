import { MongoClient } from "mongodb";
let client, database, connectionPromise;
export async function connectDB() {
  if (database) return database;
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured");
  if (!connectionPromise) {
    client = new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 10 });
    const dbName = process.env.MONGODB_DB || "bechedaw";
    connectionPromise = client.connect().then(() => {
      database = client.db(dbName);
      console.log("Connected to MongoDB:", dbName);
      return database;
    }).catch((e) => { client = undefined; connectionPromise = undefined; throw e; });
  }
  return connectionPromise;
}
export function getDB() {
  if (!database) throw new Error("Database is not connected. Call connectDB() first.");
  return database;
}
export const newId = () => new Date().toISOString();
