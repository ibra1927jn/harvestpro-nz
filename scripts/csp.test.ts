/**
 * CSP calculada: deja pasar lo propio (fotos y notas de voz del Supabase configurado) y
 * no deja ejecutar scripts incrustados que no sean los del build.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildCsp, inlineScriptHashes, withCsp } from './csp.mjs';

const directive = (csp: string, name: string) =>
  (csp.split('; ').find(d => d.startsWith(`${name} `)) ?? '').split(' ').slice(1);

const LOCAL = 'http://127.0.0.1:54321';
const HOSTED = 'https://TEST.supabase.co';

describe('buildCsp', () => {
  it('photos and voice notes of the configured Supabase can be shown, also over http', () => {
    const csp = buildCsp({ env: { VITE_SUPABASE_URL: LOCAL } });
    expect(directive(csp, 'img-src')).toContain(LOCAL);
    expect(directive(csp, 'media-src')).toEqual(["'self'", 'blob:', LOCAL]);
    expect(directive(csp, 'connect-src')).toEqual(expect.arrayContaining([LOCAL, 'ws://127.0.0.1:54321']));
  });

  it('a build only talks to its own Supabase, not to any project of the same provider', () => {
    const connect = directive(buildCsp({ env: { VITE_SUPABASE_URL: `${HOSTED}/` } }), 'connect-src');
    expect(connect).toEqual(["'self'", 'https://test.supabase.co', 'wss://test.supabase.co']);
  });

  it('a phone on the same network can reach the Supabase of the computer', () => {
    const connect = directive(buildCsp({ env: { VITE_SUPABASE_URL: 'http://192.168.1.20:54321' } }), 'connect-src');
    expect(connect).toEqual(expect.arrayContaining(['http://192.168.1.20:54321', 'ws://192.168.1.20:54321']));
  });

  it('Sentry and PostHog are allowed only when they are configured', () => {
    const off = buildCsp({ env: { VITE_SUPABASE_URL: HOSTED, VITE_POSTHOG_HOST: 'https://app.posthog.com' } });
    expect(off).not.toMatch(/sentry|posthog/);
    const on = buildCsp({
      env: { VITE_SUPABASE_URL: HOSTED, VITE_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/2', VITE_POSTHOG_KEY: 'phc_TEST' },
    });
    expect(directive(on, 'connect-src')).toEqual(
      expect.arrayContaining(['https://o1.ingest.sentry.io', 'https://*.posthog.com'])
    );
    expect(directive(on, 'script-src')).toEqual(["'self'"]);
  });

  it('inline scripts run by their hash in a build, and freely only in development', () => {
    const env = { VITE_SUPABASE_URL: HOSTED };
    expect(directive(buildCsp({ env, hashes: ["'sha256-abc'"] }), 'script-src')).toEqual(["'self'", "'sha256-abc'"]);
    expect(directive(buildCsp({ env, dev: true }), 'script-src')).toContain("'unsafe-inline'");
  });
});

describe('inlineScriptHashes', () => {
  it('hashes inline scripts and skips the ones loaded from a file', () => {
    const html = '<script type="module" crossorigin src="/a.js"></script><script>let a = 1;</script>';
    const hash = createHash('sha256').update('let a = 1;').digest('base64');
    expect(inlineScriptHashes(html)).toEqual([`'sha256-${hash}'`]);
  });

  // git en Windows guarda CRLF y el navegador lo pasa a LF antes de calcular la huella
  it('gives the same hash with Windows line endings', () => {
    expect(inlineScriptHashes('<script>\r\na\r\n</script>')).toEqual(inlineScriptHashes('<script>\na\n</script>'));
  });
});

describe('withCsp', () => {
  it('goes before any script of the real index.html, after the charset', () => {
    const html = withCsp(readFileSync('index.html', 'utf8').replace(/<head>/, '<head><script>x</script>'), "default-src 'self'");
    expect(html.match(/<meta charset/gi)).toHaveLength(1);
    expect(html.match(/http-equiv="Content-Security-Policy"/g)).toHaveLength(1);
    expect(html.indexOf('<meta charset')).toBeLessThan(html.indexOf('Content-Security-Policy'));
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
  });
});
