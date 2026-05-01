import express, { Request, Response } from 'express';
import { FigmaClient } from './figma.js';
import { DesignAnalyzer } from './analyzer.js';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(express.json({ limit: '20mb' }));
app.use(express.static('public'));

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// Main analysis endpoint — streams Server-Sent Events back to the browser
app.post('/api/analyze', async (req: Request, res: Response) => {
  const { figmaUrl, figmaToken, apiDocs } = req.body as {
    figmaUrl?: string;
    figmaToken?: string;
    apiDocs?: string;
  };

  if (!figmaUrl?.trim() || !figmaToken?.trim() || !apiDocs?.trim()) {
    res.status(400).json({ error: 'figmaUrl, figmaToken, and apiDocs are all required.' });
    return;
  }

  // Switch to SSE
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    // --- Fetch Figma file ---
    send('progress', { message: 'Connecting to Figma API…' });

    const figmaClient = new FigmaClient(figmaToken.trim());
    const fileKey = figmaClient.extractFileKey(figmaUrl.trim());

    const file = await figmaClient.getFile(fileKey);
    send('progress', { message: `Loaded design: "${file.name}" (last modified ${new Date(file.lastModified).toLocaleDateString()})` });

    // --- Extract elements ---
    send('progress', { message: 'Extracting UI elements from design…' });
    const elements = figmaClient.extractDesignElements(file.document);

    const screenNames = [...new Set(elements.map((e) => e.frame))];
    send('progress', {
      message: `Found ${elements.length} elements across ${screenNames.length} screen(s): ${screenNames.slice(0, 5).join(', ')}${screenNames.length > 5 ? '…' : ''}`,
    });

    const designStructure = figmaClient.formatElementsForPrompt(elements);

    // --- Analyse with Claude ---
    const analyzer = new DesignAnalyzer();
    const result = await analyzer.analyze(
      file.name,
      designStructure,
      apiDocs.trim(),
      (message) => send('progress', { message }),
    );

    send('result', result);
    send('done', {});
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    send('error', { message });
  } finally {
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`Figma API Validator → http://localhost:${PORT}`);
  console.log('Set ANTHROPIC_API_KEY before starting.');
});
