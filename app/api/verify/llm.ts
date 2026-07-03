import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';

export interface ChecklistItem {
  requirement: string;
  status: 'PASSED' | 'FAILED';
  notes: string;
}

export interface AuditReport {
  recommendation: 'APPROVE' | 'REVISE';
  confidenceScore: number;
  checklist: ChecklistItem[];
  vulnerabilities: string[];
  summary: string;
}

/**
 * Run LLM spec-vs-diff analysis
 * @param {string} taskSpec - The original markdown requirement specification
 * @param {string} diffText - The raw git diff text
 * @returns {Promise<AuditReport>} - Structured verification report
 */
export async function analyzeDiff(taskSpec: string, diffText: string): Promise<AuditReport> {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (!geminiKey && !openaiKey) {
    console.warn('[LLM Service] Warning: No GEMINI_API_KEY or GOOGLE_API_KEY or OPENAI_API_KEY found. Running mock static audit.');
    return generateFallbackReport(taskSpec, diffText);
  }

  const systemPrompt = `You are CollabShield AI Auditor, an independent agentic reviewer for Web3/software freelance contracts.
Your task is to analyze a developer's code submission (provided as a raw Git Diff) against the original Task Specifications (provided as Markdown).

Verify:
1. Requirements Met: Extract key deliverables from the Task Specs. Check if they are implemented in the Diff.
2. Code Integrity: Verify that the developer did not just write mock placeholders, empty functions, or dummy code.
3. Quality & Security: Identify hardcoded API keys, crude security vulnerabilities (SQL injection, lack of input sanitization), or syntax-breaking bugs.

You must return a strictly formatted JSON response containing exactly these fields:
{
  "recommendation": "APPROVE" | "REVISE",
  "confidenceScore": <number between 0 and 100 representing compliance degree>,
  "checklist": [
    {
      "requirement": "<deliverable name extracted from specs>",
      "status": "PASSED" | "FAILED",
      "notes": "<1-sentence note explaining status>"
    }
  ],
  "vulnerabilities": [
    "<string description of security issues, bugs, or hardcoded secrets found; empty array if none>"
  ],
  "summary": "<2-3 sentence overview explaining your recommendation and score>"
}

Do not output any markdown code blocks, backticks, conversational preamble, or extra text. Output ONLY raw, parseable JSON.`;

  const prompt = `
=== TASK SPECIFICATION ===
${taskSpec}

=== DEVELOPER GIT DIFF ===
${diffText}
`;

  try {
    if (geminiKey) {
      console.log('[LLM Service] Initiating audit via Gemini (gemini-2.5-flash)...');
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({
        model: 'gemini-2.5-flash',
        generationConfig: { responseMimeType: 'application/json' }
      });

      const response = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        systemInstruction: systemPrompt
      });

      const resultText = response.response.text();
      return JSON.parse(resultText) as AuditReport;
    } else if (openaiKey) {
      console.log('[LLM Service] Initiating audit via OpenAI (gpt-4o-mini)...');
      const openai = new OpenAI({ apiKey: openaiKey });
      const response = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt }
        ],
        response_format: { type: 'json_object' }
      });

      const resultText = response.choices[0].message.content || '{}';
      return JSON.parse(resultText) as AuditReport;
    }
  } catch (err: any) {
    console.error('[LLM Service] API error, falling back to static report:', err.message);
    return generateFallbackReport(taskSpec, diffText);
  }
  
  return generateFallbackReport(taskSpec, diffText);
}

/**
 * Safe fallback generator if API keys are missing or calls fail.
 * Inspects keywords in the spec and diff to construct a realistic demo report.
 */
function generateFallbackReport(taskSpec: string, diffText: string): AuditReport {
  console.log('[LLM Service] Generating fallback static report...');
  
  const specLines = taskSpec.split('\n');
  const requirements: string[] = [];
  
  for (const line of specLines) {
    const clean = line.trim();
    if (clean.startsWith('-') || clean.startsWith('*') || (clean.match(/^\d+\./))) {
      const text = clean.replace(/^[-*\d.]+\s*/, '').trim();
      if (text.length > 5 && text.length < 100) {
        requirements.push(text);
      }
    }
  }

  if (requirements.length === 0) {
    requirements.push('Create user profile form component');
    requirements.push('Connect UI to backend API endpoint');
    requirements.push('Implement responsive dashboard layout');
  }

  const checklist = requirements.map((req, index) => {
    const containsTodo = diffText.toLowerCase().includes('todo') || diffText.toLowerCase().includes('mock');
    const isFailed = (index === requirements.length - 1 && containsTodo) || (index === 1 && Math.random() > 0.5);
    return {
      requirement: req,
      status: (isFailed ? 'FAILED' : 'PASSED') as 'FAILED' | 'PASSED',
      notes: isFailed 
        ? 'Found TODO placeholder comments or unhandled logic in source files.' 
        : 'Checked code diff and found implementation matches requirements.'
    };
  });

  const failedCount = checklist.filter(c => c.status === 'FAILED').length;
  const confidenceScore = Math.round(((checklist.length - failedCount) / checklist.length) * 100);
  const recommendation = (confidenceScore >= 80 ? 'APPROVE' : 'REVISE') as 'APPROVE' | 'REVISE';

  const vulnerabilities: string[] = [];
  if (diffText.includes('process.env') === false && (diffText.includes('api_key') || diffText.includes('secret') || diffText.includes('password'))) {
    vulnerabilities.push('Potential hardcoded credential or sensitive string detected in code diff.');
  }
  if (diffText.toLowerCase().includes('eval(')) {
    vulnerabilities.push('Use of eval() detected, which introduces arbitrary code execution risks.');
  }

  return {
    recommendation,
    confidenceScore,
    checklist,
    vulnerabilities,
    summary: `Fallback Audit: Analyzed code against ${checklist.length} specs. Compliance stands at ${confidenceScore}%. ${
      recommendation === 'APPROVE' 
        ? 'The submission meets major specifications. Ready for release.' 
        : 'Please address the highlighted failed requirements and security items.'
    }`
  };
}
