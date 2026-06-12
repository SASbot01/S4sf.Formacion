// scripts/setup-db.mjs — aplica el schema consolidado a la base de datos.
// Idempotente: se puede correr múltiples veces sin romper nada.
//
//   npm run setup:db
//
// Requiere DATABASE_URL en .env (Supabase → Settings → Database → URI 5432).

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import dotenv from 'dotenv'

dotenv.config()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SCHEMA = path.join(__dirname, '..', 'migrations', '000_schema.sql')

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('❌ Falta DATABASE_URL en .env')
    process.exit(1)
  }

  const sql = await readFile(SCHEMA, 'utf8')
  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  })

  await client.connect()
  console.log('🔌 Conectado. Aplicando migrations/000_schema.sql ...')
  try {
    await client.query(sql)
    const { rows } = await client.query(
      `select count(*)::int as n from information_schema.tables
       where table_schema = 'public'
         and (table_name like 'infoproducto_%' or table_name like 'mid_%' or table_name like 'training_%' or table_name = 'clients')`,
    )
    console.log(`✅ Schema aplicado. Tablas de la plataforma: ${rows[0].n}`)
  } catch (err) {
    console.error('❌ Error aplicando schema:', err.message)
    process.exitCode = 1
  } finally {
    await client.end()
  }
}

main()
