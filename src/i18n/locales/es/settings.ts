import type { TranslationDict } from '../../types';

const settings: TranslationDict = {
    'settings.title': 'Ajustes',
    'settings.header': 'Ajustes',
    'settings.subtitle': 'Configuración de {orchard}',
    'settings.language': 'Idioma',
    'settings.language_desc': 'Elige tu idioma preferido',
    'settings.language.active': 'Activo',
    'settings.notifications': 'Notificaciones',
    'settings.security': 'Seguridad',
    // Banner
    'settings.banner.role': 'Encargado',
    'settings.banner.orchard_line': '{role} · {orchard}',
    'settings.banner.rows': 'FILAS',
    'settings.banner.rate': 'PRECIO',
    'settings.banner.target': 'META',
    // Harvest Configuration
    'settings.harvest.title': 'Configuración de Cosecha',
    'settings.harvest.subtitle': 'Precios, metas y horarios de turno',
    'settings.harvest.min_wage': 'Salario Mínimo (por hora)',
    'settings.harvest.target_buckets': 'Meta de Cubetas / Hora',
    'settings.harvest.daily_target': 'Meta Diaria (toneladas)',
    'settings.harvest.shift_hours': 'HORARIO DE TURNO',
    'settings.harvest.shift_start': 'Inicio de Turno',
    'settings.harvest.min_warning': 'Mínimo para alcanzar ${wage}/h a ${rate}/cubeta = {floor} cub./h',
    // Orchard Details
    'settings.orchard.title': 'Detalles del Huerto',
    'settings.orchard.subtitle': 'Información de la finca',
    'settings.orchard.label': 'Huerto',
    'settings.orchard.total_rows': 'Filas Totales',
    'settings.orchard.varieties': 'Variedades de Fruta',
    // Compliance
    'settings.compliance.title': 'Ajustes de Cumplimiento',
    'settings.compliance.subtitle': 'Regulaciones laborales de NZ',
    'settings.compliance.audit_trail': 'Registro de Auditoría',
    'settings.compliance.audit_trail_desc': 'Se registran los cambios de personas, asistencia, precios, ajustes y cierres de día',
    'settings.compliance.always_on': 'Siempre Activo',
    // Danger Zone
    'settings.danger.title': 'Zona de Peligro',
    'settings.danger.subtitle': 'Solo un administrador puede deshacerlo',
    'settings.danger.day_closure': 'Cierre de Día',
    'settings.danger.day_closure_desc': 'Cerrar el día de cosecha y bloquear sus registros. La nómina se cierra aparte, por semanas.',
    // Misc
    'settings.saved_banner': 'Todos los Cambios Guardados',
    'settings.locked_by_hr': 'El mínimo legal se aplica solo. Una tarifa mayor se pone en el contrato de cada persona (RRHH).',
    'settings.harvest.shift_end_by_person': 'No hay hora de fin de turno: cada equipo y cada corredor terminan cuando fichan su salida.',
};

export default settings;
