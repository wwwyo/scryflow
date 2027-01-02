import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.SCRYFLOW_HOME = mkdtempSync(join(tmpdir(), "scryflow-home-"));
