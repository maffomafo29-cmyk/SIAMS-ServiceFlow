import { neon } from '@neondatabase/serverless';

let sql: any = null;
let dbReady = false;
let dbError: string | null = null;

export function getSql() {
  if (!sql && !dbReady) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      dbError = 'DATABASE_URL environment variable is not set';
      dbReady = false;
      return null;
    }
    try {
      sql = neon(databaseUrl);
      dbReady = true;
    } catch (err: any) {
      dbError = err.message || 'Failed to initialize database';
      dbReady = false;
      return null;
    }
  }
  return sql;
}

export async function runMigrations() {
  const sq = getSql();
  if (!sq) {
    console.warn('Database not configured:', dbError);
    return;
  }

  await sq`
    CREATE TABLE IF NOT EXISTS sf_users (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operations',
      full_name TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_sessions (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      user_id TEXT NOT NULL REFERENCES sf_users(id) ON DELETE CASCADE,
      token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_enquiries (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      external_id TEXT UNIQUE,
      source TEXT NOT NULL,
      customer TEXT NOT NULL,
      contact TEXT NOT NULL,
      site TEXT NOT NULL,
      request TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New',
      response_mode TEXT,
      response_by TIMESTAMPTZ,
      auto_response_due BOOLEAN DEFAULT FALSE,
      received_at TIMESTAMPTZ DEFAULT NOW(),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      metadata JSONB DEFAULT '{}'
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_enquiry_messages (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      enquiry_id TEXT NOT NULL REFERENCES sf_enquiries(id) ON DELETE CASCADE,
      sender_type TEXT NOT NULL CHECK (sender_type IN ('customer','staff','system')),
      sender_name TEXT,
      message TEXT NOT NULL,
      is_ai BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_quotes (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      customer TEXT NOT NULL,
      job TEXT NOT NULL,
      value NUMERIC NOT NULL DEFAULT 0,
      sent TEXT NOT NULL,
      next TEXT NOT NULL,
      sent_at TIMESTAMPTZ,
      follow_up_at TIMESTAMPTZ,
      last_follow_up_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'Awaiting response',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_services (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      customer TEXT NOT NULL,
      equipment TEXT NOT NULL,
      site TEXT NOT NULL,
      due TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Due soon',
      technician TEXT,
      job_type TEXT,
      previous_service_id TEXT,
      equipment_id TEXT,
      completed_at TIMESTAMPTZ,
      reminder_at TIMESTAMPTZ,
      customer_contacted_at TIMESTAMPTZ,
      work_performed TEXT,
      service_notes TEXT,
      next_maintenance_required BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_customers (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name TEXT NOT NULL,
      phone TEXT,
      site TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      email TEXT,
      contact_person TEXT,
      avatar TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_equipment (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      customer TEXT NOT NULL,
      name TEXT NOT NULL,
      site TEXT,
      next TEXT,
      installed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`
    CREATE TABLE IF NOT EXISTS sf_review_campaigns (
      id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name TEXT NOT NULL,
      description TEXT,
      google_business_profile_id TEXT,
      review_link TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      total_sent INTEGER DEFAULT 0,
      total_reviewed INTEGER DEFAULT 0,
      conversion_rate NUMERIC DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sq`CREATE INDEX IF NOT EXISTS idx_sf_enquiries_external_id ON sf_enquiries(external_id)`;
  await sq`CREATE INDEX IF NOT EXISTS idx_sf_enquiries_status ON sf_enquiries(status)`;
  await sq`CREATE INDEX IF NOT EXISTS idx_sf_enquiries_response_by ON sf_enquiries(response_by)`;
  await sq`CREATE INDEX IF NOT EXISTS idx_sf_enquiry_messages_enquiry_id ON sf_enquiry_messages(enquiry_id)`;
  await sq`CREATE INDEX IF NOT EXISTS idx_sf_sessions_token ON sf_sessions(token)`;
  await sq`CREATE INDEX IF NOT EXISTS idx_sf_sessions_expires ON sf_sessions(expires_at)`;
}

export function isDbReady() {
  return dbReady;
}

export function getDbError() {
  return dbError;
}
