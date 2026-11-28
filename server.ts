import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;

function sanitizeSvg(rawSvg: string): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];

  // Strip potentially unsafe elements and event handlers
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*("https?:[^"]*"|'https?:[^']*')/gi, '');

  if (!svg.toLowerCase().includes('<svg')) return null;
  if (!/viewBox=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg viewBox="0 0 240 240"');
  }
  if (!/xmlns=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/generate-logo', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(500).json({
          error: 'مفتاح GEMINI_API_KEY غير مهيأ على الخادم لتوليد الشعار.',
        });
        return;
      }

      const body = (req.body || {}) as {
        shopName?: string;
        style?: string;
        prompt?: string;
        accentColor?: string;
      };

      const shopName = String(body.shopName || 'دفتر الجملة').trim().slice(0, 80);
      const style = String(body.style || 'عصري بسيط').trim().slice(0, 60);
      const userPrompt = String(body.prompt || '').trim().slice(0, 240);
      const accentColor = /^#[0-9a-fA-F]{3,8}$/.test(String(body.accentColor || ''))
        ? String(body.accentColor)
        : '#d9c39e';

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const promptText = [
        'Design a clean, professional, high-contrast square SVG business logo (viewBox="0 0 240 240") suitable for printing on commercial invoices and PDF headers.',
        `Business name: "${shopName}"`,
        `Visual style: "${style}"`,
        userPrompt ? `Additional motif/concept: "${userPrompt}"` : 'Motif: wholesale commerce, trade ledger, precision geometric emblem.',
        `Palette: Primary deep forest #162a28, secondary accent ${accentColor}, crisp white #ffffff highlights, optional emerald #148358 detail.`,
        'Requirements:',
        '- Output ONLY valid, self-contained SVG markup inside the JSON "svg" field.',
        '- Use clean geometric vector primitives (<rect>, <circle>, <path>, <polygon>, <line>, <g>, <defs>, <linearGradient>).',
        '- Ensure strong contrast on both white paper and dark headers (for example a rounded square or circular badge background with crisp emblem shapes inside).',
        '- Keep it bold, uncluttered, and legible at small sizes (64x64px).',
        '- Do not include <script>, <foreignObject>, external links, or raster <image> tags.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              svg: {
                type: Type.STRING,
                description: 'Complete self-contained SVG logo markup with viewBox="0 0 240 240".',
              },
            },
            required: ['svg'],
          },
        },
      });

      const rawText = response.text || '';
      let parsedSvg = '';
      try {
        const parsed = JSON.parse(rawText) as { svg?: string };
        parsedSvg = String(parsed.svg || '');
      } catch {
        parsedSvg = rawText;
      }

      const cleanSvg = sanitizeSvg(parsedSvg);
      if (!cleanSvg) {
        res.status(502).json({
          error: 'تعذر استخلاص شعار صالح من استجابة الذكاء الاصطناعي، حاول مرة أخرى.',
        });
        return;
      }

      res.json({ svg: cleanSvg });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الشعار.';
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: message,
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr:
          process.env.DISABLE_HMR === 'true'
            ? false
            : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
