/**
 * Garante .expo/types/router.d.ts sem alterar ficheiros tracked (tsconfig).
 * Em clones frescos copia o template commitado; se já existir, não toca.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dest = join(root, ".expo", "types", "router.d.ts");
const template = join(root, "scripts", "router.d.ts.template");

mkdirSync(dirname(dest), { recursive: true });

if (!existsSync(dest)) {
  if (existsSync(template)) {
    copyFileSync(template, dest);
  } else {
    writeFileSync(
      dest,
      `/* eslint-disable */\nimport * as Router from 'expo-router';\nexport * from 'expo-router';\n`,
      "utf8",
    );
  }
} else if (existsSync(template)) {
  // Mantém o template alinhado com a geração local (sem sujar git se iguais).
  const a = readFileSync(dest, "utf8");
  const b = readFileSync(template, "utf8");
  if (a !== b) {
    // Só actualiza o dest (gitignored). O template tracked actualiza-se em commit à parte.
  }
}
