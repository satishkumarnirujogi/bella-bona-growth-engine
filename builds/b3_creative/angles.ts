import "server-only";
import { sql } from "./config";
import { LAYOUTS } from "./layouts";

export async function addAngle({ label, idea, look, layout }: { label: string; idea: string; look: string; layout: string }): Promise<string> {
  const key = label.toLowerCase().replaceAll("ß", "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  if (!key || !idea.trim() || !look.trim()) throw new Error("An angle needs a name, an idea and a look");
  if (!LAYOUTS[layout]) throw new Error("This design does not exist");
  const [row] = await sql()`insert into b3_creative.angle (key, label, idea, look, layout) values (${key}, ${label.trim()}, ${idea.trim()}, ${look.trim()}, ${layout})
    on conflict (key) do nothing returning key`;
  if (!row) throw new Error("There is already an angle with this name");
  return key;
}
