// scripts/seed-admin.mjs — crea (o asegura) el tenant por defecto y un usuario
// admin inicial para poder entrar y empezar a cargar formación.
//
//   npm run seed:admin
//
// Variables (.env): DATABASE_URL, VITE_DEFAULT_TENANT, TENANT_NAME,
//   ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME.
//
// Idempotente: si el admin ya existe, NO lo duplica (pero sí actualiza la
// contraseña si la cambias en .env y vuelves a correrlo).

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import dotenv from 'dotenv'
import { hashPassword } from '../api/_lib/passwords.js'

dotenv.config()

const slug = (process.env.VITE_DEFAULT_TENANT || 'formacion').trim()
const tenantName = process.env.TENANT_NAME || 'Mi Formación'
const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase()
const password = process.env.ADMIN_PASSWORD || ''
const name = process.env.ADMIN_NAME || 'Admin'

async function main() {
  if (!process.env.DATABASE_URL) { console.error('❌ Falta DATABASE_URL'); process.exit(1) }
  if (!email || !password) { console.error('❌ Falta ADMIN_EMAIL / ADMIN_PASSWORD'); process.exit(1) }

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  })
  await client.connect()
  try {
    // 1. Tenant (clients row)
    await client.query(
      `insert into clients (slug, name) values ($1, $2)
       on conflict (slug) do update set name = excluded.name`,
      [slug, tenantName],
    )

    // 2. Admin user (scrypt hash igual que api/_lib/passwords.js)
    const hash = hashPassword(password)
    await client.query(
      `insert into infoproducto_users (tenant_slug, email, password_hash, name, role, active)
       values ($1, $2, $3, $4, 'admin', true)
       on conflict (tenant_slug, (lower(email)))
       do update set password_hash = excluded.password_hash, role = 'admin', active = true`,
      [slug, email, hash, name],
    )

    // 3. Config por defecto
    await client.query(
      `insert into infoproducto_config (tenant_slug, hero_title)
       values ($1, $2) on conflict (tenant_slug) do nothing`,
      [slug, tenantName],
    )

    console.log(`✅ Tenant "${slug}" listo. Admin: ${email}`)
    console.log(`   Entra en  /mid/${slug}/login`)
  } catch (err) {
    console.error('❌ Error en seed:', err.message)
    process.exitCode = 1
  } finally {
    await client.end()
  }
}

main()
