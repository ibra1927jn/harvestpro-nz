/**
 * useMessagingRealtime — efectos de MessagingContext que escuchan fuera:
 * bandeja de salida (offline), avisos (broadcasts) y mensajes nuevos.
 */
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { translate } from '@/i18n';
import { supabase } from '../services/supabase';
import { messageOutbox } from '@/services/message-outbox.service';
import { notificationService } from '@/services/notification.service';
import { PUSH_ENDPOINT_KEY } from '@/services/deviceOwner';
import { showSystemNotification } from '@/utils/systemNotification';
import type { Broadcast } from '../types';
import { logger } from '@/utils/logger';
import { reloadWhenLiveAgain } from '@/utils/liveAgain';
import { messagingRepository } from '@/repositories/messaging.repository';
import type { ChatGroup, MessagingState } from './messaging.types';
import { withUnreadCounts } from './messagingLogic';

/** Espera para juntar varios mensajes nuevos en una sola consulta de contadores */
export const UNREAD_REFRESH_DEBOUNCE_MS = 2000;

/**
 * Aviso del sistema desde la app abierta: solo con el interruptor de avisos puesto (el
 * permiso es del navegador y dura más que la persona). Con push en este móvil ya lo da el
 * servidor, y saldría dos veces.
 */
function alertPerson(title: string, body: string, tag: string): void {
  if (!notificationService.getPrefs().enabled || localStorage.getItem(PUSH_ENDPOINT_KEY)) return;
  void showSystemNotification(title, body, tag);
}

export function useMessagingRealtime(params: {
  setState: Dispatch<SetStateAction<MessagingState>>;
  /** Quien ha entrado; con nadie dentro no se escucha ni se envía nada */
  userId: string | null;
  orchardIdRef: MutableRefObject<string | null>;
  /** Mis conversaciones: su nombre va en el aviso y las silenciadas no avisan */
  chatGroupsRef: MutableRefObject<ChatGroup[]>;
  /** Avisos, conversaciones y contadores otra vez (estable) */
  refresh: () => Promise<void>;
}): void {
  const { setState, userId, orchardIdRef, chatGroupsRef, refresh } = params;

  // Mensajes que no salieron: se envían al entrar y al volver la conexión
  useEffect(() => {
    if (!userId) return;
    const flush = () => {
      messageOutbox.flush()
        .then(n => { if (n > 0) logger.info(`[MessagingContext] Sent ${n} queued message(s)`); })
        .catch(e => logger.warn('[MessagingContext] Outbox flush failed:', e));
    };
    const t = setTimeout(flush, 3000);
    window.addEventListener('online', flush);
    return () => {
      clearTimeout(t);
      window.removeEventListener('online', flush);
    };
  }, [userId]);

  // Avisos nuevos del huerto: al estado, vibración y notificación del sistema
  useEffect(() => {
    if (!orchardIdRef.current) return;

    const channel = supabase
      .channel('public:broadcasts')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'broadcasts',
          filter: `orchard_id=eq.${orchardIdRef.current}`,
        },
        payload => {
          const newBroadcast = payload.new as Broadcast;
          setState(prev => {
            if (prev.broadcasts.some(b => b.id === newBroadcast.id)) return prev;
            return { ...prev, broadcasts: [newBroadcast, ...prev.broadcasts] };
          });

          try {
            if (navigator.vibrate) {
              navigator.vibrate([200, 100, 200, 100, 500]);
            }
            alertPerson(`📢 ${newBroadcast.title}`, newBroadcast.content, `broadcast-${newBroadcast.id}`);
          } catch (e) {
            logger.warn('[MessagingContext] Feedback trigger failed', e);
          }
        }
      )
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          logger.debug('[MessagingContext] Broadcast subscription active');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
    // Re-suscribir si cambia el huerto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orchardIdRef.current]);

  // Mensajes nuevos (RLS: solo de mis conversaciones) → contadores al día.
  // Varios mensajes seguidos se juntan en una sola consulta de contadores
  // (antes, cada mensaje del grupo lanzaba my_unread_counts en cada móvil del grupo).
  useEffect(() => {
    if (!userId) return;
    let unreadTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshUnread = () => {
      if (unreadTimer) return;
      unreadTimer = setTimeout(() => {
        unreadTimer = null;
        messagingRepository.getUnreadCounts().then(map => {
          setState(prev => withUnreadCounts(prev, map));
        }).catch(() => undefined);
      }, UNREAD_REFRESH_DEBOUNCE_MS);
    };
    const channel = supabase
      .channel('my-chat-messages')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, payload => {
        const msg = payload.new as { sender_id?: string; conversation_id?: string };
        if (msg.sender_id === userId) return;
        refreshUnread();
        const chat = chatGroupsRef.current.find(g => g.id === msg.conversation_id);
        // Nunca el texto: la pantalla bloqueada la ve cualquiera
        if (document.hidden && !chat?.muted) alertPerson(translate('chat.new_message'), chat?.name ?? '', `chat-${msg.conversation_id}`);
      })
      // Tras un corte: también los avisos, que van por la misma conexión
      .subscribe(reloadWhenLiveAgain(() => void refresh()));
    return () => {
      if (unreadTimer) clearTimeout(unreadTimer);
      supabase.removeChannel(channel);
    };
  }, [setState, userId, chatGroupsRef, refresh]);
}
