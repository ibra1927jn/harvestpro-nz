import { describe, it, expect } from 'vitest';
import { followOutbox, keepNewer, mergeOutbox, outboxToMessage } from './messagingOutbox';
import type { DBMessage } from './messaging.types';
import type { OutboxMessage } from '@/services/message-outbox.service';

const server = (id: string, at: string): DBMessage => ({
    id, sender_id: 'me', conversation_id: 'c1', content: `srv ${id}`, priority: 'normal', read_by: [], created_at: at,
});
const queued = (id: string, at: string, status: OutboxMessage['status'], reason?: string): OutboxMessage => ({
    id, channel_type: 'direct', recipient_id: 'c1', sender_id: 'me', content: `out ${id}`, timestamp: at,
    synced: status === 'failed' ? -1 : 0, status, ...(reason ? { failure_reason: reason } : {}),
});

describe('mergeOutbox', () => {
    it('shows own unsent messages in date order, marked pending or failed with the reason', () => {
        const merged = mergeOutbox(
            [server('a', '2026-10-13T10:00:00+13:00'), server('c', '2026-10-13T10:02:00+13:00')],
            [queued('b', '2026-10-13T10:01:00+13:00', 'failed', 'row-level security'), queued('d', '2026-10-13T10:03:00+13:00', 'pending')]
        );
        expect(merged.map(m => [m.id, m.delivery ?? 'sent'])).toEqual([['a', 'sent'], ['b', 'failed'], ['c', 'sent'], ['d', 'pending']]);
        expect(merged[1].failure_reason).toBe('row-level security');
        expect(merged[1].content).toBe('out b');
    });

    it('a message already on the server is shown once, as delivered (lost response)', () => {
        const merged = mergeOutbox([server('a', '2026-10-13T10:00:00+13:00')], [queued('a', '2026-10-13T10:00:00+13:00', 'pending')]);
        expect(merged).toHaveLength(1);
        expect(merged[0].delivery).toBeUndefined();
    });
});

describe('followOutbox', () => {
    const waiting: DBMessage = { ...server('a', '2026-10-13T10:00:00+13:00'), delivery: 'pending', local_file_id: 'a' };
    const states = (list: DBMessage[]) => list.map(m => [m.id, m.delivery ?? 'sent']);

    it('what left the outbox has arrived; what was refused says why', () => {
        const other: DBMessage = { ...waiting, id: 'b' };
        const next = followOutbox([waiting, other], [queued('b', '2026-10-13T10:00:00+13:00', 'failed', 'row-level security')]);
        expect(states(next)).toEqual([['a', 'sent'], ['b', 'failed']]);
        expect(next[1].failure_reason).toBe('row-level security');
        // La foto propia se sigue viendo desde el móvil mientras no se cierre el chat
        expect(next[0].local_file_id).toBe('a');
    });

    it('trying again: from refused to waiting, without the old reason', () => {
        const refused: DBMessage = { ...waiting, delivery: 'failed', failure_reason: 'x' };
        const [m] = followOutbox([refused], [queued('a', '2026-10-13T10:00:00+13:00', 'pending')]);
        expect(m.delivery).toBe('pending');
        expect(m.failure_reason).toBeUndefined();
    });

    it('written from another screen: it appears in its place', () => {
        const next = followOutbox([server('c', '2026-10-13T10:02:00+13:00')], [queued('b', '2026-10-13T10:01:00+13:00', 'pending')]);
        expect(states(next)).toEqual([['b', 'pending'], ['c', 'sent']]);
    });

    it('nothing changed: the same list (the screen does not move); a delivered one never goes back', () => {
        const shown = [server('s', '2026-10-13T09:00:00+13:00'), waiting];
        expect(followOutbox(shown, [queued('a', '2026-10-13T10:00:00+13:00', 'pending'), queued('s', '2026-10-13T09:00:00+13:00', 'pending')])).toBe(shown);
    });
});

describe('keepNewer', () => {
    it('keeps what was written or arrived while the list was on its way, in order', () => {
        const old = server('old', '2026-10-13T09:00:00+13:00');
        const mine = server('mine', '2026-10-13T10:01:00+13:00');
        const theirs = server('theirs', '2026-10-13T10:02:00+13:00');
        const sentMeanwhile = server('was-waiting', '2026-10-13T10:00:00+13:00');
        const next = keepNewer([old], [{ ...sentMeanwhile, delivery: 'pending' }], [sentMeanwhile, theirs, mine]);
        expect(next.map(m => m.id)).toEqual(['old', 'was-waiting', 'mine', 'theirs']);
    });

    it('what the server no longer has is not kept, nor shown twice', () => {
        const gone = server('gone', '2026-10-13T09:00:00+13:00');
        const kept = server('kept', '2026-10-13T09:30:00+13:00');
        const loaded = [kept];
        expect(keepNewer(loaded, [gone, kept], [gone, kept])).toBe(loaded);
    });
});

describe('outboxToMessage', () => {
    it('keeps the quoted message of a reply that has not gone out yet', () => {
        const m = outboxToMessage({
            id: 'a', channel_type: 'direct', recipient_id: 'c1', sender_id: 'u1', content: 'Yes',
            timestamp: '2026-10-23T10:00:00+13:00', synced: 0, status: 'pending', reply_to_id: 'orig',
        });
        expect(m).toMatchObject({ id: 'a', conversation_id: 'c1', delivery: 'pending', reply_to_id: 'orig' });
    });
});
