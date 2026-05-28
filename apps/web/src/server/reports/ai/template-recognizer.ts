import OpenAI from 'openai';
import { aiEnv } from '@/server/ai/env';
import {
  TEMPLATE_RECOGNITION_SYSTEM,
  TEMPLATE_RECOGNITION_USER,
} from '@/server/ai/prompts/report-recognizer';

export interface RecognitionResult {
  canvasJson: unknown;
  confidence: Array<{ section: string; score: number }>;
  detectedVariables: string[];
  palette: { primary: string; secondary: string; background: string };
  fontFamily: string;
}

export async function recognizeTemplate(imageBase64: string, mimeType: string): Promise<RecognitionResult> {
  if (!aiEnv.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not configured');

  const client = new OpenAI({ apiKey: aiEnv.OPENAI_API_KEY, timeout: aiEnv.AI_TIMEOUT_MS });

  const res = await client.chat.completions.create({
    model: 'gpt-4o',
    max_completion_tokens: 4096,
    messages: [
      { role: 'system', content: TEMPLATE_RECOGNITION_SYSTEM },
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: { url: `data:${mimeType};base64,${imageBase64}`, detail: 'high' },
          },
          { type: 'text', text: TEMPLATE_RECOGNITION_USER },
        ],
      },
    ],
  });

  const text = res.choices[0]?.message?.content ?? '';
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

  const parsed = JSON.parse(cleaned) as RecognitionResult;
  return parsed;
}
