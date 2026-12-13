import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

const prefix = "data:image/png;base64,";
const drawing = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.png$/;

export async function gallery(dir: string, action: string, value = ""): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  if (action === "list") return (await readdir(dir)).filter((name) => drawing.test(name));
  if (action === "save") {
    if (value.length > 16000000 || !value.startsWith(prefix)) throw Error("Invalid picture");
    const bytes = Buffer.from(value.slice(prefix.length), "base64");
    if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw Error("Expected PNG");
    const name = randomUUID() + ".png";
    await writeFile(join(dir, name), bytes, { flag: "wx" });
    return [name];
  }
  if (!drawing.test(value)) throw Error("Unknown drawing");
  const path = join(dir, value);
  if (action === "read") return [prefix + (await readFile(path, "base64"))];
  if (action === "delete") {
    await unlink(path);
    return [];
  }
  throw Error("Unknown gallery action");
}
