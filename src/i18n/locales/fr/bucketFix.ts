import type { TranslationDict } from '../../types';

// «Corregir cubetas» (manager y admin)
const bucketFix: TranslationDict = {
    'nav.buckets': 'Corriger les seaux',
    'mgr.more.buckets_desc': 'Attribués à la mauvaise personne, ou en double',
    'bfix.subtitle': 'Attribués à la mauvaise personne ? Déplacez-les. Scannés deux fois ? Retirez-les de la paie. Votre nom et le motif sont conservés.',
    'bfix.day': 'Jour',
    'bfix.search': 'Nom ou ID',
    'bfix.empty': 'Aucun seau le {date}',
    'bfix.count': 'Seaux : {n}',
    'bfix.count_out': 'Retirés : {n}',
    'bfix.from': 'De',
    'bfix.to': 'À',
    'bfix.select_all': 'Tout sélectionner ({n})',
    'bfix.none_shown': 'Aucun seau à ces heures',
    'bfix.scanned_by': 'Scanné par {name}',
    'bfix.not_paid': 'Rejeté, non payé',
    'bfix.moved_from': 'Déplacé ici depuis {name}',
    'bfix.is_out': 'Retiré de la paie',
    'bfix.reassign': 'Déplacer vers une autre personne',
    'bfix.remove': 'Retirer de la paie',
    'bfix.put_back': 'Remettre dans la paie',
    'bfix.who_picked': 'Qui les a cueillis ?',
    'bfix.remove_hint': 'Ils ne comptent plus pour la paie, les bins et les rapports. Ils ne sont pas supprimés : vous pouvez les remettre ici.',
    'bfix.price_hint': 'Le rang, l’heure et le prix du rang ne changent pas.',
    'bfix.reassign_n': 'Déplacer ({n})',
    'bfix.done': 'C’est fait. Seaux modifiés : {n}',
    'bfix.day_closed': 'Ce jour est clôturé. Avant de modifier ses seaux, un admin doit le rouvrir : {tab}, ce jour-là, « {button} ».',
    'bfix.week_closed': 'La semaine de paie de ces seaux est clôturée. La paie doit d’abord la rouvrir.',
    'bfix.changed': 'Quelqu’un a modifié ces seaux entre-temps. Fermez ceci et vérifiez la liste.',
};

export default bucketFix;
