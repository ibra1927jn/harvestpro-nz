/** Todo lo que se lee o se oye en la pantalla, para comparar un idioma con otro */
export function visibleTexts(root: HTMLElement = document.body): string[] {
    const found: string[] = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) found.push(walk.currentNode.textContent ?? '');
    for (const el of root.querySelectorAll('[placeholder], [aria-label], [title]'))
        for (const name of ['placeholder', 'aria-label', 'title']) found.push(el.getAttribute(name) ?? '');
    // Los iconos son letras de una fuente: van con aria-hidden
    const icons = new Set(Array.from(root.querySelectorAll('.material-symbols-outlined'), icon => icon.textContent?.trim()));
    return found.map(text => text.trim()).filter(text => /\p{L}/u.test(text) && !icons.has(text));
}
