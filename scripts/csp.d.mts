import type { Plugin } from 'vite';

export function inlineScriptHashes(html: string): string[];
export function buildCsp(options: {
  env: Record<string, string | undefined>;
  dev?: boolean;
  hashes?: string[];
}): string;
export function withCsp(html: string, csp: string): string;
export function cspPlugin(): Plugin;
