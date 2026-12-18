import { readFileSync } from 'node:fs';
import jsonc from 'jsonc-parser';

export function readWranglerConfig(path) {
  const errors = [];
  const config = jsonc.parse(readFileSync(path, 'utf8'), errors, { allowTrailingComma: true });
  if (errors.length) {
    const { error, offset } = errors[0];
    throw new SyntaxError(`${path}: ${jsonc.printParseErrorCode(error)} at offset ${offset}`);
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new TypeError(`${path}: expected a configuration object`);
  }
  return config;
}
