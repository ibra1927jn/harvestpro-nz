import type { TranslationDict } from '../../types';

// «Corregir cubetas» (manager y admin)
const bucketFix: TranslationDict = {
    'nav.buckets': 'Corregir cubetas',
    'mgr.more.buckets_desc': 'Apuntadas a otra persona, o dos veces',
    'bfix.subtitle': '¿Apuntadas a otra persona? Pásalas. ¿Escaneadas dos veces? Quítalas de la paga. Quedan tu nombre y el motivo.',
    'bfix.day': 'Día',
    'bfix.search': 'Nombre o ID',
    'bfix.empty': 'No hay cubetas el {date}',
    'bfix.count': 'Cubetas: {n}',
    'bfix.count_out': 'Quitadas: {n}',
    'bfix.from': 'Desde',
    'bfix.to': 'Hasta',
    'bfix.select_all': 'Seleccionar todas ({n})',
    'bfix.none_shown': 'No hay cubetas a esas horas',
    'bfix.scanned_by': 'Escaneada por {name}',
    'bfix.not_paid': 'Rechazada, no se paga',
    'bfix.moved_from': 'Pasada aquí desde {name}',
    'bfix.is_out': 'Quitada de la paga',
    'bfix.reassign': 'Pasar a otra persona',
    'bfix.remove': 'Quitar de la paga',
    'bfix.put_back': 'Devolver a la paga',
    'bfix.who_picked': '¿Quién las recogió?',
    'bfix.remove_hint': 'Dejan de contar para la paga, los bins y los informes. No se borran: puedes devolverlas aquí.',
    'bfix.price_hint': 'La fila, la hora y el precio de la fila no cambian.',
    'bfix.reassign_n': 'Pasar ({n})',
    'bfix.done': 'Hecho. Cubetas cambiadas: {n}',
    'bfix.day_closed': 'Este día está cerrado. Antes de cambiar sus cubetas, un admin tiene que reabrirlo: {tab}, ese día, «{button}».',
    'bfix.week_closed': 'La semana de pago de estas cubetas está cerrada. Nómina tiene que reabrirla primero.',
    'bfix.changed': 'Alguien cambió estas cubetas mientras tanto. Cierra esto y mira otra vez la lista.',
};

export default bucketFix;
