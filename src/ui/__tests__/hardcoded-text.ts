import ts from 'typescript';

/** JSX attributes whose text is shown to (or read out for) the user. */
const USER_FACING_ATTRIBUTES = new Set([
  'title',
  'placeholder',
  'alt',
  'label',
  'description',
  'hint',
  'error',
  'content',
  'aria-label',
  'aria-description',
  'aria-roledescription',
  'aria-valuetext',
  'aria-placeholder',
]);

/** Object properties that commonly carry user-facing text (e.g. menu items). */
const USER_FACING_PROPERTIES = new Set([
  'label',
  'title',
  'description',
  'content',
  'placeholder',
  'hint',
  'message',
  'meta',
]);

const HAS_LETTER = /\p{L}/u;

export interface HardcodedText {
  line: number;
  text: string;
  kind: 'jsx-text' | 'attribute' | 'expression' | 'property';
}

/** Finds user-facing text written directly in a .tsx file instead of coming from t(). */
export function findHardcodedText(fileName: string, source: string): HardcodedText[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: HardcodedText[] = [];
  const report = (node: ts.Node, text: string, kind: HardcodedText['kind']) => {
    if (!HAS_LETTER.test(text)) return;
    const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
    found.push({ line: line + 1, text: text.trim(), kind });
  };
  const literalText = (node: ts.Node | undefined): string | undefined => {
    if (!node) return undefined;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isTemplateExpression(node)) {
      return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ');
    }
    return undefined;
  };

  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      report(node, node.text, 'jsx-text');
    } else if (
      ts.isJsxExpression(node) &&
      node.parent &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    ) {
      const text = literalText(node.expression);
      if (text !== undefined) report(node, text, 'expression');
    } else if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(file);
      if (USER_FACING_ATTRIBUTES.has(name) && node.initializer) {
        const init = node.initializer;
        const text = ts.isStringLiteral(init)
          ? init.text
          : ts.isJsxExpression(init)
            ? literalText(init.expression)
            : undefined;
        if (text !== undefined) report(node, text, 'attribute');
      }
    } else if (ts.isPropertyAssignment(node)) {
      const name = node.name.getText(file).replace(/['"]/g, '');
      const text = literalText(node.initializer);
      if (USER_FACING_PROPERTIES.has(name) && text !== undefined) report(node, text, 'property');
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
