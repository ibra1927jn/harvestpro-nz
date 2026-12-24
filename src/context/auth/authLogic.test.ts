import { describe, it, expect } from 'vitest';
import {
  INITIAL_AUTH_STATE,
  decideAuthChange,
  needsPrivacyConsent,
  orchardNameFor,
  pendingSignOutMessage,
  shouldRefreshOnVisible,
  tokenNeedsRefresh,
  REFRESH_IF_EXPIRES_WITHIN_MS,
  VISIBILITY_REFRESH_COOLDOWN_MS,
} from './authLogic';

describe('decideAuthChange', () => {
  it('TOKEN_REFRESHED nunca cierra sesión; si aún no se había podido entrar, carga el perfil', () => {
    expect(decideAuthChange('TOKEN_REFRESHED', true, true, true)).toBe('ignore');
    expect(decideAuthChange('TOKEN_REFRESHED', false, false, true)).toBe('ignore');
    expect(decideAuthChange('TOKEN_REFRESHED', true, true, false)).toBe('load-session-user');
  });

  it('arranque sin señal («sin sesión» porque no se pudo renovar): no se cierra', () => {
    expect(decideAuthChange('INITIAL_SESSION', false, false, true)).toBe('ignore');
  });

  it('sesión con usuario y aún no autenticado: cargar perfil', () => {
    expect(decideAuthChange('SIGNED_IN', true, true, false)).toBe('load-session-user');
    expect(decideAuthChange('INITIAL_SESSION', true, true, false)).toBe('load-session-user');
  });

  it('ya autenticado con sesión: no recargar (evita doble carga)', () => {
    expect(decideAuthChange('SIGNED_IN', true, true, true)).toBe('ignore');
  });

  it('sin sesión estando autenticado: sesión perdida', () => {
    expect(decideAuthChange('SIGNED_OUT', false, false, true)).toBe('session-lost');
  });

  it('sin sesión y sin autenticar: nada', () => {
    expect(decideAuthChange('SIGNED_OUT', false, false, false)).toBe('ignore');
  });
});

describe('shouldRefreshOnVisible', () => {
  const now = 1_000_000;
  it('refresca al volver si pasó el enfriamiento', () => {
    expect(shouldRefreshOnVisible(true, true, now, now - VISIBILITY_REFRESH_COOLDOWN_MS - 1)).toBe(true);
  });
  it('no refresca dentro del enfriamiento (límite exacto incluido)', () => {
    expect(shouldRefreshOnVisible(true, true, now, now - VISIBILITY_REFRESH_COOLDOWN_MS)).toBe(false);
  });
  it('no refresca oculto ni sin red', () => {
    expect(shouldRefreshOnVisible(false, true, now, 0)).toBe(false);
    expect(shouldRefreshOnVisible(true, false, now, 0)).toBe(false);
  });
});

describe('tokenNeedsRefresh', () => {
  const now = 1_000_000_000;
  it('renueva si caduca pronto o no se sabe', () => {
    expect(tokenNeedsRefresh(Math.floor((now + REFRESH_IF_EXPIRES_WITHIN_MS - 1000) / 1000), now)).toBe(true);
    expect(tokenNeedsRefresh(null, now)).toBe(true);
  });
  it('no renueva con un token aún válido mucho rato', () => {
    expect(tokenNeedsRefresh(Math.floor((now + 50 * 60_000) / 1000), now)).toBe(false);
  });
});

describe('helpers', () => {
  it('needsPrivacyConsent solo con perfil sin fecha de consentimiento', () => {
    expect(needsPrivacyConsent(null)).toBe(false);
    expect(needsPrivacyConsent({ privacy_consent_at: '2026-01-01' })).toBe(false);
    expect(needsPrivacyConsent({ privacy_consent_at: null })).toBe(true);
    expect(needsPrivacyConsent({})).toBe(true);
  });

  it('orchardNameFor busca por id y devuelve vacío si no está', () => {
    const list = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }];
    expect(orchardNameFor(list, 'b')).toBe('Beta');
    expect(orchardNameFor(list, 'z')).toBe('');
    expect(orchardNameFor(list, null)).toBe('');
  });

  it('el mensaje de cierre con pendientes incluye el número', () => {
    expect(pendingSignOutMessage(7)).toContain('7 records that are not synced');
    // Y en el idioma de la app
    expect(pendingSignOutMessage(7, (k, p) => `${k}:${p?.n}`)).toBe('⚠️ auth.unsynced_signout:7');
  });

  it('el estado inicial arranca cargando y sin sesión', () => {
    expect(INITIAL_AUTH_STATE.isLoading).toBe(true);
    expect(INITIAL_AUTH_STATE.isAuthenticated).toBe(false);
    expect(INITIAL_AUTH_STATE.user).toBeNull();
  });
});
