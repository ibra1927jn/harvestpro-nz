// @vitest-environment node
/**
 * El aviso de claves subidas por error tiene que ponerse rojo: con continue-on-error el
 * resumen decía «success» también cuando encontraba una.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const workflow = readFileSync(path.join(ROOT, '.github/workflows/security.yml'), 'utf8');
/** Un job entero (hasta la siguiente clave con la misma sangría) */
const job = (name: string) => workflow.split(new RegExp(`^  ${name}:$`, 'm'))[1].split(/^ {2}\S.*:$/m)[0];

describe('security.yml', () => {
    it('a committed key fails the job', () => {
        expect(job('secret-scan')).toContain('gitleaks');
        expect(job('secret-scan')).not.toMatch(/continue-on-error|\|\| true/);
    });

    it('the summary gives the number of Semgrep findings, not the result of a job that never fails', () => {
        expect(job('security-summary')).toContain('needs.semgrep.outputs.findings');
        expect(job('security-summary')).not.toContain('needs.semgrep.result');
    });

    it('the exceptions of the key scanner are values, never whole files or commits', () => {
        const config = readFileSync(path.join(ROOT, '.gitleaks.toml'), 'utf8');
        expect(config).toContain('useDefault = true');
        expect(config).not.toMatch(/^\s*(paths|commits|stopwords)\s*=/m);
    });
});
