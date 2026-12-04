import mermaid from 'mermaid';

const FONT = 'Inter, "Segoe UI", system-ui, sans-serif';

/**
 * Draws one Mermaid diagram as SVG text. It is bundled apart from the page
 * (`/diagrams.js`) and fetched the first time a document holds a diagram.
 */
export async function drawDiagram(
  id: string,
  code: string,
  colours: Readonly<Record<string, string>>
): Promise<string> {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: FONT,
    htmlLabels: false,
    themeVariables: {...colours},
  });
  const {svg} = await mermaid.render(id, code);
  return svg;
}
