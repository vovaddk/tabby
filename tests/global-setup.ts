import { rmSync } from "node:fs";
import path from "node:path";

export default function setup() {
  rmSync(path.join(process.cwd(), ".tmp"), { recursive: true, force: true });
}
