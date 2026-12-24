// @vitest-environment node
/**
 * Lo que se toca tiene que funcionar también con teclado y lector de pantalla: una
 * caja (<div>, <li>…) con onClick no la alcanza ninguno de los dos. O es un <button>,
 * o lleva {...buttonLike(…)}, o tiene dentro un botón que hace lo mismo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { describe, it, expect } from 'vitest';

const ROOT = join(__dirname, '..');
const BOXES = /^(div|span|li|ul|tr|td|p|img|section|article|header|label|h\d)$/;
/** Fondos: tocar fuera cierra. Con teclado se cierra con Escape o con su botón */
const BACKDROP = /^\{\(?\)?(=> ?)?(onClose|closeDrawer|handleBackdropClick|\(\) => set(MobileMenuOpen|LightboxUrl)\((false|null)\))\}$/;
/** Tarjetas con más controles dentro: las abre el botón de su nombre, que está dentro */
const NAME_IS_THE_BUTTON = [
  'src/components/views/hhrr/EmployeesTab.tsx',
  'src/components/views/manager/TeamLeaderCard.tsx',
  'src/components/views/manager/anomaly/AnomalyCard.tsx',
  'src/components/views/manager/teams/RunnersSection.tsx',
  'src/components/views/team-leader/HomeView.tsx',
  'src/components/views/team-leader/TeamView.tsx',
];

function clickableBoxes(file: string): { line: number; hasButton: boolean }[] {
  const source = ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { line: number; hasButton: boolean }[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && BOXES.test(node.tagName.getText())) {
      const attrs = new Map(node.attributes.properties.filter(ts.isJsxAttribute).map(a => [a.name.getText(), a.initializer?.getText() ?? '']));
      const click = attrs.get('onClick')?.replace(/\s+/g, ' ');
      const usable = attrs.has('role') && attrs.has('tabIndex') && attrs.has('onKeyDown');
      if (click && !usable && !BACKDROP.test(click) && !/^\{\(?e\)? => e\.stopPropagation\(\)\}$/.test(click)) {
        found.push({ line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, hasButton: /<h\d[^>]*>\s*(\{\/\*.*?\*\/\}\s*)?<button\b|tl\.picker\.open_profile/s.test(node.parent.getText()) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const screens = execFileSync('git', ['ls-files', 'src/**/*.tsx'], { cwd: ROOT, encoding: 'utf8' })
  .trim().split('\n').filter(f => !/\.(test|stories)\.tsx$/.test(f));

describe('everything that can be tapped works with a keyboard and a screen reader', () => {
  it('no box with onClick alone', () => {
    const unreachable = screens.flatMap(file => clickableBoxes(file)
      .filter(box => !(NAME_IS_THE_BUTTON.includes(file) && box.hasButton))
      .map(box => `${file}:${box.line}`));
    expect(unreachable).toEqual([]);
  });

  it('the list of cards opened by their name is up to date', () => {
    expect(NAME_IS_THE_BUTTON.filter(file => clickableBoxes(file).length === 0)).toEqual([]);
  });
});
