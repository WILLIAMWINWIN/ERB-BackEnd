import { Db, MongoClient } from 'mongodb';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let client: MongoClient | null = null;
let database: Db | null = null;

export async function connectDB(): Promise<Db> {
  if (database) return database;

  client = new MongoClient(env.MONGODB_URI, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 5000,
  });

  await client.connect();
  database = client.db(env.DB_NAME);

  await ensureIndexes(database);
  logger.info({ dbName: env.DB_NAME }, 'Connected to MongoDB');
  return database;
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection('user_profile').createIndex({ login_id: 1 }, { unique: true }),
    db.collection('photo_collection').createIndex({ login_id: 1, createdAt: -1 }),
    db.collection('photo_collection').createIndex({ login_id: 1, filename: 1 }, { unique: true }),
  ]);
}

export function getDB(): Db {
  if (!database) {
    throw new Error('MongoDB has not been initialized. Call connectDB() first.');
  }
  return database;
}

export async function closeDB(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    database = null;
    logger.info('Closed MongoDB connection pool');
  }
}
