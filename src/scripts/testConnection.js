// Quick manual check that MONGO_URI in your .env is reachable.
// Replaces the old test-connection.js, which had a hardcoded connection
// string (including a plaintext password) committed to the repo — never
// hardcode credentials in a script, always read them from process.env.
//
// Usage: node src/scripts/testConnection.js

import { MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

const uri = process.env.MONGO_URI;

if (!uri) {
  console.error("❌ MONGO_URI is not set in your .env file.");
  process.exit(1);
}

console.log("Testing connection...");
console.log("URI (password hidden):", uri.replace(/:[^:]*@/, ":****@"));

const client = new MongoClient(uri);

async function run() {
  try {
    await client.connect();
    console.log("✅ SUCCESS! Connected to MongoDB");
    const dbs = await client.db().admin().listDatabases();
    console.log(
      "Databases visible to this user:",
      dbs.databases.map((d) => d.name).join(", "),
    );
  } catch (error) {
    console.error("❌ Connection failed:", error.message);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}

run();
