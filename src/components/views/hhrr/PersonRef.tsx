/** El código de la pegatina (o el correo de una cuenta de oficina) junto al nombre: hay quien se llama igual */
import React from 'react';
import { personRef } from '@/services/hhrr/hrLogic';

const PersonRef: React.FC<{ person: Parameters<typeof personRef>[0] }> = ({ person }) => {
    const ref = personRef(person);
    return ref ? <span className="ml-1.5 font-mono text-[11px] font-medium tracking-normal text-slate-500 break-all">{ref}</span> : null;
};

export default PersonRef;
