import { describe, it, expect } from 'vitest';
import { scrubText, scrubValue, scrubProperties, REDACTED } from './piiScrub';

describe('scrubText', () => {
  it('quita emails', () => {
    expect(scrubText('user ana.p+x@farm.co.nz failed')).toBe('user [redacted-email] failed');
  });

  it('quita IRD de 8 y 9 cifras, con o sin separadores', () => {
    for (const ird of ['123-456-789', '123456789', '123 456 789', '12-345-678', '12345678']) {
      expect(scrubText(`IRD ${ird}.`)).toBe('IRD [redacted-ird].');
    }
  });

  it('quita cuentas bancarias NZ', () => {
    expect(scrubText('acct 12-3456-7890123-00')).toBe('acct [redacted-bank]');
    expect(scrubText('acct 01 0001 0000001 000')).toBe('acct [redacted-bank]');
  });

  it('quita la @ codificada de las direcciones y todo lo que va tras ? o #', () => {
    expect(scrubText('GET /login?invite=ana%40farm.nz')).not.toMatch(/ana|farm/);
    expect(scrubText('at https://app.nz/login?a=Sione#b=1 (x)')).toBe('at https://app.nz/login (x)');
  });

  it('quita claves de sesión aunque no vayan en una dirección completa', () => {
    expect(scrubText('refresh_token=RT-1&type=recovery')).toBe('refresh_token=[redacted]&type=recovery');
    expect(scrubText('Bearer eyJhbGciOi.eyJzdWIiOi.abc-_1 rejected')).toBe('Bearer [redacted-token] rejected');
    expect(scrubValue({ access_token: 'x', apikey: 'y' })).toEqual({ access_token: REDACTED, apikey: REDACTED });
  });

  it('quita el token de un enlace de invitación (sirve para darse de alta con ella)', () => {
    const token = 'ab'.repeat(32);
    expect(scrubText(`GET /login?invite=${token}&x=1`)).toBe('GET /login?invite=[redacted]&x=1');
    expect(scrubText(`https://app.nz/login?invite=${token}`)).toBe('https://app.nz/login');
    expect(scrubValue({ invite: token, data: { invite_token: token } })).toEqual({ invite: REDACTED, data: { invite_token: REDACTED } });
  });

  it('quita teléfonos NZ', () => {
    for (const phone of ['021 555 0147', '0215550147', '+64 21 555 0147', '+6421 555 0147', '03-555-0147'])
      expect(scrubText(`call ${phone} now`)).toBe('call [redacted-phone] now');
  });

  it('no rompe UUIDs, ficheros con hash ni números cortos', () => {
    const uuid = '12345678-1234-4abc-8def-123456789012';
    expect(scrubText(`row ${uuid}`)).toBe(`row ${uuid}`);
    expect(scrubText('at index-12345678.js:10')).toBe('at index-12345678.js:10');
    expect(scrubText('bucket 42 in row 7')).toBe('bucket 42 in row 7');
  });
});

describe('scrubValue / scrubProperties', () => {
  it('tapa claves personales en profundidad sin mutar la entrada', () => {
    const input = { a: { email: 'x@y.nz', list: [{ ird_number: '1', ok: 'b@c.nz' }] } };
    const out = scrubValue(input);
    expect(out).toEqual({
      a: { email: REDACTED, list: [{ ird_number: REDACTED, ok: '[redacted-email]' }] },
    });
    expect(input.a.email).toBe('x@y.nz');
  });

  it('scrubProperties quita las claves personales del evento', () => {
    expect(scrubProperties({ picker_id: 'p1', Email: 'x@y.nz', role: 'runner', name: 'LCP' })).toEqual(
      { role: 'runner', name: 'LCP' }
    );
    expect(scrubProperties(undefined)).toBeUndefined();
  });
});
