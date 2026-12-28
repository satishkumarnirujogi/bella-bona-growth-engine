// Keys for company databases, entered in the app. They are stored encrypted (AES-256-GCM). The encryption key is made from this
// build's database password, which only the server has. A copy of the database alone does not reveal them.
// If that password changes, the services have to be connected again.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { Sql } from "postgres";
import { companyDatabase, type Access, type CompanyProvider } from "./databases";
import { ProviderError } from "./request";

function secretKey(): Buffer {
  const password = process.env.DATABASE_URL_B1_LEADS && new URL(process.env.DATABASE_URL_B1_LEADS).password;
  if (!password) throw new Error("DATABASE_URL_B1_LEADS holds no password, so keys cannot be stored safely");
  return Buffer.from(hkdfSync("sha256", password, "", "b1_leads.connection", 32));
}
export function seal(access: Access, source: string): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", secretKey(), iv).setAAD(Buffer.from(source));
  const body = Buffer.concat([cipher.update(JSON.stringify(access), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}
export function unseal(sealed: string, source: string): Access {
  const raw = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), raw.subarray(0, 12)).setAAD(Buffer.from(source)).setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8"));
}

export async function loadAccess(sql: Sql, source: string): Promise<Access> {
  const [row] = await sql`select secret from b1_leads.connection where source = ${source}`;
  if (!row) throw new ProviderError("This source is not connected yet");
  try { return unseal(row.secret, source); } catch { throw new ProviderError("The saved key can no longer be read. Connect the source again."); }
}

/** Saves the access only after the service has accepted it. */
export async function connect(sql: Sql, source: string, access: Access, make: (source: string, access: Access) => CompanyProvider = companyDatabase): Promise<void> {
  let checked: Access;
  try { checked = await make(source, access).check(); } catch (error) {
    if (error instanceof ProviderError && [400, 401, 403].includes(error.status ?? 0)) throw new Error("The service did not accept this key");
    throw error;
  }
  const hint = Object.values(access)[0].slice(-4);
  await sql`insert into b1_leads.connection (source, secret, hint, checked_at) values (${source}, ${seal(checked, source)}, ${hint}, now())
    on conflict (source) do update set secret = excluded.secret, hint = excluded.hint, created_at = now(), checked_at = now()`;
}
export async function testConnection(sql: Sql, source: string): Promise<void> {
  await companyDatabase(source, await loadAccess(sql, source)).check();
  await sql`update b1_leads.connection set checked_at = now() where source = ${source}`;
}
export const disconnect = (sql: Sql, source: string) => sql`delete from b1_leads.connection where source = ${source}`;
export const listConnections = (sql: Sql) => sql<{ key: string; label: string; hint: string | null; checked_at: Date | null }[]>`
  select s.key, s.label, c.hint, c.checked_at from b1_leads.source s left join b1_leads.connection c on c.source = s.key where s.kind = 'api' order by s.label desc`;
