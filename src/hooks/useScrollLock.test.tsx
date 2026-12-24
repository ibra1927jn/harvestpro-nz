/** Con dos ventanas abiertas, la página se suelta al cerrar la última, en el orden que sea */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import ModalOverlay from '@/components/ui/ModalOverlay';
import Drawer from '@/components/ui/Drawer';
import { AccountPanel } from '@/components/common/account/accountUi';

const none = () => undefined;
const Screen = ({ open }: { open: string }) => (
    <>
        {open.includes('m') && <ModalOverlay onClose={none}>modal</ModalOverlay>}
        <Drawer isOpen={open.includes('d')} onClose={none} title="Drawer">drawer</Drawer>
        {open.includes('a') && <AccountPanel title="Account" onClose={none}>account</AccountPanel>}
    </>
);

describe('scroll of the page behind the windows', () => {
    afterEach(() => { cleanup(); document.body.style.overflow = ''; });

    it.each(['md', 'dm', 'ma', 'am', 'da', 'ad'])('opening %s and closing the first one first leaves the page free at the end', order => {
        const [first, second] = order;
        const { rerender } = render(<Screen open={first} />);
        rerender(<Screen open={first + second} />);
        rerender(<Screen open={second} />);
        expect(document.body.style.overflow).toBe('hidden');
        rerender(<Screen open="" />);
        expect(document.body.style.overflow).toBe('');
    });

    it('gives back what the page had', () => {
        document.body.style.overflow = 'clip';
        const { rerender } = render(<Screen open="m" />);
        rerender(<Screen open="" />);
        expect(document.body.style.overflow).toBe('clip');
    });
});
